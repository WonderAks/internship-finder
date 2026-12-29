import { withoutCountry } from "./etl/locations";

const DAY = 86_400_000;
/** Days are counted in Indian time (UTC+5:30), where the visitors are. */
const IST = 5.5 * 3_600_000;
const WEEKS_SHOWN = 12;
const TOP = 7;

export const PERIODS = [
  { id: "all", label: "All open", days: null },
  { id: "month", label: "Past month", days: 30 },
  { id: "week", label: "Past week", days: 7 },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

export type DashboardJob = { company: string; workplace: string; skills: string[]; locations: string[]; postedAt: Date };
export type Ranked = { name: string; count: number };
export type Bucket = { label: string; name: string; count: number };
export type Summary = {
  total: number;
  companies: number;
  /** Half of the postings are at most this many days old. */
  typicalAge: number;
  fresh: number;
  workplaces: Record<"REMOTE" | "ONSITE" | "HYBRID" | "UNKNOWN", number>;
  /** Postings per day, or per week when everything is shown. */
  timeline: { unit: "day" | "week"; buckets: Bucket[]; older: number };
  top: { skills: Ranked[]; companies: Ranked[]; cities: Ranked[] };
  /** Postings that name no city, and how many of those are remote. */
  withoutCity: number;
  remoteWithoutCity: number;
};

const dayNumber = (time: number) => Math.floor((time + IST) / DAY);
/** Day 0, 1 January 1970, was a Thursday, so Monday-based weeks are shifted by three days. */
const weekNumber = (day: number) => Math.floor((day + 3) / 7);
const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (day: number) => dayFormat.format(new Date(day * DAY));

function topOf(values: string[]): Ranked[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, TOP);
}

function timeline(jobs: DashboardJob[], days: number | null, now: number): Summary["timeline"] {
  const unit = days === null ? "week" : "day";
  const slotOf = (time: number) => (unit === "day" ? dayNumber(time) : weekNumber(dayNumber(time)));
  const last = slotOf(now);
  // A window of 7 x 24 hours touches 8 calendar days. Showing all 8 makes the columns add up to the total.
  const first = days === null ? last - WEEKS_SHOWN + 1 : slotOf(now - days * DAY);
  const counts = Array.from({ length: last - first + 1 }, () => 0);
  let older = 0;
  for (const job of jobs) {
    const slot = Math.min(slotOf(job.postedAt.getTime()), last) - first;
    if (slot < 0) older++;
    else counts[slot]!++;
  }
  const buckets = counts.map((count, i) => {
    const label = dayLabel(unit === "day" ? first + i : (first + i) * 7 - 3);
    return { label, name: unit === "day" ? label : `Week of ${label}`, count };
  });
  return { unit, buckets, older };
}

export function summarise(all: DashboardJob[], days: number | null, now = Date.now()): Summary {
  // The same rolling window as the date filter of the search, so that a link from here shows the same number.
  const jobs = days === null ? all : all.filter((job) => job.postedAt.getTime() >= now - days * DAY);
  const ages = jobs.map((job) => Math.max(0, Math.floor((now - job.postedAt.getTime()) / DAY))).sort((a, b) => a - b);
  const cities = jobs.map((job) => [...new Set(job.locations.map((l) => withoutCountry(l).replace(/^Remote, /, "")))].filter((l) => l !== "India" && l !== "Remote"));
  const workplaces: Summary["workplaces"] = { REMOTE: 0, ONSITE: 0, HYBRID: 0, UNKNOWN: 0 };
  for (const job of jobs) workplaces[job.workplace as keyof typeof workplaces]++;
  return {
    total: jobs.length,
    companies: new Set(jobs.map((job) => job.company)).size,
    typicalAge: ages[Math.floor((ages.length - 1) / 2)] ?? 0,
    fresh: ages.filter((age) => age < 3).length,
    workplaces,
    timeline: timeline(jobs, days, now),
    top: { skills: topOf(jobs.flatMap((job) => job.skills)), companies: topOf(jobs.map((job) => job.company)), cities: topOf(cities.flat()) },
    withoutCity: cities.filter((list) => list.length === 0).length,
    remoteWithoutCity: jobs.filter((job, i) => job.workplace === "REMOTE" && cities[i]!.length === 0).length,
  };
}

/** A round number at or above `max`, and the lines to draw up to it. */
export function axis(max: number): { top: number; ticks: number[] } {
  const rough = Math.max(max, 1) / 3;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * size).find((s) => s >= rough)!);
  const count = Math.ceil(Math.max(max, 1) / step);
  return { top: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}
