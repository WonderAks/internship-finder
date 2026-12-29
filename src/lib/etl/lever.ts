import { z } from "zod";
import { htmlToText } from "../text/html";
import { fetchJson, sleep, type FetchOptions } from "./http";
import type { RawPosting, WorkplaceName } from "./types";

/** https://github.com/lever/postings-api — published postings are public and need no key. */
export const LEVER_URL = "https://api.lever.co";
export const LEVER_PAGE_SIZE = 100;
/** api.lever.co/robots.txt asks for one second between requests. */
export const LEVER_CRAWL_DELAY_MS = 1_000;
const MAX_PAGES = 50;

const jobSchema = z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  createdAt: z.number().positive(),
  workplaceType: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  additionalPlain: z.string().nullish(),
  categories: z
    .object({
      commitment: z.string().nullish(),
      department: z.string().nullish(),
      team: z.string().nullish(),
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
    })
    .nullish(),
});

/** The docs say "on-site" but the API answers "onsite", so both are accepted. */
const WORKPLACES: Record<string, WorkplaceName> = {
  remote: "REMOTE", hybrid: "HYBRID", onsite: "ONSITE", "on-site": "ONSITE",
};

export function parseLeverJob(input: unknown): RawPosting {
  const job = jobSchema.parse(input);
  const c = job.categories ?? {};
  const lists = (job.lists ?? []).map((l) => `${htmlToText(l.text ?? "")}\n${htmlToText(l.content ?? "")}`);
  return {
    externalId: job.id,
    title: job.text,
    description: [job.descriptionPlain, ...lists, job.additionalPlain].filter((p) => p?.trim()).join("\n\n").trim(),
    department: c.team ?? c.department ?? null,
    commitment: c.commitment ?? null,
    labels: [c.team, c.department].filter((v): v is string => Boolean(v)),
    locations: c.allLocations?.length ? c.allLocations : c.location ? [c.location] : [],
    workplace: WORKPLACES[job.workplaceType?.toLowerCase() ?? ""] ?? "UNKNOWN",
    url: job.hostedUrl,
    postedAt: new Date(job.createdAt),
    updatedAt: null,
  };
}

export async function fetchLever(
  board: string,
  options: FetchOptions & { baseUrl?: string; crawlDelayMs?: number },
): Promise<unknown[]> {
  const { baseUrl = LEVER_URL, crawlDelayMs = LEVER_CRAWL_DELAY_MS, sleep: wait = sleep } = options;
  const all: unknown[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    if (page > 0) await wait(crawlDelayMs);
    const query = `mode=json&skip=${page * LEVER_PAGE_SIZE}&limit=${LEVER_PAGE_SIZE}`;
    const url = `${baseUrl}/v0/postings/${encodeURIComponent(board)}?${query}`;
    const batch = z.array(z.unknown()).parse(await fetchJson(url, options));
    all.push(...batch);
    if (batch.length < LEVER_PAGE_SIZE) return all;
  }
  throw new Error(`${board} has more than ${MAX_PAGES * LEVER_PAGE_SIZE} postings; refusing a partial import`);
}
