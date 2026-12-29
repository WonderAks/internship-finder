import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import pg from "pg";
import { classify } from "@/lib/etl/classifier";
import { normalise } from "@/lib/etl/normalise";
import { buildSamples, type Family } from "@/lib/sample-data";
import { InvertedIndex, type IndexOptions } from "@/lib/search/inverted-index";
import { RANKING } from "@/lib/search/service";
import { expandShorthand } from "@/lib/text/tokenize";

/**
 * Compares the BM25 index with PostgreSQL full-text search on the same documents.
 *   1. Relevance: labelled queries over the 50 sample postings (nDCG@10 and mean reciprocal rank).
 *   2. Speed: synthetic collections of 1,000, 5,000 and 20,000 postings.
 * It works in its own schema and never touches the application's data. Takes about a minute.
 */
type Doc = { id: string; title: string; company: string; skills: string; department: string; description: string };
type Fields = Omit<Doc, "id">;
type Engine = (query: string, limit: number) => Promise<string[]> | string[];

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new pg.Client({ connectionString: url });

// ---------- engines ----------
function buildIndex(docs: Doc[], ranking: IndexOptions<keyof Fields> = RANKING) {
  return new InvertedIndex<keyof Fields, null>(docs.map(({ id, ...fields }) => ({ id, fields, meta: null })), ranking);
}
const bm25 = (index: ReturnType<typeof buildIndex>): Engine => (query, limit) => {
  const all = index.search(query, { mode: "all", limit });
  return (all.total ? all : index.search(query, { mode: "any", limit })).hits.map((h) => h.id);
};

/** The same generated column, weights and index type as the real table. */
async function loadPostgres(docs: Doc[]) {
  await client.query(`DROP TABLE IF EXISTS bench_job`);
  await client.query(`CREATE UNLOGGED TABLE bench_job (id text PRIMARY KEY, title text, company text, skills text, department text, description text,
    v tsvector GENERATED ALWAYS AS (
      setweight(to_tsvector('english'::regconfig, title), 'A') || setweight(to_tsvector('english'::regconfig, company || ' ' || skills), 'B') ||
      setweight(to_tsvector('english'::regconfig, department), 'C') || setweight(to_tsvector('english'::regconfig, description), 'D')) STORED)`);
  for (let i = 0; i < docs.length; i += 1000) {
    await client.query(`INSERT INTO bench_job SELECT id, title, company, skills, department, description FROM json_populate_recordset(NULL::bench_job, $1)`,
      [JSON.stringify(docs.slice(i, i + 1000))]);
  }
  await client.query(`CREATE INDEX ON bench_job USING gin (v)`);
  await client.query(`VACUUM ANALYZE bench_job`);
}
const ALL = `plainto_tsquery('english', $1)`;
const ANY = `replace(plainto_tsquery('english', $1)::text, ' & ', ' | ')::tsquery`;
const sql = (tsquery: string) => `SELECT id, count(*) OVER () FROM bench_job WHERE v @@ ${tsquery} ORDER BY ts_rank_cd(v, ${tsquery}, 1) DESC, id LIMIT $2`;
const postgres: Engine = async (query, limit) => {
  let { rows } = await client.query<{ id: string }>(sql(ALL), [query, limit]);
  if (!rows.length) ({ rows } = await client.query<{ id: string }>(sql(ANY), [query, limit]));
  return rows.map((r) => r.id);
};

// ---------- relevance ----------
/** Grade 2: what the student is asking for. Grade 1: a neighbouring field they would still look at. */
const LABELLED: { query: string; best: Family[]; related?: Family[]; typo?: true }[] = [
  { query: "backend java", best: ["backend"] },
  { query: "swe", best: ["backend"], related: ["frontend", "mobile", "embedded", "infrastructure"] },
  { query: "front-end react", best: ["frontend"] },
  { query: "web developer", best: ["frontend"], related: ["backend"] },
  { query: "ios swift", best: ["mobile"] },
  { query: "mobile app developer", best: ["mobile"], related: ["frontend"] },
  { query: "data science", best: ["data-science"], related: ["data-engineering", "machine-learning"] },
  { query: "statistics python", best: ["data-science", "research"], related: ["machine-learning"] },
  { query: "data pipelines spark", best: ["data-engineering"] },
  { query: "ml", best: ["machine-learning"], related: ["data-science"] },
  { query: "computer vision", best: ["machine-learning"] },
  { query: "cyber security", best: ["security"] },
  { query: "kubernetes cloud", best: ["infrastructure"] },
  { query: "c++ firmware", best: ["embedded"], related: ["robotics"] },
  { query: "robotics", best: ["robotics"] },
  { query: "ux design figma", best: ["design"] },
  { query: "user research", best: ["design"] },
  { query: "product manager", best: ["product"] },
  { query: "marketing social media", best: ["marketing"] },
  { query: "finance excel", best: ["finance"] },
  { query: "human resources", best: ["people"] },
  { query: "game programming", best: ["games"] },
  { query: "machne learning", best: ["machine-learning"], related: ["data-science"], typo: true },
  { query: "markting", best: ["marketing"], typo: true },
  { query: "robotcs engineer", best: ["robotics"], typo: true },
];

const dcg = (grades: number[]) => grades.reduce((sum, g, i) => sum + (2 ** g - 1) / Math.log2(i + 2), 0);

async function relevance(engine: Engine, families: Map<string, Family>, queries: typeof LABELLED) {
  let ndcg = 0;
  let mrr = 0;
  for (const { query, best, related = [] } of queries) {
    const grade = (id: string) => (best.includes(families.get(id)!) ? 2 : related.includes(families.get(id)!) ? 1 : 0);
    const found = (await engine(expandShorthand(query), 10)).map(grade);
    const ideal = [...families.keys()].map(grade).sort((a, b) => b - a).slice(0, 10);
    ndcg += dcg(found) / dcg(ideal);
    const first = found.indexOf(2);
    mrr += first < 0 ? 0 : 1 / (first + 1);
  }
  return { ndcg: ndcg / queries.length, mrr: mrr / queries.length };
}

// ---------- speed ----------
/** Deterministic, so every run measures the same collection. */
function randomizer(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function synthesise(base: Doc[], size: number): Doc[] {
  const random = randomizer(42);
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)]!;
  const vocabulary = [...new Set(base.flatMap((d) => d.description.toLowerCase().match(/[a-z]{3,}/g) ?? []))];
  // Zipf-like: a few words are very common and most are rare, as in real text.
  const rare = Array.from({ length: 20_000 }, (_, i) => `${vocabulary[i % vocabulary.length]}${(i * 7919).toString(36).replace(/\d/g, "x")}`);
  const word = () => (random() < 0.8 ? vocabulary[Math.floor(vocabulary.length * random() ** 2)]! : rare[Math.floor(rare.length * random() ** 3)]!);
  return Array.from({ length: size }, (_, i) => {
    const source = pick(base);
    const filler = Array.from({ length: 80 + Math.floor(random() * 160) }, word).join(" ");
    return { ...source, id: `d${i}`, title: `${source.title} ${pick(vocabulary)}`, skills: random() < 0.5 ? source.skills : pick(base).skills, description: `${source.description} ${filler}` };
  });
}
const SPEED_QUERIES = ["python", "software engineer", "machine learning pytorch", "marketing seo", "embedded firmware c++", "intern", "product design figma prototype", "zebra python"];
const percentile = (values: number[], p: number) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))]!;
const summarise = (values: number[]) => ({ p50: percentile(values, 0.5), p95: percentile(values, 0.95) });

const WARM_UP_ROUNDS = 2;
const MIN_ROUNDS = 10;
const MAX_ROUNDS = 100;
const BUDGET_MS = 4_000;

async function speed(docs: Doc[]) {
  let started = performance.now();
  const index = buildIndex(docs);
  const indexBuildMs = performance.now() - started;
  started = performance.now();
  await loadPostgres(docs);
  const pgLoadMs = performance.now() - started;
  const custom = bm25(index);
  console.error(`${docs.length} postings: index ${Math.round(indexBuildMs)} ms, PostgreSQL load ${Math.round(pgLoadMs)} ms`);
  const times = { bm25: [] as number[], pg: [] as number[], server: [] as number[] };
  // Every query runs at least MIN_ROUNDS times. Large collections stop there; small ones use up their time budget.
  // The first rounds warm up the JIT compiler and PostgreSQL's cache, and are not counted.
  let deadline = Infinity;
  for (let round = -WARM_UP_ROUNDS; round < MIN_ROUNDS || (round < MAX_ROUNDS && performance.now() < deadline); round++) {
    if (round === 0) deadline = performance.now() + BUDGET_MS;
    for (const query of SPEED_QUERIES) {
      // Alternate the order, so that neither engine always runs right after the other.
      for (const engine of round % 2 ? (["bm25", "pg"] as const) : (["pg", "bm25"] as const)) {
        const t = performance.now();
        await (engine === "bm25" ? custom : postgres)(query, 20);
        if (round >= 0) times[engine].push(performance.now() - t);
      }
      if (round >= 0 && round < 3) {
        // Add up the same statements the engine runs: the partial-match query only follows an empty first result.
        const explain = async (tsquery: string) =>
          (await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql(tsquery)}`, [query, 20])).rows[0]["QUERY PLAN"][0];
        const first = await explain(ALL);
        const second = first.Plan["Actual Rows"] === 0 ? await explain(ANY) : null;
        times.server.push(first["Execution Time"] + (second?.["Execution Time"] ?? 0));
      }
    }
  }
  return { size: docs.length, terms: index.termCount, indexBuildMs, pgLoadMs, samples: times.bm25.length, bm25: summarise(times.bm25), postgres: summarise(times.pg), postgresServer: summarise(times.server) };
}

// ---------- report ----------
const samples = buildSamples(new Date("2026-12-29T00:00:00Z"));
const base: Doc[] = samples.map(({ raw, company }) => {
  const p = normalise(raw, company, classify(raw));
  return { id: p.externalId, title: p.title, company, skills: p.skills.join(" "), department: p.department ?? "", description: p.description };
});
const families = new Map(samples.map((s) => [s.raw.externalId, s.family]));
const n = (value: number, digits = 2) => value.toFixed(digits);

try {
  await client.connect();
  // An ordinary table uses the shared cache as the real one does. Its schema is removed at the end.
  await client.query(`DROP SCHEMA IF EXISTS search_benchmark CASCADE; CREATE SCHEMA search_benchmark; SET search_path TO search_benchmark`);
  await loadPostgres(base);
  const flat: typeof RANKING = {
    k1: RANKING.k1,
    fields: { title: { weight: 1, b: 0.75 }, company: { weight: 1, b: 0.75 }, skills: { weight: 1, b: 0.75 }, department: { weight: 1, b: 0.75 }, description: { weight: 1, b: 0.75 } },
  };
  const clean = LABELLED.filter((q) => !q.typo);
  const typos = LABELLED.filter((q) => q.typo);
  const rows = [];
  for (const [name, engine] of [["BM25F (this project)", bm25(buildIndex(base))], ["BM25F with equal field weights", bm25(buildIndex(base, flat))], ["PostgreSQL full-text search", postgres]] as const) {
    const a = await relevance(engine, families, clean);
    const b = await relevance(engine, families, typos);
    rows.push(`| ${name} | ${n(a.ndcg, 3)} | ${n(a.mrr, 3)} | ${n(b.ndcg, 3)} |`);
  }
  const speeds = [];
  for (const size of [1_000, 5_000, 20_000]) speeds.push(await speed(synthesise(base, size)));
  const version = (await client.query("SHOW server_version")).rows[0].server_version;

  const report = `# Search benchmark

Generated by \`npm run bench\` on ${new Date().toISOString().slice(0, 10)}. Node ${process.version}, PostgreSQL ${version}, ${os.cpus()[0]?.model.trim()}, ${os.platform()}.

## Relevance

${clean.length} labelled queries, plus ${typos.length} with a typo, over the ${base.length} sample postings. 1.000 is a perfect ranking.

| Engine | nDCG@10 | MRR | nDCG@10 with typos |
| --- | ---: | ---: | ---: |
${rows.join("\n")}

## Speed

Top 20 plus the total count, in milliseconds. ${SPEED_QUERIES.length} queries, from very rare to matching every posting.

| Postings | Searches per engine | BM25 p50 | BM25 p95 | PostgreSQL p50 | PostgreSQL p95 | PostgreSQL p50, server only |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${speeds.map((s) => `| ${s.size.toLocaleString("en")} | ${s.samples} | ${n(s.bm25.p50, 3)} | ${n(s.bm25.p95, 3)} | ${n(s.postgres.p50)} | ${n(s.postgres.p95)} | ${n(s.postgresServer.p50)} |`).join("\n")}

| Postings | Distinct terms | Build the BM25 index | Load and index in PostgreSQL |
| ---: | ---: | ---: | ---: |
${speeds.map((s) => `| ${s.size.toLocaleString("en")} | ${s.terms.toLocaleString("en")} | ${n(s.indexBuildMs, 0)} ms | ${n(s.pgLoadMs, 0)} ms |`).join("\n")}

## How to read this

- The relevance set is small, and its labels were written by the author of the ranking. It catches regressions; it does not prove that one engine is better in general.
- The speed collections are synthetic. The BM25 index runs inside the Node process, while PostgreSQL's time includes a round trip to the database, which is what a request pays. "Server only" is PostgreSQL's own execution time.
- Most of PostgreSQL's time goes into ranking: \`ts_rank_cd\` has to read the stored vector of every matching posting, while finding the matches with the GIN index is only part of the cost. The BM25 index has its term weights ready in memory.
- PostgreSQL needs no memory in the web process, no rebuild after a refresh and no warm-up, which these numbers do not show.
`;
  await mkdir("docs", { recursive: true });
  await writeFile("docs/BENCHMARK.md", report);
  console.log(report);
} finally {
  await client.query(`DROP SCHEMA IF EXISTS search_benchmark CASCADE`).catch(() => {});
  await client.end();
}
