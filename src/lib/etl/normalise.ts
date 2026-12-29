import type { Classification } from "./classifier";
import { inIndia, locationText, normaliseLocations, resolveWorkplace } from "./locations";
import { extractSkills } from "./skills";
import type { NormalisedPosting, RawPosting } from "./types";

const MAX_DESCRIPTION = 20_000;

/** Only the Indian places of a posting are kept, so `locations` is empty for a job elsewhere. */
export function normalise(raw: RawPosting, company: string, verdict: Classification): NormalisedPosting {
  const title = raw.title.replace(/\s+/g, " ").trim().slice(0, 300);
  const { locations: everywhere, mentionsRemote, mentionsHybrid } = normaliseLocations(raw.locations);
  const locations = inIndia(everywhere);
  return {
    externalId: raw.externalId,
    company,
    title,
    // PostgreSQL text columns cannot hold NUL characters.
    description: raw.description.replaceAll("\u0000", "").slice(0, MAX_DESCRIPTION),
    department: raw.department?.trim() || null,
    commitment: raw.commitment?.trim() || null,
    locations,
    locationText: locationText(locations),
    workplace: resolveWorkplace(raw.workplace, mentionsRemote, mentionsHybrid),
    skills: extractSkills(`${title}\n${raw.description}`),
    url: raw.url,
    alternates: [],
    postedAt: raw.postedAt,
    sourceUpdatedAt: raw.updatedAt,
    classifierScore: verdict.score,
    classifierReasons: verdict.reasons,
  };
}
