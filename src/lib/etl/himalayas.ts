import { z } from "zod";
import { htmlToText } from "../text/html";
import { fetchJson, sleep, type FetchOptions } from "./http";
import { COUNTRY } from "./locations";
import type { RawPosting } from "./types";

/**
 * https://himalayas.app/docs/remote-jobs-api — a site for remote jobs at many companies. No key is needed.
 * Its rules: name Himalayas as the source with a link, use `applicationLink` unchanged, remove expired jobs,
 * and do not pass the jobs on to other job boards. That is why /api/jobs leaves them out.
 */
export const HIMALAYAS_URL = "https://himalayas.app";
const PAUSE_MS = 1_100;
const MAX_PAGES = 40;
/** The second search finds internships that were filed under another employment type. */
const SEARCHES = ["employment_type=Intern", "q=intern"];

const pageSchema = z.object({ jobs: z.array(z.unknown()) });
const seconds = z.number().positive().transform((s) => new Date(s * 1000));
const jobSchema = z.object({
  guid: z.string().min(1),
  title: z.string().trim().min(1),
  companyName: z.string().trim().min(1),
  applicationLink: z.url({ protocol: /^https?$/ }),
  pubDate: seconds,
  expiryDate: seconds.nullish(),
  description: z.string().nullish(),
  employmentType: z.string().nullish(),
  parentCategories: z.array(z.string()).nullish(),
  /** Countries that applicants may live in. Empty means anywhere, which often turns out not to include India. */
  locationRestrictions: z.array(z.string()).nullish(),
});

export function parseHimalayasJob(input: unknown): RawPosting {
  const job = jobSchema.parse(input);
  const countries = job.locationRestrictions ?? [];
  return {
    externalId: job.guid,
    company: job.companyName,
    title: job.title,
    description: htmlToText(job.description ?? ""),
    department: job.parentCategories?.[0] ?? null,
    commitment: job.employmentType ?? null,
    labels: [],
    locations: countries.includes(COUNTRY) ? [COUNTRY] : countries,
    workplace: "REMOTE",
    url: job.applicationLink,
    postedAt: job.pubDate,
    updatedAt: null,
    expiresAt: job.expiryDate ?? null,
  };
}

const guidOf = (job: unknown) => (job as { guid?: unknown } | null)?.guid ?? job;

/** `board` is the two-letter country code that applicants must be allowed to live in. */
export async function fetchHimalayas(
  board: string, options: FetchOptions & { baseUrl?: string; crawlDelayMs?: number },
): Promise<unknown[]> {
  const { baseUrl = HIMALAYAS_URL, crawlDelayMs = PAUSE_MS, sleep: wait = sleep } = options;
  const all = new Map<unknown, unknown>();
  for (const search of SEARCHES) {
    for (let page = 1; ; page++) {
      if (page > MAX_PAGES) throw new Error(`More than ${MAX_PAGES} pages for ${search}; refusing a partial import`);
      const url = `${baseUrl}/jobs/api/search?country=${encodeURIComponent(board.toUpperCase())}&exclude_worldwide=true&${search}&page=${page}`;
      const { jobs } = pageSchema.parse(await fetchJson(url, options));
      await wait(crawlDelayMs);
      // Search has no reliable page count: the first empty page is the end.
      if (jobs.length === 0) break;
      for (const job of jobs) all.set(guidOf(job), job);
    }
  }
  return [...all.values()];
}
