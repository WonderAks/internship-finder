import { z } from "zod";
import { htmlToText } from "../text/html";
import { fetchJson, sleep, type FetchOptions } from "./http";
import type { RawPosting } from "./types";

/** https://help.workable.com/hc/en-us/articles/115012771647 — the public endpoint for published jobs needs no key. */
export const WORKABLE_URL = "https://www.workable.com";
/** Workable limits requests per address, so the companies are read slowly and one at a time. */
const PAUSE_MS = 2_000;

const listSchema = z.object({ jobs: z.array(z.unknown()) });
const jobSchema = z.object({
  shortcode: z.string().min(1),
  title: z.string().trim().min(1),
  url: z.url({ protocol: /^https?$/ }),
  published_on: z.coerce.date(),
  description: z.string().nullish(),
  department: z.string().nullish(),
  employment_type: z.string().nullish(),
  telecommuting: z.boolean().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  country: z.string().nullish(),
  locations: z.array(z.object({ city: z.string().nullish(), region: z.string().nullish(), country: z.string().nullish() })).nullish(),
});

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ");

export function parseWorkableJob(input: unknown): RawPosting {
  const job = jobSchema.parse(input);
  const all = (job.locations ?? []).map((l) => join(l.city, l.region, l.country)).filter(Boolean);
  const single = join(job.city, job.state, job.country);
  return {
    externalId: job.shortcode,
    title: job.title,
    description: htmlToText(job.description ?? ""),
    department: job.department || null,
    commitment: job.employment_type || null,
    labels: job.department ? [job.department] : [],
    locations: all.length ? all : single ? [single] : [],
    workplace: job.telecommuting ? "REMOTE" : "UNKNOWN",
    url: job.url,
    postedAt: job.published_on,
    updatedAt: null,
  };
}

export async function fetchWorkable(
  board: string, options: FetchOptions & { baseUrl?: string; crawlDelayMs?: number },
): Promise<unknown[]> {
  const { baseUrl = WORKABLE_URL, crawlDelayMs = PAUSE_MS, sleep: wait = sleep } = options;
  await wait(crawlDelayMs);
  return listSchema.parse(await fetchJson(`${baseUrl}/api/accounts/${encodeURIComponent(board)}?details=true`, options)).jobs;
}
