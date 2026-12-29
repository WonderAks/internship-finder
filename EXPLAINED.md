# How Internship Finder works

This document explains the architecture, each algorithm, the trade-offs, and 20 interview questions with answers. Links point to the code.

## Architecture

```mermaid
flowchart LR
  GH[Greenhouse API] --> E
  LV[Lever API] --> E
  AS[Ashby API] --> E
  HM[Himalayas API] --> E
  AZ[Adzuna API, optional] -.-> E
  subgraph ETL["ETL: GitHub Actions, scheduler container, npm run etl or cron endpoint"]
    E[Extract<br>timeouts, retries, paging] --> T[Transform<br>validate, classify, keep India, deduplicate]
    T --> L[Load<br>upsert changes, close missing]
  end
  L --> PG[(PostgreSQL<br>jobs, tsvector, run history)]
  L -->|version + 1| PG
  PG -->|when the version changes| IX[In-memory BM25 index]
  subgraph WEB["Next.js"]
    IX --> S[Search service<br>filters, cache]
    S --> UI[Pages and JSON API]
  end
  PG -->|full-text search, browsing, rows to show| S
```

PostgreSQL is the only source of truth. The BM25 index is a copy that can be thrown away and rebuilt at any time.

| Part | Where |
| --- | --- |
| Job board clients | [src/lib/etl/greenhouse.ts](src/lib/etl/greenhouse.ts), [src/lib/etl/lever.ts](src/lib/etl/lever.ts) |
| Pipeline | [src/lib/etl/pipeline.ts:206](src/lib/etl/pipeline.ts#L206) |
| Search service | [src/lib/search/service.ts:91](src/lib/search/service.ts#L91) |
| Database schema | [prisma/schema.prisma](prisma/schema.prisma) |
| Search page | [src/app/(search)/page.tsx](src/app/%28search%29/page.tsx) |
| Job sources | [src/lib/etl/providers.ts:22](src/lib/etl/providers.ts#L22) |
| Scheduler | [.github/workflows/refresh.yml](.github/workflows/refresh.yml) when hosted, [scripts/scheduler.ts](scripts/scheduler.ts) in Docker, and [src/app/api/cron/refresh/route.ts](src/app/api/cron/refresh/route.ts) |

### What happens during a refresh

1. A PostgreSQL advisory lock makes sure that only one refresh runs ([src/lib/etl/pipeline.ts:51](src/lib/etl/pipeline.ts#L51)).
2. Four boards are processed at a time. Each one is fetched, transformed and loaded in its own transaction, so one broken board cannot affect another ([src/lib/etl/pipeline.ts:148](src/lib/etl/pipeline.ts#L148)).
3. Every board leaves a row with its status, attempts, counts and error. The Sources page shows these rows.
4. If anything changed, the search version goes up by one.

### What happens during a search

1. The address bar is parsed and validated ([src/lib/filters.ts:25](src/lib/filters.ts#L25)).
2. The service checks the search version at most every five seconds and rebuilds the index if it moved ([src/lib/search/service.ts:100](src/lib/search/service.ts#L100)).
3. A cache answers repeated searches. Otherwise BM25 or PostgreSQL ranks the matches.
4. Only the 20 rows on the page are loaded from PostgreSQL.

## Algorithms

### Internship classifier

Code: [src/lib/etl/classifier.ts:67](src/lib/etl/classifier.ts#L67). Labelled cases: [tests/fixtures/classifier-cases.ts](tests/fixtures/classifier-cases.ts).

Each rule adds or subtracts points, and 5 points or more means internship.

- A clear title ("Intern", "Co-op", "Werkstudent") is worth 6, enough by itself.
- The employment type and category that the company chose are worth up to 5 and 3.
- Titles about running internships ("Internship Coordinator") lose 8, and senior titles lose 6.
- Description text can tip a close call but never decides alone, because graduate jobs and career events mention internships too.
- Word boundaries keep out "Internal", "International" and "Internist".

The rules were adjusted after reading the results for 13,792 live postings from many countries. For example, "20 years of experience" in a company introduction used to reject real internships, so a clear title now outranks it.

### One role from several sites

Code: [src/lib/etl/providers.ts:19](src/lib/etl/providers.ts#L19), [src/lib/etl/pipeline.ts:100](src/lib/etl/pipeline.ts#L100) and [src/lib/etl/dedupe.ts:29](src/lib/etl/dedupe.ts#L29).

A job site such as Himalayas repeats roles that a company also has on its own board. Sources are therefore read in stages: first the companies' boards in parallel, then the job sites. A later stage leaves out every role whose company and title an earlier stage already has. The key ignores "Pvt Ltd" and compares only the first 60 characters of the title, because some sites cut titles off. The visitor sees the role once, with the link closest to the company. If the company's own posting closes while the site still lists it, the next refresh shows that one.

### Keeping only India

Code: [src/lib/etl/locations.ts:77](src/lib/etl/locations.ts#L77) and [src/lib/etl/pipeline.ts:76](src/lib/etl/pipeline.ts#L76).

Companies write places in many ways: "Bangalore, Karnataka", "IN-Hyderabad", "Bangalore - DD" or "Remote (India)". Each place is reduced to one form, such as "Bengaluru, India", and a posting is kept if at least one of its places is in India. Only those places are shown.

- "IN" is India's code but also Indiana's, so it counts only next to a known Indian city.
- A plain "Remote" without a country is left out, because most of those jobs are limited to another country.
- Every city also carries its state or region for the filter, so "Karnataka" finds Bengaluru and "Delhi NCR" finds Gurugram and Noida ([src/lib/etl/locations.ts:170](src/lib/etl/locations.ts#L170)).

### Deduplication

Code: [src/lib/etl/dedupe.ts:42](src/lib/etl/dedupe.ts#L42).

Companies often post one role once per city. Comparing every pair would be O(n²), so:

1. **Blocking**: only postings with the same company and title are compared.
2. **Shingling**: each description becomes a set of three-word phrases.
3. **Jaccard similarity**: shared phrases divided by all phrases. At 0.85 or more, the postings are merged into one with several locations and links.

The lowest id is always kept, so the result does not depend on the order of the API's answer.

### Retries

Code: [src/lib/etl/http.ts:52](src/lib/etl/http.ts#L52).

Timeouts, dropped connections, 429 and 5xx answers are retried up to four attempts. The wait is random between 0 and `base × 2^(attempt − 1)`, which is called full jitter and stops many clients from retrying at the same moment. A `Retry-After` header is respected. A 404 is not retried, because waiting will not fix it.

### Tokenising and stemming

Code: [src/lib/text/tokenize.ts:38](src/lib/text/tokenize.ts#L38) and [src/lib/text/stemmer.ts:116](src/lib/text/stemmer.ts#L116).

The tokeniser keeps symbols that matter ("C++", "C#", "Node.js") and gives spelling variants one form ("front-end", "front end", "frontend"). The Porter stemmer then removes suffixes in five steps, so "engineer" and "engineering" match.

### Inverted index and BM25F

Code: [src/lib/search/inverted-index.ts:50](src/lib/search/inverted-index.ts#L50).

An inverted index maps each term to the documents that contain it, like the index of a book. BM25F scores a document for each query term:

```
tf(t, d)    = Σ over fields f:  weight_f × count(t, d, f) / (1 − b_f + b_f × len(d, f) / avgLen_f)
idf(t)      = ln(1 + (N − df + 0.5) / (df + 0.5))
score(q, d) = Σ over terms t:   idf(t) × tf × (k1 + 1) / (tf + k1)
```

- **idf**: rare words count more than common ones.
- **k1 = 1.2**: repeating a word helps less and less.
- **b**: long texts are penalised, because they contain more words by chance.
- **Field weights**: a match in the title counts five times as much as one in the description ([src/lib/search/service.ts:19](src/lib/search/service.ts#L19)).

With a single field this is exactly BM25, and a test compares it with a hand-written calculation ([tests/unit/search.test.ts](tests/unit/search.test.ts)). Everything that does not depend on the query is computed when the index is built, into typed arrays. A search walks the lists from the rarest term to the most common one.

If no posting has every word, the search is repeated with "any word" and the page says so.

### Top-k selection

Code: [src/lib/search/top-k.ts:5](src/lib/search/top-k.ts#L5).

A page needs 20 results, not a full sort. A min-heap of size k keeps the best k seen so far, which takes O(n log k) instead of O(n log n).

### Typo correction

Code: [src/lib/search/inverted-index.ts:190](src/lib/search/inverted-index.ts#L190) and [src/lib/text/edit-distance.ts:5](src/lib/text/edit-distance.ts#L5).

Only a word that is not in the index is corrected. The closest indexed term with the same first letter wins: one edit for short words, two for words of eight letters or more. Swapped neighbours count as one edit. The more common term wins a tie, and the page always shows what was corrected.

### PostgreSQL full-text search

Code: [src/lib/search/service.ts:271](src/lib/search/service.ts#L271) and [prisma/migrations/20261229000000_init/migration.sql](prisma/migrations/20261229000000_init/migration.sql).

A generated `tsvector` column holds the stemmed words with weights A to D, and a GIN index makes it searchable. PostgreSQL keeps it up to date by itself. Ranking uses `ts_rank_cd`, which rewards words that are close together but has no idf.

### Highlighting and extracts

Code: [src/lib/text/highlight.ts:8](src/lib/text/highlight.ts#L8).

Highlighting compares stems, so searching "engineer" marks "Engineering". The extract is the window of text with the most different matching words, found with two pointers.

### Caching

| Layer | What it holds | When it is refreshed |
| --- | --- | --- |
| BM25 index | All open postings | When the search version changes |
| LRU cache ([src/lib/lru-cache.ts:2](src/lib/lru-cache.ts#L2)) | 500 recent searches | After 60 seconds, or a new version |
| HTTP headers on `/api/jobs` | Answers in a CDN | After 60 seconds, in the background |

The version is part of the cache key, so old entries are simply never read again.

## Dashboard

Code: [src/lib/dashboard-shared.ts:66](src/lib/dashboard-shared.ts#L66) and [src/components/dashboard.tsx:15](src/components/dashboard.tsx#L15).

The server reads the open postings once and works out all three periods, so switching needs no request. This is fine for a few hundred postings. For many thousands, PostgreSQL should do the counting.

- **Same window as the search.** "Past week" means 7 x 24 hours in both places. Skill, workplace and most city links show the same number as their bar. Company links search by name, and "Delhi" covers Delhi NCR, so those can find more. The page says so.
- **Days in Indian time.** A posting from 00:30 in Delhi is still the day before in UTC. Seven days of 24 hours touch eight calendar days, so all eight columns are shown and add up to the total.
- **Open postings only.** Closed ones are missing from old weeks, so the columns do not show how hiring changed. A note under the chart says this.
- **Adzuna is left out**, because its terms ask for a licence before figures from its listings are published ([src/lib/dashboard.ts:7](src/lib/dashboard.ts#L7)). The total can then be lower than on the home page.
- **Charts are plain HTML and CSS**, without a chart library. They work before scripts load, can be read with the arrow keys, and have a table behind them. The colours were checked for colour blindness in both modes.

## Interface components

Buttons, inputs, selects, checkboxes, badges, skeletons and the filter sheet are [shadcn/ui](https://ui.shadcn.com) components in `src/components/ui`. shadcn copies the source into the project instead of hiding it in a package, so these files are ours to change:

- **One palette.** The names shadcn expects, such as `--card` and `--border`, point at the site's own colours ([src/app/globals.css:38](src/app/globals.css#L38)). Dark mode follows the system and needs no second list.
- **Sizes for fingers.** The originals are 24 to 36 pixels high. Here most controls are at least 44, and have a minimum height so long company names can wrap ([src/components/ui/button.tsx:5](src/components/ui/button.tsx#L5)).
- **One focus style.** The site's outline replaces shadcn's soft ring, so the keyboard focus looks the same everywhere.
- **Selects stay native** ([src/components/ui/native-select.tsx:5](src/components/ui/native-select.tsx#L5)), because phones then show their usual picker.
- **The filter sheet uses Radix Dialog** ([src/components/ui/sheet.tsx:13](src/components/ui/sheet.tsx#L13)): focus stays inside, Escape closes it, and the page behind does not scroll.

Two costs: about 34 kB more compressed JavaScript per page (240 to 274 kB on the home page), and updates from shadcn have to be merged by hand. Its card, table and alert were left out, because they would not have improved this site. The alert, for example, makes screen readers announce ordinary notes as urgent.

To add a component, run `npx shadcn@latest add <name>`. Do not run `init` again: it replaces the colours and the font. The state names that components rely on are copied into `globals.css`; add any that a new component needs from `shadcn/tailwind.css`.

## Motion in the interface

Code: [src/components/motion.tsx](src/components/motion.tsx) and [src/app/globals.css](src/app/globals.css). Three tools are used, each where it fits best:

| Tool | Used for | Why |
| --- | --- | --- |
| CSS | The headline, the highlighter strokes, the filter sheet, growing bars | Needs no animation code. The headline and bars run before any script has loaded, so nothing is missing on a slow connection |
| [Motion](https://motion.dev) | Rows that change place, the pile of postings, filter chips, the save button, the dashboard switches, ranks and counting numbers | Animates layout changes and elements that are being removed |
| React `ViewTransition` | A posting's logo and title on the way to its own page | Connects two different pages, which Motion cannot do across a route change |

- **Layout changes** use the FLIP idea: measure the old and new place, jump to the new one, then animate the difference as a transform. The browser does not have to lay out the page again for every frame ([src/components/motion.tsx:26](src/components/motion.tsx#L26)).
- **Removed rows** stay for 0.12 seconds while they fade. They are `inert` for that time, so nobody can click or focus them.
- **Less motion**: people who chose this in their system settings get no movement. The accessibility tests run in that mode.
- **Nothing moves by itself.** The pile of postings only turns when its button is pressed.
- **The price**: the animation code is loaded separately after the page, but it is still more to download.

The headline and the leaning pile are adapted from two components on 21st.dev: [Vertical Cut Reveal](https://21st.dev/@danielpetho/components/vertical-cut-reveal) by Fancy Components and [Tilt](https://21st.dev/@ibelick/components/tilt) by Motion Primitives.

## BM25 or PostgreSQL?

Full numbers: [docs/BENCHMARK.md](docs/BENCHMARK.md).

- **Relevance** is about equal on clean queries. With typos BM25 is much better, because PostgreSQL has no correction.
- **Speed**: the in-memory index answers in well under a millisecond. PostgreSQL took about 20 ms for 1,000 postings and about 400 ms for 20,000, mostly spent ranking.
- **Cost**: the index uses memory in every web process and has to be rebuilt after a change. PostgreSQL needs neither.

For a few hundred postings both are fast enough. In most products I would start with PostgreSQL, and move to a search engine when ranking quality or scale demands it.

## Design trade-offs

| Decision | Gain | Price |
| --- | --- | --- |
| Rules instead of a trained classifier | Explainable, no training data | New phrases need new rules |
| Index in memory | Very fast, no extra service | Memory and rebuild time in each process |
| Rebuild the whole index | Simple and always correct | Wasteful for very large collections |
| Anonymous cookie instead of accounts | Works at once, stores no personal data | The list is lost with the cookie |
| Plain text descriptions | No risk from foreign HTML | Loses some formatting |
| Show an extract and link to the source | Respects the company's posting | One more click for the full text |
| Do not close postings after an empty or unreadable answer | A provider's mistake cannot empty the site | A closed job may stay visible for up to 14 days |
| Fetch whole boards | One request for most boards | Thousands of postings are read to find a few dozen internships in India |
| Only documented APIs that permit this use | The site can be published | Misses LinkedIn, Internshala, Naukri and Workday |
| Refresh in GitHub Actions instead of a web request | No time limit of the web host, free for a public repository | Needs the database address as a repository secret, and runs can start late |

## Known limits

- The site covers a small part of the market: 210 open internships in India on 29 December 2026.
- Most of them (156) come from Himalayas and are remote. On-site roles are few until an Adzuna key is added. The Adzuna reader is tested with made-up responses only, because it needs an account.
- Some small employers post many internships at once: one company has 31 of the listings. The site does not judge whether an internship is paid or good.
- Workable is supported but paused, because it refused the requests during testing.
- One source, Weekday, is a recruiter that posts for other companies, so its rows name Weekday and not the employer.
- Greenhouse has no workplace field, so most of its postings do not say remote, hybrid or on-site. The filter shows how many are unknown.
- Some companies reuse one posting for years. The publish date is then old although the job is open, so the page says "Listed since".
- Skills come from a fixed list of about 60 names.
- The labelled sets for the classifier and the benchmark are small and were written by the project's author.
- There is no rate limiting. A public deployment should add it at the edge.

## 20 interview questions

**1. Walk me through the architecture.**
A scheduled ETL reads public job boards, keeps internships in India and writes them to PostgreSQL. A Next.js app builds a BM25 index in memory from that table and serves pages and an API. A version number in the database tells the app when to rebuild. See [src/lib/etl/pipeline.ts:206](src/lib/etl/pipeline.ts#L206) and [src/lib/search/service.ts:100](src/lib/search/service.ts#L100).

**2. How do you make the pipeline idempotent?**
A unique key on provider, board and external id, plus a hash of the visible content. The same input a second time finds equal hashes and writes only `lastSeenAt`. A test runs the pipeline twice and expects no changes: [tests/integration/pipeline.test.ts:123](tests/integration/pipeline.test.ts#L123).

**3. What if a job board is down?**
Requests are retried with backoff. If that fails, the board is recorded as failed, its postings stay open and the other boards continue. Postings not seen for 14 days are closed: [src/lib/etl/pipeline.ts:185](src/lib/etl/pipeline.ts#L185).

**4. What if a board suddenly returns an empty list?**
Nothing is closed. Lever really does answer `[]` with status 200 for companies that have moved away. The run is marked as partial: [src/lib/etl/pipeline.ts:163](src/lib/etl/pipeline.ts#L163).

**5. Why use jitter in the backoff?**
Without it, all clients that failed together retry together and overload the server again. Random waits spread them out: [src/lib/etl/http.ts:44](src/lib/etl/http.ts#L44).

**6. How do you stop two refreshes from running at once?**
With `pg_try_advisory_lock` on a dedicated connection. If the process dies, the connection closes and PostgreSQL releases the lock. A status flag in a table could stay stuck after a crash: [src/lib/etl/pipeline.ts:51](src/lib/etl/pipeline.ts#L51).

**7. Why rules and not machine learning for the classifier?**
The vocabulary is small, mistakes must be explainable, and I had no labelled data. The labelled cases I have now would be the start of a test set for a model: [src/lib/etl/classifier.ts:14](src/lib/etl/classifier.ts#L14).

**8. How do you know the classifier works?**
More than 50 labelled cases, mostly real titles including traps such as "Internal Audit Intern" and "Internal Audit Manager". I also read the borderline decisions on live postings, and the full list of internships it kept for India. I have not measured recall on a large independent sample, so I would not quote an accuracy figure.

**9. Explain BM25 in simple words.**
A document ranks high if it contains the rare words of the query, several times but with less and less benefit, and is not just matching because it is long: [src/lib/search/inverted-index.ts:50](src/lib/search/inverted-index.ts#L50).

**10. How does BM25 differ from TF-IDF?**
Term frequency saturates through k1 instead of growing without limit, and length normalisation can be tuned with b.

**11. What does the F in BM25F add?**
Fields. Counts are weighted and normalised per field *before* saturation. Adding separate BM25 scores per field would let a word that appears in every field score several times.

**12. What is the complexity of a search?**
O(P + M log k). P is the total length of the posting lists for the query, M is the number of matches and k is offset plus page size. It does not depend on the length of the documents.

**13. How do you keep the index and the database consistent?**
The version is read before the rows. If a write happens in between, the index may already have the new rows under the old version, which only causes one extra rebuild. Reading it afterwards could hide a change. The app can be up to five seconds behind: [src/lib/search/service.ts:106](src/lib/search/service.ts#L106).

**14. How would you scale to a million postings?**
Move the index out of the web process, to OpenSearch or a similar engine, and update it incrementally. Page by cursor instead of offset, and partition the ETL by board through a queue. PostgreSQL would stay the source of truth.

**15. How do you prevent SQL injection in the raw search query?**
Every value goes through Prisma's tagged template and becomes a bound parameter. The location is also reduced to letters, digits and spaces, so it cannot contain `LIKE` wildcards. Tests send hostile input: [tests/integration/search.test.ts:46](tests/integration/search.test.ts#L46).

**16. And cross-site scripting, since the descriptions come from strangers?**
HTML is stripped before it is stored, and React escapes the text when it is shown. There is no `dangerouslySetInnerHTML`. Links must be http or https, which is checked when a posting is read: [src/lib/etl/greenhouse.ts:14](src/lib/etl/greenhouse.ts#L14).

**17. How do saved items work without accounts?**
The browser gets a random id in an HttpOnly, SameSite cookie. The database stores only its SHA-256 hash, so a leaked table cannot be used to read anybody's list: [src/lib/visitor.ts:14](src/lib/visitor.ts#L14).

**18. Filters exist twice, in memory and in SQL. Is that not risky?**
It is, so an integration test runs 12 filter combinations through both engines and expects identical results. Whole-word matching stops "Goa" from finding "Goalpara" in both: [tests/integration/search.test.ts:60](tests/integration/search.test.ts#L60).

**19. What did testing on real data teach you?**
Lever's documentation says `on-site` but the API answers `onsite`. Greenhouse's HTML is encoded twice. Company boilerplate rejected real internships. In my benchmark I first timed only half of PostgreSQL's work for one query, which I noticed because the two PostgreSQL columns did not fit together.

**20. What would you improve next?**
Adzuna with a real key, because on-site roles in India are the weakest point. Then email alerts for saved searches, a larger independently labelled test set, rate limiting, and an estimate of the workplace type from the description.
