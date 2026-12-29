# Internship Finder

Search open internships in India, collected straight from company job boards. A scheduled pipeline reads public Greenhouse and Lever boards, keeps only the internships in India, removes duplicates and makes them searchable with a hand-written BM25 index.

![Home page with the search bar and the newest internships](docs/screenshots/home.png)

**Live site:** not deployed yet. See [Deployment](#deployment).

## Features

- **Search** with a custom inverted index and BM25F ranking, typo correction and highlighted matches. Switch to PostgreSQL full-text search on the page to compare.
- **India only.** Postings elsewhere are left out, "Bangalore" and "Bengaluru" are the same city, and a search for "Karnataka" or "Delhi NCR" finds the cities in it.
- **Filters** for location, workplace, skills and date posted. Every search has its own link.
- **Saved internships** without an account.
- **ETL pipeline** with retries, validation, deduplication, upserts, JSON logs and a status page for every board.
- **Classifier** that tells "Internal Audit Intern" from "Internal Audit Manager" and explains each decision.
- **Scheduled refresh** in Docker, or through a protected endpoint for hosted schedulers.
- **Motion** that shows what changed: rows slide to their new place and a posting's title moves into its own page. It respects the system setting for reduced motion.
- **Sample data**, clearly labelled, until the first refresh has finished.

| Search | Posting |
| --- | --- |
| ![Search results with highlighted words](docs/screenshots/search.png) | ![An internship with its skills and the link to apply](docs/screenshots/detail.png) |
| **Dark mode** follows the system setting | **Mobile** with a filter sheet |
| ![Search results in dark mode](docs/screenshots/dark.png) | <img src="docs/screenshots/mobile.png" alt="Search results on a phone" width="49%"> <img src="docs/screenshots/mobile-filters.png" alt="Filters on a phone" width="49%"> |

## Tech stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Motion, PostgreSQL 17, Prisma 7, Zod, Docker Compose, Vitest, Playwright with axe, GitHub Actions.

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

**Job boards** are listed in [config/sources.json](config/sources.json). Add one with its provider, its board name from the address (`boards.greenhouse.io/<board>` or `jobs.lever.co/<board>`) and the company name. Set `"enabled": false` to pause it.

The list holds 56 boards of companies that hire in India. On 29 December 2026 they had 49 open internships there. That is a small part of the market: many Indian companies use other systems, which this project does not read.

**Environment variables** are described in [.env.example](.env.example). Only `DATABASE_URL` is required.

## API

`GET /api/jobs?q=python&location=bengaluru&workplace=remote,hybrid&skills=SQL&posted=30&sort=newest&engine=postgres&page=1`

All parameters are optional. Invalid values return status 400 with the reason. `GET /api/health` reports the number of open internships.

## Deployment

These steps need your own accounts and have not been tried for this repository yet.

**Vercel with a hosted PostgreSQL, such as Neon**

1. Create a PostgreSQL database and copy its *direct* connection string. Migrations and the refresh lock do not work through a transaction pooler.
2. Import the repository in Vercel and set `DATABASE_URL`, `CRON_SECRET` (a long random value) and `NEXT_PUBLIC_SITE_URL` (the site's `https://` address).
3. Deploy. The build applies the migrations and loads the sample data. [vercel.json](vercel.json) schedules a refresh every day at 05:00 UTC.
4. Start the first refresh: `curl -H "Authorization: Bearer <CRON_SECRET>" https://<your-site>/api/cron/refresh`. It takes one to two minutes, so check that your plan allows functions to run for that long.

Give preview deployments their own database, because every build runs the migrations.

**Any server with Docker**

Change the database password in `docker-compose.yml`, run `docker compose up -d --build`, and put a reverse proxy with HTTPS in front of port 3000.

## Data and terms

The app only reads endpoints that the providers publish for listing jobs: the [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html) and the [Lever Postings API](https://github.com/lever/postings-api). Neither needs a key for reading. Lever's documentation says that published postings are publicly viewable and may be scraped by third parties. I found no explicit licence for republishing Greenhouse postings, so check the current terms before running a public or commercial site.

The app keeps its use modest: one request per Greenhouse board and refresh, the one-second delay that Lever's `robots.txt` asks for, and an extract with a link to the original instead of the full text. Postings belong to the companies that wrote them, and this project is not affiliated with any of them.
