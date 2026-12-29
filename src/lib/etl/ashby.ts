import { z } from "zod";
import { fetchJson, type FetchOptions } from "./http";
import type { RawPosting, WorkplaceName } from "./types";

/** https://developers.ashbyhq.com/docs/public-job-posting-api — needs no key. */
export const ASHBY_URL = "https://api.ashbyhq.com";

const listSchema = z.object({ jobs: z.array(z.unknown()) });
const place = z.object({
  location: z.string().nullish(),
  address: z.object({ postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish() }).nullish(),
});
const jobSchema = place.extend({
  id: z.string().min(1),
  title: z.string().trim().min(1),
  jobUrl: z.url({ protocol: /^https?$/ }),
  publishedAt: z.coerce.date(),
  descriptionPlain: z.string().nullish(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  employmentType: z.string().nullish(),
  workplaceType: z.string().nullish(),
  isRemote: z.boolean().nullish(),
  secondaryLocations: z.array(place).nullish(),
});

const WORKPLACES: Record<string, WorkplaceName> = { remote: "REMOTE", hybrid: "HYBRID", onsite: "ONSITE" };

/** "Bengaluru" and the country "India" become "Bengaluru, India". */
function placeName({ location, address }: z.output<typeof place>): string[] {
  if (!location) return [];
  const country = address?.postalAddress?.addressCountry;
  return [country && !location.toLowerCase().includes(country.toLowerCase()) ? `${location}, ${country}` : location];
}

export function parseAshbyJob(input: unknown): RawPosting {
  const job = jobSchema.parse(input);
  return {
    externalId: job.id,
    title: job.title,
    description: job.descriptionPlain?.trim() ?? "",
    department: job.team ?? job.department ?? null,
    // "FullTime" is written as one word.
    commitment: job.employmentType?.replace(/([a-z])([A-Z])/g, "$1 $2") ?? null,
    labels: [job.team, job.department].filter((v): v is string => Boolean(v)),
    locations: [job, ...(job.secondaryLocations ?? [])].flatMap(placeName),
    workplace: WORKPLACES[job.workplaceType?.toLowerCase() ?? ""] ?? (job.isRemote ? "REMOTE" : "UNKNOWN"),
    url: job.jobUrl,
    postedAt: job.publishedAt,
    updatedAt: null,
  };
}

/** Postings that the company marked as unlisted are only meant for people who have the link. */
const isUnlisted = (job: unknown) => typeof job === "object" && job !== null && "isListed" in job && job.isListed === false;

export async function fetchAshby(board: string, options: FetchOptions & { baseUrl?: string }): Promise<unknown[]> {
  const data = await fetchJson(`${options.baseUrl ?? ASHBY_URL}/posting-api/job-board/${encodeURIComponent(board)}`, options);
  return listSchema.parse(data).jobs.filter((job) => !isUnlisted(job));
}
