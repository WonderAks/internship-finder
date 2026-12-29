import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { countablePostings } from "@/lib/dashboard";
import { createDb } from "@/lib/db";
import { AlreadyRunningError, runEtl } from "@/lib/etl/pipeline";
import type { Source } from "@/lib/etl/types";
import { createLogger } from "@/lib/logger";
import { SearchService } from "@/lib/search/service";
import { DEFAULT_FILTERS } from "@/lib/filters";
import { seedSamples } from "@/lib/sample-data";

const db = createDb();
const quiet = createLogger({}, () => {});
const GREENHOUSE: Source = { provider: "GREENHOUSE", board: "acme", company: "Acme" };
const LEVER: Source = { provider: "LEVER", board: "globex", company: "Globex" };

/** A stand-in for both job boards. Tests change `boards` and `failures` between runs. */
let boards: Record<string, unknown[]>;
let failures: Record<string, number>;
let requests: string[];
let server: Server;
let base: string;

const gh = (id: number, title: string, over: object = {}) => ({
  id, title, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`, location: { name: "Bangalore, Karnataka, India" },
  content: "&lt;p&gt;Use Python and SQL to help our clinics run on time.&lt;/p&gt;", first_published: "2026-12-01T10:00:00Z", updated_at: "2026-12-02T10:00:00Z",
  departments: [], metadata: [], ...over,
});
const lv = (id: string, text: string, city: string) => ({
  id, text, hostedUrl: `https://jobs.lever.co/globex/${id}`, createdAt: Date.UTC(2026, 11, 3), workplaceType: "remote",
  descriptionPlain: "Design calm screens in Figma with a small and friendly team.", categories: { commitment: "Internship", location: city },
});

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url!, "http://x");
    requests.push(request.url!);
    const board = url.pathname === "/jobs/api/search" ? "himalayas" : url.pathname.split("/")[3]!;
    if ((failures[board] ?? 0) > 0) {
      failures[board]!--;
      return response.writeHead(503).end();
    }
    const jobs = boards[board];
    if (!jobs) return response.writeHead(404).end();
    if (board === "himalayas") {
      const found = url.searchParams.get("page") === "1" ? jobs : [];
      return response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jobs: found }));
    }
    const skip = Number(url.searchParams.get("skip") ?? 0);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(url.pathname.startsWith("/v1/") ? { jobs } : jobs.slice(skip, skip + 100)));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.close();
  await db.$disconnect();
});
beforeEach(async () => {
  await db.$executeRaw`TRUNCATE "Job", "EtlRun", "SearchState" CASCADE`;
  boards = {
    acme: [gh(1, "Software Engineering Intern"), gh(2, "Internal Audit Manager"), gh(3, "Data Intern")],
    globex: [lv("a", "Product Design Intern", "Mumbai, India"), lv("b", "Product Design Intern", "Pune")],
  };
  failures = {};
  requests = [];
});

const run = (sources = [GREENHOUSE, LEVER], extra: Partial<Parameters<typeof runEtl>[0]> = {}) =>
  runEtl({ db, sources, trigger: "test", logger: quiet, http: { baseUrls: { GREENHOUSE: base, LEVER: base, HIMALAYAS: base }, crawlDelayMs: 0, baseDelayMs: 1 }, ...extra });

describe("runEtl", () => {
  it("shows a role once when a job site repeats it, and keeps that site out of the shareable results", async () => {
    const listed = (company: string, title: string) => ({
      guid: `${company}/${title}`, title, companyName: company, applicationLink: "https://himalayas.app/x", pubDate: Date.UTC(2026, 11, 4) / 1000,
      employmentType: "Intern", locationRestrictions: ["India"], description: "Python",
    });
    boards.himalayas = [listed("Globex Pvt Ltd", "Product Design Intern"), listed("Initech", "Growth Intern")];
    const HIMALAYAS: Source = { provider: "HIMALAYAS", board: "in", company: "Himalayas" };
    // Listed first on purpose: the companies' own boards are still read before it.
    expect(await run([HIMALAYAS, GREENHOUSE, LEVER])).toMatchObject({ status: "SUCCESS", duplicates: 2 });
    const service = new SearchService(db);
    for (const engine of ["bm25", "postgres"] as const) {
      const all = await service.search({ ...DEFAULT_FILTERS, q: "intern", engine });
      expect(all.items.map((i) => i.company).sort()).toEqual(["Acme", "Acme", "Globex", "Initech"]);
      const shareable = await service.search({ ...DEFAULT_FILTERS, q: "intern", engine, shareableOnly: true });
      expect(shareable.items.map((i) => i.company)).not.toContain("Initech");
      expect(shareable.total).toBe(all.total - 1);
    }
  });
  it("keeps internships, merges duplicates and records the run", async () => {
    const summary = await run();
    expect(summary).toMatchObject({ status: "SUCCESS", fetched: 5, kept: 4, duplicates: 1, created: 3, updated: 0, closed: 0 });
    const design = await db.job.findFirstOrThrow({ where: { company: "Globex" } });
    expect(design).toMatchObject({ locations: ["Mumbai, India", "Pune, India"], workplace: "REMOTE", skills: ["Figma"] });
    expect(design.alternates).toEqual([{ location: "Pune, India", url: "https://jobs.lever.co/globex/b" }]);
    expect(await db.etlSourceRun.count({ where: { runId: summary.runId } })).toBe(2);
  });

  it("builds dashboard figures from open postings only, and never from Adzuna", async () => {
    await run();
    const companies = async () => (await countablePostings(db, false)).map((job) => job.company).sort();
    expect(await companies()).toEqual(["Acme", "Acme", "Globex"]);
    await db.job.updateMany({ where: { company: "Globex" }, data: { provider: "ADZUNA" } });
    expect(await companies()).toEqual(["Acme", "Acme"]);
    await db.job.updateMany({ where: { company: "Acme" }, data: { closedAt: new Date() } });
    expect(await companies()).toEqual([]);
  });

  it("leaves out internships that are not in India", async () => {
    boards.acme = [
      gh(1, "Software Engineering Intern", { location: { name: "New York, NY; Hyderabad" } }), gh(2, "Data Intern", { location: { name: "Indianapolis, IN" } }),
      gh(3, "Finance Intern", { location: { name: "Remote" } }), gh(4, "Legal Intern", { location: { name: "Remote - India" } }),
    ];
    expect(await run([GREENHOUSE])).toMatchObject({ fetched: 4, kept: 2, created: 2 });
    const jobs = await db.job.findMany({ orderBy: { externalId: "asc" } });
    expect(jobs.map((job) => job.locations)).toEqual([["Hyderabad, India"], ["Remote, India"]]);
  });

  it("changes nothing on a second identical run", async () => {
    await run();
    const before = await db.searchState.findUniqueOrThrow({ where: { id: 1 } });
    expect(await run()).toMatchObject({ created: 0, updated: 0, unchanged: 3, closed: 0 });
    expect((await db.searchState.findUniqueOrThrow({ where: { id: 1 } })).version).toBe(before.version);
  });

  it("updates changed postings in place, closes missing ones and reopens them", async () => {
    await run();
    const original = await db.job.findFirstOrThrow({ where: { externalId: "1" } });
    boards.acme = [gh(1, "Software Engineering Intern (Summer)")];
    expect(await run()).toMatchObject({ updated: 1, closed: 1 });
    expect(await db.job.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({ title: "Software Engineering Intern (Summer)" });
    boards.acme.push(gh(3, "Data Intern"));
    expect(await run()).toMatchObject({ updated: 1, created: 0 });
    expect((await db.job.findFirstOrThrow({ where: { externalId: "3" } })).closedAt).toBeNull();
  });

  it("retries temporary errors and reports how many attempts it needed", async () => {
    failures = { acme: 2 };
    expect(await run([GREENHOUSE])).toMatchObject({ status: "SUCCESS", created: 2 });
    expect(await db.etlSourceRun.findFirstOrThrow()).toMatchObject({ attempts: 3 });
  });

  it("keeps the postings of a failing board and still refreshes the others", async () => {
    await run();
    failures = { acme: 99 };
    boards.globex = [];
    boards.initech = [gh(9, "Finance Intern")];
    const summary = await run([GREENHOUSE, { provider: "GREENHOUSE", board: "initech", company: "Initech" }, LEVER]);
    expect(summary).toMatchObject({ status: "PARTIAL", failedSources: ["GREENHOUSE:acme"], created: 1, closed: 0 });
    // Neither the failing board nor the one that suddenly returned nothing lost its postings.
    expect(await db.job.count({ where: { closedAt: null } })).toBe(4);
  });

  it("does not close anything when a posting could not be read", async () => {
    await run([GREENHOUSE]);
    boards.acme = [gh(1, "Software Engineering Intern"), { id: 3, title: null }];
    expect(await run([GREENHOUSE])).toMatchObject({ status: "PARTIAL", invalid: 1, closed: 0 });
  });

  it("closes postings of removed boards, but not in a partial run", async () => {
    await run();
    expect(await run([GREENHOUSE, LEVER], { only: new Set(["acme"]) })).toMatchObject({ closed: 0 });
    expect(await run([GREENHOUSE])).toMatchObject({ closed: 1 });
    expect(await db.etlSourceRun.findMany({ distinct: ["board"], select: { board: true } })).toEqual([{ board: "acme" }]);
  });

  it("refuses to run twice at the same time", async () => {
    const other = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await other.connect();
    await other.query("SELECT pg_advisory_lock(7203114)");
    await expect(run()).rejects.toBeInstanceOf(AlreadyRunningError);
    await other.end();
    await expect(run()).resolves.toMatchObject({ status: "SUCCESS" });
  });

  it("shows samples only until live postings arrive", async () => {
    await seedSamples(db);
    const before = await new SearchService(db).search(DEFAULT_FILTERS);
    expect(before.isSample).toBe(true);
    expect(before.items.every((i) => i.isSample)).toBe(true);
    await run();
    const after = await new SearchService(db).search(DEFAULT_FILTERS);
    expect(after).toMatchObject({ isSample: false, total: 3 });
    expect(after.items.some((i) => i.isSample)).toBe(false);
    // Samples are kept for later, and the refresh did not close them.
    expect(await db.job.count({ where: { isSample: true, closedAt: null } })).toBe(50);
  });
});
