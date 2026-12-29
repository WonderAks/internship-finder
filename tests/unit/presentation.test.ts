import { describe, expect, it } from "vitest";
import { pageNumbers } from "@/components/pagination";
import { extractSkills } from "@/lib/etl/skills";
import { DEFAULT_FILTERS, parseFilters, parseFiltersLeniently, toQueryString } from "@/lib/filters";
import { agoLabel, excerpt, placesLabel, postedLabel, postedVerb } from "@/lib/format";
import { highlight, queryTerms, snippet } from "@/lib/text/highlight";

describe("filters", () => {
  it("survives a round trip through the address bar", () => {
    const filters = { ...DEFAULT_FILTERS, q: "c++ & c#", location: "São Paulo", workplace: ["remote", "hybrid"], skills: ["HTML/CSS", "C++"], posted: "7" as const, page: 3 };
    const params = Object.fromEntries(new URLSearchParams(toQueryString(filters)));
    expect(parseFilters(params).data).toEqual(filters);
    expect(toQueryString(DEFAULT_FILTERS)).toBe("");
  });
  it("explains invalid values, or drops only those when lenient", () => {
    expect(parseFilters({ page: "x", posted: "8" }).error!.issues.map((i) => i.message)).toEqual(["Unknown date range", "Page must be a number"]);
    expect(parseFiltersLeniently({ page: "0", q: "  data   science " })).toEqual({ filters: { ...DEFAULT_FILTERS, q: "data science" }, ignored: ["page"] });
    expect(parseFilters({ q: "x".repeat(121) }).success).toBe(false);
  });
  it("accepts repeated parameters and ignores unknown ones", () => {
    expect(parseFilters({ skills: ["SQL", "Python"], q: ["a", "b"], other: "1" }).data).toMatchObject({ skills: ["SQL", "Python"], q: "a" });
  });
});

describe("highlight", () => {
  const marked = (text: string, q: string) => highlight(text, queryTerms(q)).filter((s) => s.hit).map((s) => s.text);
  it("marks other forms of a word and joins neighbours", () => {
    expect(marked("Engineering team, an engineer", "engineers")).toEqual(["Engineering", "engineer"]);
    expect(marked("Machine Learning and learning", "machine learning")).toEqual(["Machine Learning", "learning"]);
  });
  it("never changes the text", () => {
    const text = "Straße İstanbul C++ • front-end & <b>";
    expect(highlight(text, queryTerms("c++ frontend b")).map((s) => s.text).join("")).toBe(text);
  });
  it("picks the part of the text with the most different matches", () => {
    const text = `${"filler ".repeat(60)}python here. ${"other ".repeat(60)}python and sql together. ${"tail ".repeat(60)}`;
    expect(snippet(text, queryTerms("python sql"))).toContain("python and sql together");
  });
  it("starts at the role when there is no query", () => {
    const text = `We are a company. ${"History. ".repeat(30)}\n\nAbout the role\n\nBuild useful things. ${"More. ".repeat(60)}`;
    expect(snippet(text, new Set())).toMatch(/^Build useful things/);
  });
});

describe("format", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  it.each([["2026-12-29T01:00:00Z", "today"], ["2026-12-28T01:00:00Z", "yesterday"], ["2026-12-20T12:00:00Z", "9 days ago"],
    ["2026-12-01T12:00:00Z", "4 weeks ago"], ["2025-08-29T12:00:00Z", "Aug 2025"], ["2027-01-05T12:00:00Z", "today"]])("%s -> %s", (date, label) =>
    expect(postedLabel(date, now)).toBe(label));
  it("describes old postings, places and refresh times", () => {
    expect(postedVerb("2019-10-01", now)).toBe("Listed since");
    expect(placesLabel(["A", "B", "C", "D"])).toBe("A · B · 2 more");
    expect(placesLabel([])).toBe("Location not given");
    expect(agoLabel(new Date(now - 5 * 60_000), now)).toBe("5 minutes ago");
  });
  it("shortens at the end of a sentence", () => {
    const short = excerpt(`${"One sentence. ".repeat(20)}`, 100);
    expect(short.shortened).toBe(true);
    expect(short.text.endsWith(".")).toBe(true);
    expect(short.text.length).toBeLessThanOrEqual(100);
  });
});

it("shows neighbours, ends and gaps in the pager", () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  expect(pageNumbers(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
  expect(pageNumbers(4, 6)).toEqual([1, 2, 3, 4, 5, 6]);
});

it("tells Apache Spark from the verb", () => {
  expect(extractSkills("Spark creativity every day")).toEqual([]);
  expect(extractSkills("Python, Spark and Kafka")).toEqual(["Python", "Spark", "Kafka"]);
});
