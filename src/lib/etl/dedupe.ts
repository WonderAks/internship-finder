import { createHash } from "node:crypto";
import type { NormalisedPosting } from "./types";

/** At or above this share of common three-word phrases, two texts are treated as the same posting. */
export const SIMILARITY_THRESHOLD = 0.85;
const SHINGLE = 3;

export function shingles(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < SHINGLE) return new Set(words.length ? [words.join(" ")] : []);
  return new Set(Array.from({ length: words.length - SHINGLE + 1 }, (_, i) => words.slice(i, i + SHINGLE).join(" ")));
}

/** Size of the intersection divided by size of the union. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const item of small) if (large.has(item)) shared++;
  return shared / (a.size + b.size - shared);
}

/** Only postings with the same company and title are compared, which avoids checking every pair. */
export function blockingKey(posting: Pick<NormalisedPosting, "company" | "title">): string {
  return `${posting.company} ${posting.title}`.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}

/** Recognises one role on two sites, where "Peakflo Pvt. Ltd." may be "Peakflo" and long titles are cut off. */
export function roleKey({ company, title }: Pick<NormalisedPosting, "company" | "title">): string {
  const name = company.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(?:private|pvt|limited|ltd|llp|llc|inc)\b/g, " ");
  const role = blockingKey({ company: "", title }).slice(0, 60);
  return `${name.replace(/\s+/g, " ").trim()} | ${role.trim()}`;
}

const byStableId = (a: NormalisedPosting, b: NormalisedPosting) =>
  a.externalId.length - b.externalId.length || (a.externalId < b.externalId ? -1 : 1);

/**
 * 1. Drops repeated ids. 2. Merges the same role posted once per city into one posting with several locations.
 * The lowest id is kept, so the result does not depend on the order in which the API returns postings.
 */
export function dedupe(
  postings: NormalisedPosting[],
  toLocationText: (locations: string[]) => string,
): { unique: NormalisedPosting[]; duplicates: number } {
  const byId = [...new Map(postings.map((p) => [p.externalId, p])).values()].sort(byStableId);
  const blocks = new Map<string, { posting: NormalisedPosting; signature: Set<string> }[]>();
  const unique: NormalisedPosting[] = [];

  for (const posting of byId) {
    const key = blockingKey(posting);
    const block = blocks.get(key) ?? [];
    blocks.set(key, block);
    const signature = shingles(posting.description);
    const match = block.find((kept) => jaccard(kept.signature, signature) >= SIMILARITY_THRESHOLD);
    if (!match) {
      const kept = { ...posting, alternates: [] as NormalisedPosting["alternates"] };
      block.push({ posting: kept, signature });
      unique.push(kept);
      continue;
    }
    const kept = match.posting;
    kept.alternates.push({ location: posting.locations.join(" · ") || "Location not given", url: posting.url });
    kept.locations = [...new Set([...kept.locations, ...posting.locations])];
    kept.locationText = toLocationText(kept.locations);
    kept.skills = [...new Set([...kept.skills, ...posting.skills])];
    if (kept.workplace !== posting.workplace) kept.workplace = "UNKNOWN";
    // The merged role is as recent as its newest posting.
    if (posting.postedAt > kept.postedAt) kept.postedAt = posting.postedAt;
  }
  return { unique, duplicates: postings.length - unique.length };
}

/** Changes whenever anything a visitor can see changes, so unchanged postings are not rewritten. */
export function contentHash(p: NormalisedPosting): string {
  const visible = [
    p.company, p.title, p.description, p.department, p.commitment, p.locations, p.workplace, p.skills, p.url,
    p.alternates, p.postedAt.toISOString(), p.classifierScore, p.classifierReasons,
  ];
  return createHash("sha256").update(JSON.stringify(visible)).digest("hex");
}
