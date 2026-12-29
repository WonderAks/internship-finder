import { z } from "zod";
import { SKILL_NAMES } from "./etl/skills";

export const PAGE_SIZE = 20;
export const POSTED_OPTIONS = [
  { value: "1", label: "Past 24 hours" },
  { value: "7", label: "Past week" },
  { value: "14", label: "Past 2 weeks" },
  { value: "30", label: "Past month" },
  { value: "90", label: "Past 3 months" },
] as const;
export const WORKPLACE_OPTIONS = [
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "On-site" },
] as const;

const cleanText = (max: number, name: string) =>
  z.string().transform((s) => s.replace(/[\p{Cc}\s]+/gu, " ").trim()).pipe(z.string().max(max, `${name} can be at most ${max} characters`));
const list = (values: readonly string[], name: string) =>
  z.string()
    .transform((s) => [...new Set(s.split(",").map((v) => v.trim()).filter(Boolean))])
    .pipe(z.array(z.enum(values as [string, ...string[]], `Unknown ${name}`)).max(15, `Choose at most 15 ${name}s`));

export const filterSchema = z.object({
  q: cleanText(120, "Search").default(""),
  location: cleanText(80, "Location").default(""),
  workplace: list(WORKPLACE_OPTIONS.map((o) => o.value), "workplace").default([]),
  skills: list(SKILL_NAMES, "skill").default([]),
  posted: z.enum(["", ...POSTED_OPTIONS.map((o) => o.value)], "Unknown date range").default(""),
  sort: z.enum(["relevance", "newest"], "Sort must be relevance or newest").default("relevance"),
  engine: z.enum(["bm25", "postgres"], "Engine must be bm25 or postgres").default("bm25"),
  page: z.coerce.number("Page must be a number").int("Page must be a whole number").min(1, "Page starts at 1").max(1000, "Page is too high").default(1),
});

export type Filters = z.output<typeof filterSchema> & {
  /** Set by the JSON API only: some sites do not allow their jobs to be passed on to other programs. */
  shareableOnly?: boolean;
};
export const DEFAULT_FILTERS: Filters = filterSchema.parse({});

type RawParams = Record<string, string | string[] | undefined>;
const FIELDS = Object.keys(filterSchema.shape) as (keyof typeof filterSchema.shape)[];

const firstValues = (params: RawParams): Record<string, string> =>
  Object.fromEntries(FIELDS.flatMap((key) => {
    const value = params[key];
    // "?skills=a&skills=b" means the same as "?skills=a,b"; for other fields the first value counts.
    const single = Array.isArray(value) ? (key === "skills" || key === "workplace" ? value.join(",") : value[0]) : value;
    return single === undefined || single === "" ? [] : [[key, single]];
  }));

/** For the API: any invalid value is an error. */
export const parseFilters = (params: RawParams) => filterSchema.safeParse(firstValues(params));

/** For pages: an invalid value in a shared or old link is dropped and reported, never an error page. */
export function parseFiltersLeniently(params: RawParams): { filters: Filters; ignored: string[] } {
  const values = firstValues(params);
  const first = filterSchema.safeParse(values);
  if (first.success) return { filters: first.data, ignored: [] };
  const ignored = [...new Set(first.error.issues.map((issue) => String(issue.path[0])))];
  for (const key of ignored) delete values[key];
  return { filters: filterSchema.parse(values), ignored };
}

/** The shortest URL for a set of filters. Defaults are left out so that links stay readable. */
export function toQueryString(filters: Partial<Filters>): string {
  const params = new URLSearchParams();
  for (const key of FIELDS) {
    const value = filters[key];
    if (value === undefined) continue;
    const text = Array.isArray(value) ? value.join(",") : String(value);
    if (text !== String(DEFAULT_FILTERS[key])) params.set(key, text);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const hasActiveFilters = (f: Filters) =>
  Boolean(f.q || f.location || f.workplace.length || f.skills.length || f.posted);
