import { describe, expect, it } from "vitest";
import { axis, summarise, type DashboardJob } from "@/lib/dashboard-shared";

/** Tuesday 29 December 2026, 10:00 in India. */
const NOW = Date.parse("2026-12-29T10:00:00+05:30");
const job = (postedAt: string, over: Partial<DashboardJob> = {}): DashboardJob =>
  ({ company: "Acme", workplace: "REMOTE", skills: [], locations: ["India"], postedAt: new Date(postedAt), ...over });

describe("dashboard summary", () => {
  it("counts postings, companies, workplaces and age", () => {
    const s = summarise([
      job("2026-12-29T08:00:00+05:30"),
      job("2026-12-24T08:00:00+05:30", { company: "Globex", workplace: "ONSITE" }),
      job("2026-12-09T08:00:00+05:30", { workplace: "UNKNOWN" }),
    ], null, NOW);
    expect(s).toMatchObject({ total: 3, companies: 2, fresh: 1, typicalAge: 5, workplaces: { REMOTE: 1, ONSITE: 1, HYBRID: 0, UNKNOWN: 1 } });
  });

  it("uses the same rolling window as the search filter", () => {
    const jobs = [job("2026-12-22T10:00:00+05:30"), job("2026-12-22T09:59:59+05:30")];
    expect(summarise(jobs, 7, NOW).total).toBe(1);
  });

  it("shows columns that add up to the total, counting days in Indian time", () => {
    const { timeline } = summarise([job("2026-12-22T11:00:00+05:30"), job("2026-12-28T23:30:00+05:30"), job("2026-12-29T00:30:00+05:30")], 7, NOW);
    expect(timeline.unit).toBe("day");
    expect(timeline.buckets.map((b) => b.count)).toEqual([1, 0, 0, 0, 0, 0, 1, 1]);
    expect([timeline.buckets[0]!.label, timeline.buckets.at(-1)!.label]).toEqual(["22 Dec", "29 Dec"]);
  });

  it("groups everything by weeks that start on Monday and says what is left out", () => {
    const { timeline } = summarise([job("2026-12-28T00:10:00+05:30"), job("2026-12-27T23:50:00+05:30"), job("2026-01-05T10:00:00+05:30")], null, NOW);
    expect(timeline.buckets).toHaveLength(12);
    expect(timeline.buckets.slice(-2)).toEqual([
      { label: "21 Dec", name: "Week of 21 Dec", count: 1 }, { label: "28 Dec", name: "Week of 28 Dec", count: 1 },
    ]);
    expect(timeline.older).toBe(1);
  });

  it("ranks by count, then name, and counts a city once per posting", () => {
    const s = summarise([
      job("2026-12-28T10:00:00+05:30", { skills: ["SQL", "Python"], locations: ["Bengaluru, India", "Remote, Bengaluru, India"] }),
      job("2026-12-28T10:00:00+05:30", { skills: ["Python", "Excel"], locations: ["India"] }),
      job("2026-12-28T10:00:00+05:30", { workplace: "ONSITE", locations: ["Remote, India"] }),
    ], null, NOW);
    expect(s.top.skills).toEqual([{ name: "Python", count: 2 }, { name: "Excel", count: 1 }, { name: "SQL", count: 1 }]);
    expect(s.top.cities).toEqual([{ name: "Bengaluru", count: 1 }]);
    expect(s).toMatchObject({ withoutCity: 2, remoteWithoutCity: 1 });
  });

  it("handles a period without postings", () => {
    expect(summarise([], 7, NOW)).toMatchObject({ total: 0, typicalAge: 0, top: { skills: [], companies: [], cities: [] } });
  });
});

describe("chart axis", () => {
  it.each([[0, [0, 1]], [1, [0, 1]], [5, [0, 2, 4, 6]], [28, [0, 10, 20, 30]], [70, [0, 50, 100]], [300, [0, 100, 200, 300]]])("ends at a round number above %i", (max, ticks) => {
    expect(axis(max)).toEqual({ top: ticks.at(-1), ticks });
  });
});
