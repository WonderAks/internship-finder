import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { db as defaultDb } from "../db";
import { locationNeedle, withoutCountry } from "../etl/locations";
import { DEFAULT_FILTERS, PAGE_SIZE, type Filters } from "../filters";
import { logger } from "../logger";
import { LruCache } from "../lru-cache";
import { queryTerms, snippet } from "../text/highlight";
import { expandShorthand } from "../text/tokenize";
import { InvertedIndex, type Correction, type IndexOptions } from "./inverted-index";

type SearchField = "title" | "company" | "skills" | "department" | "description";
/** Himalayas and Adzuna let this site show their jobs, but not hand them on in a feed or an API. */
const NOT_SHAREABLE = ["HIMALAYAS", "ADZUNA"];
export type DocumentMeta = {
  provider: string; id: string; locationText: string; workplace: string; skills: ReadonlySet<string>; postedAt: number;
};

/** Titles matter most, then company and skills. `npm run bench` compares these weights with equal ones. */
export const RANKING: IndexOptions<SearchField> = {
  fields: {
    title: { weight: 5, b: 0.4 },
    skills: { weight: 2, b: 0.3 },
    company: { weight: 3, b: 0 },
    department: { weight: 1.5, b: 0.2 },
    description: { weight: 1, b: 0.75 },
  },
  k1: 1.2,
};

export type FacetCount = { name: string; count: number };
export type Snapshot = {
  version: number;
  /** True when there are no live postings and the labelled samples are shown instead. */
  isSample: boolean;
  index: InvertedIndex<SearchField, DocumentMeta>;
  total: number;
  companies: number;
  facets: { skills: FacetCount[]; locations: FacetCount[]; workplaces: Record<string, number> };
};

export type JobSummary = {
  id: string; title: string; company: string; department: string | null; locations: string[]; workplace: string;
  skills: string[]; postedAt: string; isSample: boolean; isClosed: boolean; snippet: string;
  provider: string;
};
export type SearchResult = {
  items: JobSummary[];
  total: number;
  page: number;
  pageCount: number;
  /** all: every word matched. any: no posting had every word, so partial matches are shown. browse: no query. */
  match: "all" | "any" | "browse";
  engine: "bm25" | "postgres";
  /** Time spent matching and ranking, without loading the rows to display. */
  tookMs: number;
  corrections: Correction[];
  /** The query after shorthand and corrections, used for highlighting. */
  effectiveQuery: string;
  isSample: boolean;
};

const indexColumns = {
  provider: true, id: true, title: true, company: true, skills: true, department: true, description: true,
  locationText: true, locations: true, workplace: true, postedAt: true,
} as const;

const countBy = (values: Iterable<string>): FacetCount[] => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
};

const summaryColumns = {
  provider: true, id: true, title: true, company: true, department: true, locations: true, workplace: true,
  skills: true, postedAt: true, isSample: true, closedAt: true, description: true,
} as const;

export function toSummary(
  job: { postedAt: Date; closedAt: Date | null; description: string } & Omit<JobSummary, "postedAt" | "snippet" | "isClosed">,
  terms: ReadonlySet<string> = new Set(),
): JobSummary {
  const { description, postedAt, closedAt, ...rest } = job;
  return { ...rest, postedAt: postedAt.toISOString(), isClosed: closedAt !== null, snippet: snippet(description, terms) };
}

type Ranked = { ids: string[]; total: number; match: SearchResult["match"]; tookMs: number; corrections: Correction[] };

const STATE_TTL_MS = 5_000;
const RESULT_TTL_MS = 60_000;

export class SearchService {
  private snapshot: Snapshot | null = null;
  private checkedAt = 0;
  private loading: Promise<Snapshot> | null = null;
  private readonly results = new LruCache<SearchResult>(500, RESULT_TTL_MS);

  constructor(private readonly db: PrismaClient) {}

  /** The current index. The data version is checked every few seconds; the index is rebuilt only if it moved. */
  async current(): Promise<Snapshot> {
    if (this.snapshot && Date.now() - this.checkedAt < STATE_TTL_MS) return this.snapshot;
    // Requests that arrive together share one check and one rebuild.
    return (this.loading ??= this.refresh().finally(() => (this.loading = null)));
  }

  private async refresh(): Promise<Snapshot> {
    // The version is read before the rows: a write in between only causes one extra rebuild later.
    const state = await this.db.searchState.findUnique({ where: { id: 1 } });
    const version = state?.version ?? 0;
    if (this.snapshot?.version !== version) {
      const started = performance.now();
      const live = await this.db.job.findMany({ where: { isSample: false, closedAt: null }, select: indexColumns });
      const isSample = live.length === 0;
      const jobs = isSample ? await this.db.job.findMany({ where: { isSample: true, closedAt: null }, select: indexColumns }) : live;
      this.snapshot = {
        version,
        isSample,
        total: jobs.length,
        companies: new Set(jobs.map((j) => j.company)).size,
        index: new InvertedIndex<SearchField, DocumentMeta>(
          jobs.map((job) => ({
            id: job.id,
            fields: {
              title: job.title, company: job.company, skills: job.skills.join(" "),
              department: job.department ?? "", description: job.description,
            },
            meta: {
              provider: job.provider, id: job.id, locationText: job.locationText, workplace: job.workplace,
              skills: new Set(job.skills), postedAt: job.postedAt.getTime(),
            },
          })),
          RANKING,
        ),
        facets: {
          skills: countBy(jobs.flatMap((j) => j.skills)),
          locations: countBy(jobs.flatMap((j) => j.locations.map(withoutCountry))),
          workplaces: Object.fromEntries(countBy(jobs.map((j) => j.workplace.toLowerCase())).map((w) => [w.name, w.count])),
        },
      };
      logger.info("search index built", {
        version, documents: jobs.length, terms: this.snapshot.index.termCount, isSample, ms: Math.round(performance.now() - started),
      });
    }
    this.checkedAt = Date.now();
    return this.snapshot;
  }

  async search(filters: Filters): Promise<SearchResult> {
    const snapshot = await this.current();
    const key = JSON.stringify([snapshot.version, filters]);
    const cached = this.results.get(key);
    if (cached) return cached;
    let result = await this.execute(filters, snapshot);
    // A bookmarked page can lie beyond the end after postings close: show the last page instead of nothing.
    if (result.items.length === 0 && result.total > 0) result = await this.execute({ ...filters, page: result.pageCount }, snapshot);
    this.results.set(key, result);
    return result;
  }

  /** Other open postings that share the most telling words of this title. */
  async similar(job: { id: string; title: string; skills: string[] }, limit = 3): Promise<JobSummary[]> {
    const { index } = await this.current();
    // Words that nearly every posting has say nothing about the field.
    const title = job.title.replace(/\b(?:intern(?:ship)?|co-?op|summer|autumn|fall|winter|spring|20\d\d|program(?:me)?)\b/gi, " ");
    const ids = index
      .search(`${title} ${job.skills.slice(0, 4).join(" ")}`, { mode: "any", limit: limit + 1, tieBreak: byNewest })
      .hits.map((h) => h.id).filter((id) => id !== job.id).slice(0, limit);
    const rows = new Map((await this.db.job.findMany({ where: { id: { in: ids } }, select: summaryColumns })).map((r) => [r.id, r]));
    return ids.flatMap((id) => (rows.has(id) ? [toSummary(rows.get(id)!)] : []));
  }

  private async execute(filters: Filters, snapshot: Snapshot): Promise<SearchResult> {
    const query = expandShorthand(filters.q);
    const ranked = query && filters.engine === "bm25" && filters.sort === "relevance"
      ? this.rankWithIndex(query, filters, snapshot)
      : query && filters.engine === "bm25"
        ? await this.newestFromIndex(query, filters, snapshot)
        : await this.rankWithPostgres(query, filters, snapshot);
    const { ids, total, match, tookMs, corrections } = ranked;
    const effectiveQuery = [query, ...corrections.map((c) => c.to)].join(" ").trim();
    const rows = new Map((await this.db.job.findMany({ where: { id: { in: ids } }, select: summaryColumns })).map((r) => [r.id, r]));
    const terms = queryTerms(effectiveQuery);
    return {
      items: ids.flatMap((id) => (rows.has(id) ? [toSummary(rows.get(id)!, terms)] : [])),
      total, match, tookMs, corrections, effectiveQuery,
      page: filters.page,
      pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      engine: filters.engine,
      isSample: snapshot.isSample,
    };
  }

  private rankWithIndex(query: string, filters: Filters, { index }: Snapshot, newest = false): Ranked {
    const started = performance.now();
    const filter = metaFilter(filters);
    const page = newest ? { offset: 0, limit: index.size } : { offset: (filters.page - 1) * PAGE_SIZE, limit: PAGE_SIZE };
    const options = { ...page, filter, tieBreak: byNewest };
    let match: "all" | "any" = "all";
    let outcome = index.search(query, { ...options, mode: "all" });
    if (outcome.total === 0) {
      // Fall back only when no posting at all has every word. If the filters removed them, say so honestly.
      const existsWithoutFilters = index.search(query, { mode: "all", limit: 1 }).total > 0;
      if (!existsWithoutFilters) {
        match = "any";
        outcome = index.search(query, { ...options, mode: "any" });
      }
    }
    return {
      ids: outcome.hits.map((h) => h.id), total: outcome.total, match, corrections: outcome.corrections,
      tookMs: performance.now() - started,
    };
  }

  /** Same matches as the index finds, but ordered by date. */
  private async newestFromIndex(query: string, filters: Filters, snapshot: Snapshot): Promise<Ranked> {
    const started = performance.now();
    const all = this.rankWithIndex(query, filters, snapshot, true);
    const offset = (filters.page - 1) * PAGE_SIZE;
    const rows = await this.db.job.findMany({
      where: { id: { in: all.ids } }, select: { id: true }, orderBy: [{ postedAt: "desc" }, { id: "asc" }], skip: offset, take: PAGE_SIZE,
    });
    return { ...all, ids: rows.map((r) => r.id), tookMs: performance.now() - started };
  }

  private async rankWithPostgres(query: string, filters: Filters, { isSample }: Pick<Snapshot, "isSample">): Promise<Ranked> {
    const started = performance.now();
    const run = (mode: "all" | "any", applied = filters, limit = PAGE_SIZE) =>
      this.db.$queryRaw<{ id: string; total: bigint }[]>(postgresSearchSql({ query, mode, filters: applied, isSample, limit }));
    let match: "all" | "any" | "browse" = query ? "all" : "browse";
    let rows = await run("all");
    if (query && rows.length === 0 && filters.page === 1) {
      const existsWithoutFilters = (await run("all", { ...DEFAULT_FILTERS, q: filters.q }, 1)).length > 0;
      if (!existsWithoutFilters) {
        match = "any";
        rows = await run("any");
      }
    } else if (rows.length === 0 && filters.page > 1) {
      // Beyond the last page the window count is lost, so it is read from page 1.
      const first = await this.rankWithPostgres(query, { ...filters, page: 1 }, { isSample });
      if (first.match === "any") rows = await run("any");
      return { ...first, ids: rows.map((r) => r.id), tookMs: performance.now() - started };
    }
    return {
      ids: rows.map((r) => r.id), total: Number(rows[0]?.total ?? 0), match, corrections: [],
      tookMs: performance.now() - started,
    };
  }
}

const byNewest = (a: DocumentMeta, b: DocumentMeta) => b.postedAt - a.postedAt || (a.id < b.id ? -1 : 1);

const postedSince = (filters: Filters): number | null =>
  filters.posted ? Date.now() - Number(filters.posted) * 86_400_000 : null;

/** The in-memory twin of `postgresSearchSql`'s WHERE clause. An integration test checks that they agree. */
export function metaFilter(filters: Filters): ((meta: DocumentMeta) => boolean) | undefined {
  const needle = filters.location ? locationNeedle(filters.location) : null;
  const workplaces = new Set(filters.workplace.map((w) => w.toUpperCase()));
  const since = postedSince(filters);
  if (!needle && workplaces.size === 0 && filters.skills.length === 0 && since === null && !filters.shareableOnly) return undefined;
  return (meta) =>
    (!needle || meta.locationText.includes(needle)) &&
    (workplaces.size === 0 || workplaces.has(meta.workplace)) &&
    (filters.skills.length === 0 || filters.skills.some((s) => meta.skills.has(s))) &&
    (since === null || meta.postedAt >= since) &&
    (!filters.shareableOnly || !NOT_SHAREABLE.includes(meta.provider));
}

type SqlSearch = { query: string; mode: "all" | "any"; filters: Filters; isSample: boolean; limit?: number };

export function postgresSearchSql({ query, mode, filters, isSample, limit = PAGE_SIZE }: SqlSearch): Prisma.Sql {
  const where = [Prisma.sql`"closedAt" IS NULL`, Prisma.sql`"isSample" = ${isSample}`];
  if (filters.location) {
    // The needle holds only letters, digits and spaces, so it has no LIKE wildcards to escape.
    where.push(Prisma.sql`"locationText" LIKE ${`%${locationNeedle(filters.location)}%`}`);
  }
  if (filters.workplace.length) where.push(Prisma.sql`"workplace"::text = ANY(${filters.workplace.map((w) => w.toUpperCase())})`);
  if (filters.skills.length) where.push(Prisma.sql`"skills" && ${filters.skills}::text[]`);
  const since = postedSince(filters);
  if (since !== null) where.push(Prisma.sql`"postedAt" >= ${new Date(since)}`);

  if (filters.shareableOnly) where.push(Prisma.sql`"provider"::text <> ALL(${NOT_SHAREABLE})`);

  // plainto_tsquery joins words with "&". For partial matches the same query is joined with "|".
  const tsquery = mode === "all"
    ? Prisma.sql`plainto_tsquery('english', ${query})`
    : Prisma.sql`replace(plainto_tsquery('english', ${query})::text, ' & ', ' | ')::tsquery`;
  if (query) where.push(Prisma.sql`"searchVector" @@ ${tsquery}`);
  const order = query && filters.sort === "relevance"
    // Normalisation 1 divides the rank by 1 + log(document length).
    ? Prisma.sql`ts_rank_cd("searchVector", ${tsquery}, 1) DESC, "postedAt" DESC, "id"`
    : Prisma.sql`"postedAt" DESC, "id"`;
  return Prisma.sql`
    SELECT "id", count(*) OVER () AS total FROM "Job"
    WHERE ${Prisma.join(where, " AND ")}
    ORDER BY ${order} LIMIT ${limit} OFFSET ${(filters.page - 1) * PAGE_SIZE}`;
}

const store = globalThis as typeof globalThis & { __search?: SearchService };
export const searchService = (): SearchService => (store.__search ??= new SearchService(defaultDb()));
