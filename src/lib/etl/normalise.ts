import type { Classification } from "./classifier";
import { locationText, normaliseLocations, resolveWorkplace } from "./locations";
import { extractSkills } from "./skills";
import type { NormalisedPosting, RawPosting } from "./types";

const MAX_DESCRIPTION = 20_000;


export function normalise(raw: RawPosting, company: string, verdict: Classification): NormalisedPosting {
  const title = raw.title.replace(/\s+/g, " ").trim().slice(0, 300);
  const { locations, mentionsRemote, mentionsHybrid } = normaliseLocations(raw.locations);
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
