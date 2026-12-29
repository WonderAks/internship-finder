import { z } from "zod";
import { decodeEntities, htmlToText } from "../text/html";
import { fetchJson, type FetchOptions } from "./http";
import type { RawPosting } from "./types";

/** https://developers.greenhouse.io/job-board.html — reading jobs needs no key. */
export const GREENHOUSE_URL = "https://boards-api.greenhouse.io";

const listSchema = z.object({ jobs: z.array(z.unknown()) });

const jobSchema = z.object({
  id: z.number(),
  title: z.string().trim().min(1),
  absolute_url: z.url({ protocol: /^https?$/ }),
  location: z.object({ name: z.string().nullish() }).nullish(),
  content: z.string().nullish(),
  first_published: z.coerce.date().nullish(),
  updated_at: z.coerce.date(),
  departments: z.array(z.object({ name: z.string().nullish() })).nullish(),
  metadata: z.array(z.object({ name: z.string().nullish(), value: z.unknown() })).nullish(),
});

export function parseGreenhouseJob(input: unknown): RawPosting {
  const job = jobSchema.parse(input);
  const metadata = job.metadata ?? [];
  const text = (value: unknown) => (typeof value === "string" ? [value] : Array.isArray(value) ? value : [])
    .filter((v): v is string => typeof v === "string");
  const departments = (job.departments ?? []).flatMap((d) => (d.name ? [d.name] : []));
  const employment = metadata.find((m) => /employment|commitment|job type|worker type|time type/i.test(m.name ?? ""));
  return {
    externalId: String(job.id),
    title: decodeEntities(job.title),
    // `content` is HTML that has itself been entity-encoded, so it is decoded once before it is stripped.
    description: htmlToText(decodeEntities(job.content ?? "")),
    department: departments[0] ?? null,
    commitment: text(employment?.value)[0] ?? null,
    labels: [...departments, ...metadata.flatMap((m) => text(m.value))],
    locations: job.location?.name ? [job.location.name] : [],
    workplace: "UNKNOWN",
    url: job.absolute_url,
    postedAt: job.first_published ?? job.updated_at,
    updatedAt: job.updated_at,
  };
}

export async function fetchGreenhouse(board: string, options: FetchOptions & { baseUrl?: string }): Promise<unknown[]> {
  const base = options.baseUrl ?? GREENHOUSE_URL;
  const data = await fetchJson(`${base}/v1/boards/${encodeURIComponent(board)}/jobs?content=true`, options);
  return listSchema.parse(data).jobs;
}
