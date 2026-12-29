import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/lib/db";
import { DEFAULT_FILTERS, PAGE_SIZE, type Filters } from "@/lib/filters";
import { seedSamples } from "@/lib/sample-data";
import { SearchService } from "@/lib/search/service";

const db = createDb();
const service = new SearchService(db);
const search = (filters: Partial<Filters>) => service.search({ ...DEFAULT_FILTERS, ...filters });
const titles = async (filters: Partial<Filters>) => (await search(filters)).items.map((i) => i.title);

beforeAll(async () => {
  await db.$executeRaw`TRUNCATE "Job", "EtlRun", "SearchState" CASCADE`;
  await seedSamples(db);
});
afterAll(() => db.$disconnect());

describe.each(["bm25", "postgres"] as const)("%s search", (engine) => {
  it("ranks the obvious answer first", async () => {
    expect((await titles({ q: "machine learning", engine }))[0]).toContain("Machine Learning Intern");
    expect((await titles({ q: "SWE payments", engine }))[0]).toContain("Payments");
  });
  it("falls back to partial matches and says so", async () => {
    const result = await search({ q: "python zeppelin", engine });
    expect(result.match).toBe("any");
    expect(result.total).toBeGreaterThan(0);
  });
  it("does not fall back when only the filters removed the matches", async () => {
    const result = await search({ q: "robotics", location: "Atlantis", engine });
    expect(result).toMatchObject({ total: 0, match: "all", pageCount: 1 });
  });
  it("pages through every result once, and shows the last page when asked for more", async () => {
    const q = "intern";
    const first = await search({ q, engine });
    expect(first.total).toBe(50);
    const ids: string[] = [];
    for (let page = 1; page <= first.pageCount; page++) ids.push(...(await search({ q, engine, page })).items.map((i) => i.id));
    expect(ids).toHaveLength(first.total);
    expect(new Set(ids).size).toBe(first.total);
    expect(await search({ q, engine, page: 99 })).toMatchObject({ page: first.pageCount, total: 50 });
  });
  it("sorts by date on request", async () => {
    const dates = (await search({ q: "python", engine, sort: "newest" })).items.map((i) => i.postedAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });
  it("treats hostile input as plain words", async () => {
    for (const q of ["'; DROP TABLE \"Job\"; --", "a & | ! ( :*", "%_%", "\\", "<script>"]) await expect(search({ q, engine })).resolves.toBeDefined();
    await expect(search({ location: "%' OR 1=1 --", engine })).resolves.toMatchObject({ total: 0 });
    expect(await db.job.count()).toBe(50);
  });
});

describe("filters", () => {
  // Every posting contains "intern", so both engines match all of them and only the filters differ.
  const combinations: Partial<Filters>[] = [
    { location: "India" }, { location: "bangalore" }, { location: "delhi ncr" }, { location: "Maharashtra" }, { workplace: ["remote"] }, { workplace: ["hybrid", "onsite"] },
    { skills: ["Python"] }, { skills: ["C++", "Figma"] }, { posted: "7" }, { posted: "30" },
    { location: "India", workplace: ["remote"], posted: "90" }, { skills: ["SQL"], workplace: ["onsite"], posted: "30" },
  ];
  it.each(combinations)("both engines agree on %j", async (filters) => {
    const all = async (engine: Filters["engine"]) => {
      const first = await search({ q: "intern", engine, ...filters });
      const ids = first.items.map((i) => i.id);
      for (let page = 2; page <= first.pageCount; page++) ids.push(...(await search({ q: "intern", engine, ...filters, page })).items.map((i) => i.id));
      return ids.sort();
    };
    const [bm25, postgres] = [await all("bm25"), await all("postgres")];
    expect(bm25).toEqual(postgres);
    expect(bm25.length).toBeGreaterThan(0);
  });
  it("finds the cities of a region", async () => {
    const places = async (location: string) => [...new Set((await search({ location })).items.flatMap((i) => i.locations))].sort();
    expect(await places("Delhi NCR")).toEqual(["Delhi, India", "Gurugram, India", "Noida, India"]);
    expect(await places("Karnataka")).toEqual(["Bengaluru, India"]);
  });
  it("browses newest first without a query", async () => {
    const result = await search({});
    expect(result).toMatchObject({ match: "browse", total: 50, pageCount: 3 });
    expect(result.items).toHaveLength(PAGE_SIZE);
  });
});

describe("bm25 extras", () => {
  it("corrects typos and highlights the corrected word", async () => {
    const result = await search({ q: "enbedded firmware" });
    expect(result.corrections).toEqual([{ from: "enbedded", to: "embedded" }]);
    expect(result.items[0]!.title).toContain("Embedded");
  });
  it("picks up new data after the version changes", async () => {
    const fresh = new SearchService(db);
    const before = (await fresh.current()).version;
    await seedSamples(db);
    expect((await new SearchService(db).current()).version).toBe(before + 1);
  });
});
