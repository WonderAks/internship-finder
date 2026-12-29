import { z } from "zod";
import { htmlToText } from "../text/html";
import { fetchJson, sleep, type FetchOptions } from "./http";
import type { RawPosting } from "./types";

/**
 * https://developer.adzuna.com/docs/search — a job search engine that covers many Indian employers.
 * Optional: it needs a free key in ADZUNA_APP_ID and ADZUNA_APP_KEY. Its terms allow a free public site
 * that labels every ad with "Adzuna", links to Adzuna and refreshes regularly.
 */
export const ADZUNA_URL = "https://api.adzuna.com";
const PAGE_SIZE = 50;
const MAX_PAGES = 10;
const MAX_AGE_DAYS = 60;
/** Free keys allow a limited number of requests per minute. */
const PAUSE_MS = 2_500;

export const adzunaKey = () => {
  const { ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key } = process.env;
  return id && key ? { id, key } : null;
};

const pageSchema = z.object({ results: z.array(z.unknown()) });
const jobSchema = z.object({
  id: z.coerce.string().min(1),
  title: z.string().trim().min(1),
  description: z.string().nullish(),
  redirect_url: z.url({ protocol: /^https?$/ }),
  created: z.coerce.date(),
  company: z.object({ display_name: z.string().nullish() }).nullish(),
  category: z.object({ label: z.string().nullish() }).nullish(),
  contract_time: z.string().nullish(),
  /** From large to small: ["India", "Karnataka", "Bangalore"]. */
  location: z.object({ area: z.array(z.string()).nullish(), display_name: z.string().nullish() }).nullish(),
});

export function parseAdzunaJob(input: unknown): RawPosting {
  const job = jobSchema.parse(input);
  const place = job.location?.area?.length ? job.location.area.toReversed().join(", ") : job.location?.display_name;
  return {
    externalId: job.id,
    company: job.company?.display_name?.trim() || "Company not named",
    // Matching words come back wrapped in <strong>.
    title: htmlToText(job.title),
    description: htmlToText(job.description ?? ""),
    department: job.category?.label ?? null,
    commitment: job.contract_time?.replace("_", " ") ?? null,
    labels: [],
    locations: place ? [place] : [],
    workplace: "UNKNOWN",
    url: job.redirect_url,
    postedAt: job.created,
    updatedAt: null,
  };
}

/** `board` is Adzuna's country code. Only the newest postings are read, so reaching the page limit is not an error. */
export async function fetchAdzuna(
  board: string, options: FetchOptions & { baseUrl?: string; crawlDelayMs?: number },
): Promise<unknown[]> {
  const { baseUrl = ADZUNA_URL, crawlDelayMs = PAUSE_MS, sleep: wait = sleep } = options;
  const key = adzunaKey();
  if (!key) throw new Error("ADZUNA_APP_ID and ADZUNA_APP_KEY are not set");
  const all: unknown[] = [];
  for (const word of ["intern", "internship"]) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (all.length > 0) await wait(crawlDelayMs);
      const query = new URLSearchParams({
        app_id: key.id, app_key: key.key, title_only: word, results_per_page: String(PAGE_SIZE),
        max_days_old: String(MAX_AGE_DAYS), sort_by: "date",
      });
      const { results } = pageSchema.parse(await fetchJson(`${baseUrl}/v1/api/jobs/${encodeURIComponent(board)}/search/${page}?${query}`, options));
      all.push(...results);
      if (results.length < PAGE_SIZE) break;
    }
  }
  return all;
}
