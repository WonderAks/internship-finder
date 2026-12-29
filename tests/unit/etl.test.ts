import { describe, expect, it, vi } from "vitest";
import { classify } from "@/lib/etl/classifier";
import { blockingKey, contentHash, dedupe, jaccard, roleKey, shingles } from "@/lib/etl/dedupe";
import { parseGreenhouseJob } from "@/lib/etl/greenhouse";
import { backoffDelay, fetchJson, HttpError, parseRetryAfter } from "@/lib/etl/http";
import { fetchAdzuna, parseAdzunaJob } from "@/lib/etl/adzuna";
import { fetchAshby, parseAshbyJob } from "@/lib/etl/ashby";
import { fetchHimalayas, parseHimalayasJob } from "@/lib/etl/himalayas";
import { fetchLever, parseLeverJob } from "@/lib/etl/lever";
import { transform } from "@/lib/etl/pipeline";
import { parseWorkableJob } from "@/lib/etl/workable";
import { canonicalPlace, locationNeedle, locationText, normaliseLocations, inIndia } from "@/lib/etl/locations";
import { normalise } from "@/lib/etl/normalise";
import { extractSkills } from "@/lib/etl/skills";
import { parseSources } from "@/lib/etl/sources";
import { createLogger } from "@/lib/logger";
import { CLASSIFIER_CASES } from "../fixtures/classifier-cases";

const quiet = createLogger({}, () => {});

describe("classifier", () => {
  it.each(CLASSIFIER_CASES.map((c) => [c.expected ? "keeps" : "rejects", c.input.title, c] as const))("%s: %s", (_verb, _title, c) => {
    const result = classify(c.input);
    expect(result.isInternship, `score ${result.score}: ${result.reasons.join("; ")}`).toBe(c.expected);
  });
  it("explains its decision", () => {
    expect(classify({ title: "Data Intern", commitment: "Internship" }).reasons).toEqual([
      "title says intern (+6)", "employment type is internship (+5)",
    ]);
  });
});

describe("skills", () => {
  it("finds skills and keeps similar names apart", () => {
    expect(extractSkills("Java and C++, plus React.js on AWS")).toEqual(["Java", "C++", "React", "AWS"]);
    expect(extractSkills("JavaScript only")).toEqual(["JavaScript"]);
    expect(extractSkills("C#, .NET")).toEqual(["C#", ".NET"]);
  });
  it("ignores everyday English", () => {
    expect(extractSkills("Go above and beyond. We react quickly, excel at R&D and work in unity. Swiftly.")).toEqual([]);
    expect(extractSkills("Experience with Go, Rust or R, please")).toEqual(["Go", "Rust", "R"]);
  });
});

describe("locations", () => {
  it.each([
    ["Austin, TX, USA", "Austin, TX"], ["Austin, Texas", "Austin, TX"], ["Mountain View, California", "Mountain View, CA"],
    ["NYC", "New York, NY"], ["New York, New York", "New York, NY"], ["Washington, D.C.", "Washington, DC"],
    ["London, UK", "London, United Kingdom"], ["Singapore, Singapore", "Singapore"], ["Bengaluru ", "Bengaluru, India"],
    ["China - Shanghai", "Shanghai, China"], ["California - Pleasanton", "Pleasanton, CA"], ["Dublin, IE", "Dublin, Ireland"],
    ["Toronto, CA", "Toronto, Canada"], ["San Mateo, CA United States", "San Mateo, CA"], ["In-Office", ""], ["Ghent, Belgium", "Ghent, Belgium"],
  ])("%s -> %s", (raw, expected) => expect(canonicalPlace(raw)).toBe(expected));

  it.each([
    [["San Francisco, New York City, Seattle"], ["San Francisco, CA", "New York, NY", "Seattle, WA"]],
    [["Dublin/London"], ["Dublin, Ireland", "London, United Kingdom"]],
    [["Mountain View, California; San Francisco, California"], ["Mountain View, CA", "San Francisco, CA"]],
    [["Remote - US"], ["Remote, United States"]],
    [["Remote"], ["Remote"]],
    [["London, United Kingdom", "London, UK"], ["London, United Kingdom"]],
  ])("splits %j", (raw, expected) => expect(normaliseLocations(raw).locations).toEqual(expected));

  it.each([
    ["Bangalore, Karnataka, India", "Bengaluru, India"], ["Bangalore, IN", "Bengaluru, India"], ["Indianapolis, IN", "Indianapolis, IN"],
    ["IN-Hyderabad", "Hyderabad, India"], ["India - Pune", "Pune, India"], ["Gurgaon, Haryana", "Gurugram, India"], ["New Delhi", "Delhi, India"],
    ["Mumbai Office, India", "Mumbai, India"], ["Navi Mumbai", "Mumbai, India"], ["Chennai", "Chennai, India"], ["Ujjain, India", "Ujjain, India"],
    ["Maharashtra, India", "India"], ["India", "India"], ["Delhi, NY", "Delhi, NY"], ["Goa, India", "Goa, India"],
    ["Bangalore - DD", "Bengaluru, India"], ["Bengaluru, Onsite", "Bengaluru, India"], ["IN - Bangalore, India", "Bengaluru, India"],
  ])("reads the Indian place %s as %s", (raw, expected) => expect(canonicalPlace(raw)).toBe(expected));

  it("keeps only places in India", () => {
    const kept = (...raw: string[]) => inIndia(normaliseLocations(raw).locations);
    expect(kept("London, UK; Bengaluru", "Remote - India")).toEqual(["Bengaluru, India", "Remote, India"]);
    expect(kept("Remote (India)", "Bengaluru (India)", "Pune (Hybrid)")).toEqual(["Remote, India", "Bengaluru, India", "Pune, India"]);
    expect(kept("Remote", "Indianapolis, IN", "Indiana, USA", "New Delhi, NY, USA")).toEqual([]);
  });

  it("matches whole words only, including nicknames, states and regions", () => {
    const has = (locations: string[], query: string) => locationText(locations).includes(locationNeedle(query));
    expect(has(["Bengaluru, India"], "india")).toBe(true);
    expect(has(["Bengaluru, India"], "Bangalore")).toBe(true);
    expect(has(["Remote, Bengaluru, India"], "karnataka")).toBe(true);
    expect(has(["Bengaluru, India"], "beng")).toBe(false);
    expect(has(["Gurugram, India"], "Delhi NCR")).toBe(true);
    expect(has(["Pune, India"], "NCR")).toBe(false);
    expect(has(["Hyderabad, India"], "Maharashtra")).toBe(false);
  });
});

const greenhouse = (over: object = {}) => ({
  id: 101, title: "Data Intern", absolute_url: "https://boards.greenhouse.io/acme/jobs/101", location: { name: "NYC" },
  content: "&lt;p&gt;Use &lt;b&gt;Python&lt;/b&gt; &amp;amp; SQL&lt;/p&gt;", first_published: "2026-12-01T10:00:00-05:00",
  updated_at: "2026-12-02T10:00:00-05:00", departments: [{ name: "Data" }], metadata: [{ name: "Employment Type", value: "Intern" }], ...over,
});
const lever = (over: object = {}) => ({
  id: "a-1", text: "Data Intern", hostedUrl: "https://jobs.lever.co/acme/a-1", createdAt: 1793935695137, workplaceType: "onsite",
  descriptionPlain: "Use Python", lists: [{ text: "You have", content: "<li>SQL</li>" }],
  categories: { commitment: "Internship", team: "Data", location: "Paris, France", allLocations: ["Paris, France", "London, UK"] }, ...over,
});

describe("source parsers", () => {
  it("maps Greenhouse, decoding its double-encoded HTML", () => {
    expect(parseGreenhouseJob(greenhouse())).toMatchObject({
      externalId: "101", description: "Use Python & SQL", department: "Data", commitment: "Intern", locations: ["NYC"],
      postedAt: new Date("2026-12-01T15:00:00Z"),
    });
  });
  it("falls back to the update date when Greenhouse has no publish date", () => {
    expect(parseGreenhouseJob(greenhouse({ first_published: null })).postedAt).toEqual(new Date("2026-12-02T15:00:00Z"));
  });
  it("maps Lever, including lists, all locations and both workplace spellings", () => {
    const job = parseLeverJob(lever());
    expect(job).toMatchObject({ workplace: "ONSITE", locations: ["Paris, France", "London, UK"], commitment: "Internship" });
    expect(job.description).toContain("• SQL");
    expect(parseLeverJob(lever({ workplaceType: "on-site" })).workplace).toBe("ONSITE");
    expect(parseLeverJob(lever({ workplaceType: "unspecified" })).workplace).toBe("UNKNOWN");
  });
  it("rejects records without the required fields or with unsafe links", () => {
    expect(() => parseGreenhouseJob(greenhouse({ title: " " }))).toThrow();
    expect(() => parseGreenhouseJob(greenhouse({ absolute_url: "javascript:alert(1)" }))).toThrow();
    expect(() => parseLeverJob(lever({ hostedUrl: undefined }))).toThrow();
  });
  it("pages through Lever with a pause between requests", async () => {
    const all = Array.from({ length: 230 }, (_, i) => i);
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const skip = Number(new URL(String(url)).searchParams.get("skip"));
      return Response.json(all.slice(skip, skip + 100));
    });
    const wait = vi.fn(async () => {});
    expect(await fetchLever("acme", { logger: quiet, fetchImpl, sleep: wait })).toHaveLength(230);
    expect(wait.mock.calls).toEqual([[1000], [1000]]);
  });
});

describe("more source parsers", () => {
  const himalayas = (over: object = {}) => ({
    guid: "https://himalayas.app/companies/acme/jobs/data-intern", title: "Data Intern", companyName: "Acme",
    applicationLink: "https://himalayas.app/companies/acme/jobs/data-intern?utm_source=api", pubDate: 1798362577, expiryDate: 1803546577,
    description: "<p>Use <b>Python</b></p>", employmentType: "Intern", parentCategories: ["Data Science"], locationRestrictions: ["India"], ...over,
  });
  it("maps Ashby and adds the country to a bare city", () => {
    const place = (location: string) => ({ location, address: { postalAddress: { addressCountry: "India" } } });
    expect(parseAshbyJob({
      id: "a", title: "Intern", ...place("Bengaluru"), secondaryLocations: [place("Pune, India")], employmentType: "FullTime", workplaceType: "OnSite",
      publishedAt: "2026-12-21T10:58:29.159+00:00", jobUrl: "https://jobs.ashbyhq.com/acme/a", descriptionPlain: "Hello",
    })).toMatchObject({ locations: ["Bengaluru, India", "Pune, India"], commitment: "Full Time", workplace: "ONSITE" });
  });
  it("leaves out Ashby postings that the company did not list", async () => {
    const fetchImpl = async () => Response.json({ jobs: [{ id: "a", isListed: true }, { id: "b", isListed: false }] });
    expect(await fetchAshby("acme", { logger: quiet, fetchImpl })).toEqual([{ id: "a", isListed: true }]);
  });
  it("maps Workable", () => {
    const job = { shortcode: "A1", title: "Intern", url: "https://apply.workable.com/j/A1", published_on: "2026-12-01", description: "<p>Hi</p>", telecommuting: true, city: "Pune", state: "Maharashtra", country: "India" };
    expect(parseWorkableJob(job)).toMatchObject({ locations: ["Pune, Maharashtra, India"], workplace: "REMOTE", description: "Hi" });
    expect(parseWorkableJob({ ...job, locations: [{ city: "Delhi", region: "", country: "India" }] }).locations).toEqual(["Delhi, India"]);
  });
  it("maps Himalayas and keeps its apply link unchanged", () => {
    expect(parseHimalayasJob(himalayas())).toMatchObject({
      company: "Acme", url: "https://himalayas.app/companies/acme/jobs/data-intern?utm_source=api", locations: ["India"], workplace: "REMOTE", description: "Use Python",
    });
    expect(parseHimalayasJob(himalayas({ locationRestrictions: [] })).locations).toEqual([]);
    expect(parseHimalayasJob(himalayas({ locationRestrictions: ["Brazil"] })).locations).toEqual(["Brazil"]);
  });
  it("reads Himalayas until an empty page and merges both searches", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const query = new URL(String(url)).searchParams;
      return Response.json({ jobs: query.get("page") === "3" ? [] : [{ guid: "same" }, { guid: `${query.get("q")}${query.get("page")}` }] });
    });
    expect(await fetchHimalayas("in", { logger: quiet, fetchImpl, sleep: async () => {} })).toHaveLength(5);
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });
  it("drops postings that have expired, name a past year or are not open to India", () => {
    const now = new Date("2026-12-29T00:00:00Z");
    const source = { provider: "HIMALAYAS", board: "in", company: "Himalayas" } as const;
    const keep = (over: object) => transform(source, [himalayas(over)], quiet, now).postings.length;
    expect(keep({})).toBe(1);
    expect(keep({ title: "Summer 2026 / 2027 Intern" })).toBe(1);
    expect(keep({ title: "Free Internship 2021" })).toBe(0);
    expect(keep({ expiryDate: now.getTime() / 1000 - 1 })).toBe(0);
    expect(keep({ locationRestrictions: ["United States"] })).toBe(0);
  });
  it("maps Adzuna, with its places from large to small", () => {
    expect(parseAdzunaJob({
      id: 7, title: "Data <strong>Intern</strong>", redirect_url: "https://www.adzuna.in/land/ad/7", created: "2026-12-20T00:00:00Z",
      company: { display_name: "Acme" }, location: { area: ["India", "Karnataka", "Bangalore"] },
    })).toMatchObject({ externalId: "7", title: "Data Intern", company: "Acme", locations: ["Bangalore, Karnataka, India"] });
  });
  it("never shows the Adzuna key in an error", async () => {
    vi.stubEnv("ADZUNA_APP_ID", "my-id");
    vi.stubEnv("ADZUNA_APP_KEY", "my-secret");
    const fetchImpl = vi.fn(async () => new Response("", { status: 401 }));
    const error = await fetchAdzuna("in", { logger: quiet, fetchImpl }).catch((e: unknown) => e);
    vi.unstubAllEnvs();
    expect(String((fetchImpl.mock.calls as unknown[][])[0]![0])).toContain("app_key=my-secret");
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/my-(id|secret)/);
  });
});

describe("dedupe", () => {
  const text = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
  const posting = (externalId: string, over: { title?: string; description?: string; city?: string; day?: number } = {}) =>
    normalise(
      { ...parseLeverJob(lever({ id: externalId, text: over.title ?? "Data Intern", hostedUrl: `https://x.test/${externalId}` })),
        description: over.description ?? text, locations: [over.city ?? "Mumbai, India"], postedAt: new Date(Date.UTC(2026, 11, over.day ?? 1)) },
      "Acme", { isInternship: true, score: 6, reasons: [] });

  it("merges one role posted for several cities, whatever the order", () => {
    const list = [posting("2", { city: "Pune, India", day: 5 }), posting("1"), posting("3", { city: "Bangalore" })];
    const forwards = dedupe(list, locationText);
    expect(dedupe([...list].reverse(), locationText)).toEqual(forwards);
    expect(forwards.duplicates).toBe(2);
    expect(forwards.unique).toHaveLength(1);
    expect(forwards.unique[0]).toMatchObject({
      externalId: "1", locations: ["Mumbai, India", "Pune, India", "Bengaluru, India"], postedAt: new Date("2026-12-05T00:00:00Z"),
      alternates: [{ location: "Pune, India", url: "https://x.test/2" }, { location: "Bengaluru, India", url: "https://x.test/3" }],
    });
  });
  it("keeps different titles and different descriptions apart", () => {
    const other = Array.from({ length: 80 }, (_, i) => `other${i}`).join(" ");
    expect(dedupe([posting("1"), posting("2", { title: "Design Intern" }), posting("3", { description: other })], locationText).unique).toHaveLength(3);
  });
  it("drops a repeated id", () => expect(dedupe([posting("1"), posting("1")], locationText)).toMatchObject({ duplicates: 1 }));
  it("measures overlap", () => {
    expect(jaccard(shingles("a b c d"), shingles("a b c d"))).toBe(1);
    expect(jaccard(shingles("a b c d"), shingles("a b c e"))).toBeCloseTo(1 / 3);
    expect(jaccard(new Set(), new Set())).toBe(1);
  });
  it("keeps C, C++ and C# apart in the blocking key", () => {
    expect(new Set(["C Intern", "C++ Intern", "C# Intern"].map((title) => blockingKey({ company: "Acme", title }))).size).toBe(3);
  });
  it("recognises a role that two sites write differently", () => {
    const title = "Intern - Talent Acquisition - Remote (Malayalam/ Tamil/ Kannada/ Telugu - fluent)";
    expect(roleKey({ company: "Peakflo Pvt. Ltd.", title })).toBe(roleKey({ company: "peakflo", title: title.slice(0, -1) }));
    expect(roleKey({ company: "Peakflo", title: "HR Intern" })).not.toBe(roleKey({ company: "Peakflo", title: "Sales Intern" }));
  });
  it("hashes visible content only", () => {
    expect(contentHash(posting("1"))).toBe(contentHash({ ...posting("1"), sourceUpdatedAt: new Date() }));
    expect(contentHash(posting("1"))).not.toBe(contentHash(posting("1", { title: "New" })));
  });
});

describe("fetchJson", () => {
  const run = (responses: (Response | Error)[], maxAttempts = 4) => {
    const waits: number[] = [];
    const fetchImpl = vi.fn(async () => {
      const next = responses.shift()!;
      if (next instanceof Error) throw next;
      return next;
    });
    const options = { logger: quiet, fetchImpl, maxAttempts, random: () => 1, baseDelayMs: 100, sleep: async (ms: number) => void waits.push(ms) };
    return { result: fetchJson("https://x.test", options), waits, fetchImpl };
  };
  const status = (code: number, headers = {}) => new Response("", { status: code, headers });

  it("retries server errors and dropped connections with growing waits", async () => {
    const { result, waits } = run([status(500), new TypeError("fetch failed"), Response.json({ ok: 1 })]);
    expect(await result).toEqual({ ok: 1 });
    expect(waits).toEqual([100, 200]);
  });
  it("waits as long as Retry-After asks", async () => {
    const { result, waits } = run([status(429, { "retry-after": "3" }), Response.json([])]);
    await result;
    expect(waits).toEqual([3000]);
  });
  it("starts no request after the deadline", async () => {
    const fetchImpl = vi.fn(async () => Response.json([]));
    await expect(fetchJson("https://x.test", { logger: quiet, fetchImpl, deadline: Date.now() - 1 })).rejects.toThrow("took too long");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("does not retry a 404", async () => {
    const { result, fetchImpl } = run([status(404)]);
    await expect(result).rejects.toMatchObject({ status: 404 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("gives up after the last attempt, or when told to wait too long", async () => {
    await expect(run([status(503), status(503)], 2).result).rejects.toBeInstanceOf(HttpError);
    await expect(run([status(429, { "retry-after": "3600" })]).result).rejects.toMatchObject({ status: 429 });
  });
  it("parses Retry-After dates and caps the backoff", () => {
    expect(parseRetryAfter("Tue, 29 Dec 2026 10:00:10 GMT", Date.parse("2026-12-29T10:00:00Z"))).toBe(10_000);
    expect(parseRetryAfter("soon")).toBeNull();
    expect(backoffDelay(20, 1000, () => 1)).toBe(30_000);
  });
});

describe("sources", () => {
  const one = { provider: "lever", board: "acme", company: "Acme" };
  it("accepts valid sources and skips disabled ones", () => {
    expect(parseSources({ sources: [one, { ...one, board: "b", enabled: false }] })).toEqual([{ ...one, provider: "LEVER" }]);
  });
  it("uses Adzuna only when a key is set", () => {
    const sources = [one, { provider: "adzuna", board: "in", company: "Adzuna" }];
    vi.stubEnv("ADZUNA_APP_ID", "");
    expect(parseSources({ sources })).toHaveLength(1);
    vi.stubEnv("ADZUNA_APP_ID", "id");
    vi.stubEnv("ADZUNA_APP_KEY", "key");
    expect(parseSources({ sources })).toHaveLength(2);
    vi.unstubAllEnvs();
  });
  it("rejects repeats, unknown providers and unsafe board names", () => {
    expect(() => parseSources({ sources: [one, one] })).toThrow("listed twice");
    expect(() => parseSources({ sources: [{ ...one, provider: "x" }] })).toThrow();
    expect(() => parseSources({ sources: [{ ...one, board: "../admin" }] })).toThrow();
  });
});

describe("logger", () => {
  it("writes JSON lines, keeps child fields and unpacks errors", () => {
    const lines: string[] = [];
    createLogger({ app: "t" }, (l) => lines.push(l)).child({ board: "acme" }).error("failed", { error: new Error("boom") });
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: "error", app: "t", board: "acme", error: { message: "boom" } });
  });
});
