import { withoutCountry } from "./etl/locations";

const DAY = 86_400_000;
const month = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "today", "3 days ago", "2 weeks ago", then a month such as "Aug 2025". */
export function postedLabel(date: Date | string, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - new Date(date).getTime()) / DAY));
  if (days === 0) return "today";
  if (days < 14) return relative.format(-days, "day");
  if (days < 60) return relative.format(-Math.floor(days / 7), "week");
  return month.format(new Date(date));
}

/** Some boards reuse a posting for years. "Listed since" is truer than "posted" for those. */
export const postedVerb = (date: Date | string, now = Date.now()) =>
  now - new Date(date).getTime() > 180 * DAY ? "Listed since" : "Posted";

export const isNew = (date: Date | string, now = Date.now()) => now - new Date(date).getTime() < 3 * DAY;

/** For "last checked" times, where minutes and hours matter. */
export function agoLabel(date: Date, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 48 * 60) return relative.format(-Math.round(minutes / 60), "hour");
  return relative.format(-Math.round(minutes / 1440), "day");
}

export const PROVIDER_LABELS: Record<string, string> = {
  GREENHOUSE: "Greenhouse", LEVER: "Lever", ASHBY: "Ashby", WORKABLE: "Workable", HIMALAYAS: "Himalayas", ADZUNA: "Adzuna",
};
/** Sites that list many companies and ask for a visible link wherever their jobs are shown. */
export const CREDITS: Record<string, { label: string; href: string }> = {
  HIMALAYAS: { label: "Source: Himalayas", href: "https://himalayas.app" },
  ADZUNA: { label: "Jobs by Adzuna", href: "https://www.adzuna.in" },
};

export const WORKPLACE_LABELS: Record<string, string> = { REMOTE: "Remote", HYBRID: "Hybrid", ONSITE: "On-site" };

/** "Bengaluru · Pune · 3 more" */
export function placesLabel(locations: string[], max = 2): string {
  if (locations.length === 0) return "Location not given";
  const shown = locations.slice(0, max).map(withoutCountry).join(" · ");
  return locations.length > max ? `${shown} · ${locations.length - max} more` : shown;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/** A readable part of the posting. The full text stays on the company's site, which every page links to. */
export function excerpt(text: string, max = 1500): { text: string; shortened: boolean } {
  if (text.length <= max) return { text, shortened: false };
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". ") + 1);
  return { text: cut.slice(0, end > max / 2 ? end : cut.lastIndexOf(" ")).trimEnd(), shortened: true };
}
