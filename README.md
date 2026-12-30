# Internship Finder

Search open internships in India, collected from company job boards and Himalayas. A scheduled pipeline reads public Greenhouse, Lever and Ashby boards and the Himalayas job API, keeps only the internships in India, removes duplicates and makes them searchable with a hand-written BM25 index.

![Home page with the search bar and the newest internships](docs/screenshots/home.png)

**Live site:** https://internship-finder-mu.vercel.app

## Features

- **Search** with a custom inverted index and BM25F ranking, typo correction and highlighted matches. Switch to PostgreSQL full-text search on the page to compare.
- **India only.** Postings elsewhere are left out, "Bangalore" and "Bengaluru" are the same city, and a search for "Karnataka" or "Delhi NCR" finds the cities in it.
- **Filters** for location, workplace, skills and date posted. Every search has its own link.
- **Dashboard** with the most wanted skills, companies and cities, postings over time and the remote share. One switch changes the period for everything, and each bar opens the matching search.
- **Saved internships** without an account.
- **ETL pipeline** with retries, validation, deduplication, upserts, JSON logs and a status page for every board.
- **Classifier** that tells "Internal Audit Intern" from "Internal Audit Manager" and explains each decision.
- **Scheduled refresh** in Docker, or through a protected endpoint for hosted schedulers.
- **Motion** that shows what changed: rows slide to their new place and a posting's title moves into its own page. It respects the system setting for reduced motion.
- **Sample data**, clearly labelled, until the first refresh has finished.

| Search | Posting |
| --- | --- |
| ![Search results with highlighted words](docs/screenshots/search.png) | ![An internship with its skills and the link to apply](docs/screenshots/detail.png) |
| **Dashboard** | **Dashboard, past month** in dark mode |
| ![Dashboard with figures and charts](docs/screenshots/dashboard.png) | ![Dashboard for the past month in dark mode](docs/screenshots/dashboard-dark.png) |
| **Dark mode** follows the system setting | **Mobile** with a filter sheet |
| ![Search results in dark mode](docs/screenshots/dark.png) | <img src="docs/screenshots/mobile.png" alt="Search results on a phone" width="49%"> <img src="docs/screenshots/mobile-filters.png" alt="Filters on a phone" width="49%"> |

## Tech stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui on Radix, Motion, PostgreSQL 17, Prisma 7, Zod, Docker Compose, Vitest, Playwright with axe, GitHub Actions.

[EXPLAINED.md](EXPLAINED.md) covers the architecture, algorithms and trade-offs. [docs/BENCHMARK.md](docs/BENCHMARK.md) compares the two search engines.

## Run it with Docker

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up --build
```

Open <http://localhost:3000>. Sample postings appear first, and real internships replace them after a minute or two. To use another port, set `WEB_PORT`.

## Develop locally

You need Node.js 22 or newer, and Docker for the database.

```bash
npm install
cp .env.example .env
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run dev
```

Load real internships with `npm run etl`, or only some boards with `npm run etl -- cloudsek paytm`.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests |
| `npm run test:integration` | Pipeline and search tests against PostgreSQL |
| `npm run build && npm run test:e2e` | Browser and accessibility tests. Run `npx playwright install chromium` once first |
| `npm run lint` and `npm run typecheck` | Static checks |
| `npm run bench` | Rewrites the search benchmark, in about a minute |
| `npm run check:secrets -- --history` | Looks for secrets in all commits |

## Configuration

**Job boards** are listed in [config/sources.json](config/sources.json). Add one with its provider, its board name from the address (`boards.greenhouse.io/<board>`, `jobs.lever.co/<board>` or `jobs.ashbyhq.com/<board>`) and the company name. Set `"enabled": false` to pause it.

On 29 December 2026 the site listed 210 open internships in India at 107 companies:

| Source | Internships | What it covers |
| --- | ---: | --- |
| [Himalayas](https://himalayas.app) | 156 | Remote roles at many companies that accept applicants from India |
| Lever, Greenhouse and Ashby | 54 | 69 boards of companies that hire in India |
| [Adzuna](https://www.adzuna.in) (optional) | not measured | On-site and remote roles at many employers. Add a free [API key](https://developer.adzuna.com) as `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` |
| Workable | 0 | Five boards are configured but paused, because Workable refused the requests during testing |

This is still a small part of the market. LinkedIn, Internshala and Naukri have far more, but offer no open API for a project like this.

**Environment variables** are described in [.env.example](.env.example). Only `DATABASE_URL` is required.

## API

`GET /api/jobs?q=python&location=bengaluru&workplace=remote,hybrid&skills=SQL&posted=30&sort=newest&engine=postgres&page=1`

All parameters are optional. Postings from Himalayas and Adzuna are not included. Invalid values return status 400 with the reason. `GET /api/health` reports the number of open internships.

## Deployment

The live site was set up with these steps, using Vercel and Neon. To run your own copy you need your own accounts.

Docker Compose is for local development. For a public site the app runs on Vercel, the database on Neon or Supabase, and GitHub Actions refreshes the data.

1. **Database.** Create a PostgreSQL project on Neon or Supabase and copy its *direct* connection string (on Supabase, the *session* pooler also works). Migrations and the refresh lock do not work through a transaction pooler.
2. **App.** Import the repository in Vercel and set `DATABASE_URL` and `NEXT_PUBLIC_SITE_URL` (the site's `https://` address). Deploy. The build applies the migrations and loads the sample data.
3. **Refresh.** On GitHub, open *Settings → Secrets and variables → Actions* and add `DATABASE_URL`, and the two Adzuna values if you have them. Then open *Actions → Refresh internships → Run workflow* for the first refresh. After that [refresh.yml](.github/workflows/refresh.yml) runs every six hours. Without the secret it does nothing.

The refresh takes one to four minutes, which is longer than some hosting plans allow a web request to run. That is why it runs in GitHub Actions. `GET /api/cron/refresh` still exists for other schedulers and is off until `CRON_SECRET` is set.

Give preview deployments their own database, because every build runs the migrations.

**Any server with Docker**

Change the database password in `docker-compose.yml`, run `docker compose up -d --build`, and put a reverse proxy with HTTPS in front of port 3000.

## Data and terms

The app only reads endpoints that the providers publish for listing jobs: the [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html) the [Lever Postings API](https://github.com/lever/postings-api), the [Ashby Job Posting API](https://developers.ashbyhq.com/docs/public-job-posting-api) and the [Himalayas API](https://himalayas.app/docs/remote-jobs-api). None of them needs a key for reading. Lever's documentation says that published postings are publicly viewable and may be scraped by third parties. I found no explicit licence for republishing Greenhouse postings, so check the current terms before running a public or commercial site.

Himalayas and Adzuna allow their jobs on a site like this one if it names them with a link and does not pass the jobs on. Every such row therefore carries a credit, the apply links are unchanged, and `/api/jobs` leaves these postings out. Ashby documents its API for a company's own careers page and says nothing about other sites.

Three other sources were tried and left out: SmartRecruiters' `robots.txt` excludes automated readers, Workday has no documented public API and refused repeated requests, and The Muse blocks scripts.

The app keeps its use modest: one request per Greenhouse board and refresh, the one-second delay that Lever's `robots.txt` asks for, and an extract with a link to the original instead of the full text. Postings belong to the companies that wrote them, and this project is not affiliated with any of them.
