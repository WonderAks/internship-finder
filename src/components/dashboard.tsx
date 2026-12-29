"use client";

import { ArrowRight } from "lucide-react";
import { animate, AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { axis, PERIODS, type PeriodId, type Ranked, type Summary } from "@/lib/dashboard-shared";
import { toQueryString, type Filters } from "@/lib/filters";
import { plural } from "@/lib/format";

type Props = { periods: Record<PeriodId, Summary>; intro: string; newest: React.ReactNode };

/** One switch above everything it changes. Every number and chart below shows the same postings. */
export function Dashboard({ periods, intro, newest }: Props) {
  const [period, setPeriod] = useState<PeriodId>("all");
  const data = periods[period];
  const posted = { all: "", month: "30", week: "7" }[period] as Filters["posted"];
  const link = (filters: Partial<Filters>) => `/${toQueryString({ ...filters, posted })}`;
  return (
    <>
      <div className="on-band bg-band text-band-ink">
        <div className="mx-auto max-w-6xl px-4 pt-8 pb-24 sm:px-6 sm:pt-12">
          <h1 className="font-display text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl">
            <span className="rise"><span>The market</span></span> <span className="stroke">at a glance</span>
          </h1>
          <p className="mt-4 mb-7 max-w-xl text-band-muted">{intro}</p>
          <Switch label="Period" options={PERIODS} value={period} onChange={setPeriod} onBand />
        </div>
      </div>
      <div className="mx-auto -mt-16 grid max-w-6xl items-start gap-5 px-4 sm:px-6 lg:grid-cols-3">
        <p role="status" className="sr-only">{plural(data.total, "internship")} at {plural(data.companies, "company", "companies")}</p>
        <Figures data={data} />
        {/* Two separate columns, so a short card never stretches to the height of its neighbour. */}
        <div className="grid min-w-0 gap-5 lg:col-span-2">
        <Card title={data.timeline.unit === "week" ? "Posted per week" : "Posted per day"} order={1}
          note={`Counts postings that are still open, so older dates look quieter than they were.${data.timeline.older ? ` ${plural(data.timeline.older, "older posting")} not shown.` : ""}`}>
          <Timeline key={period} timeline={data.timeline} />
        </Card>
        <TopLists data={data} link={link} />
        </div>
        <div className="grid min-w-0 gap-5">
        <Card title="Where the work happens" order={2}><Workplaces data={data} link={link} /></Card>
        <Card title="Just posted" order={4}>
          {newest}
          <Link href="/" className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline">All internships<ArrowRight aria-hidden className="size-4" /></Link>
        </Card>
        </div>
      </div>
    </>
  );
}

function Card({ title, note, order, className = "", action, children }: {
  title: string; note?: string; order: number; className?: string; action?: React.ReactNode; children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`enter flex min-w-0 flex-col rounded-xl border border-line bg-sheet p-5 sm:p-6 ${className}`} style={{ animationDelay: `${order * 70}ms` }}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="font-display text-xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
      {note && <p className="mt-4 text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

/** Buttons with a marker that slides to the chosen one. */
function Switch<T extends string>({ label, options, value, onChange, onBand = false }: {
  label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; onBand?: boolean;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className={`inline-flex rounded-lg p-1 ${onBand ? "bg-band-ink/10" : "bg-sunken"}`}>
      {options.map((option) => {
        const chosen = option.id === value;
        const color = onBand ? (chosen ? "text-on-marker" : "text-band-muted hover:text-band-ink") : chosen ? "text-ink" : "text-muted-foreground hover:text-ink";
        return (
          <button key={option.id} type="button" aria-pressed={chosen} onClick={() => onChange(option.id)} className={`relative min-h-11 rounded-md px-2.5 text-sm font-semibold whitespace-nowrap min-[360px]:px-3.5 transition-colors sm:min-h-9 ${color}`}>
            {chosen && <m.span aria-hidden layoutId={id} className={`absolute inset-0 rounded-md ${onBand ? "bg-marker" : "bg-sheet shadow-sm dark:bg-line"}`} />}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Counts from the old number to the new one. Screen readers only get the result. */
function Count({ value }: { value: number }) {
  const shown = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  const still = useReducedMotion();
  // Before the browser paints, so that the new number does not flash up first.
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (from === value || still) return;
    const write = (n: number) => { if (shown.current) shown.current.textContent = Math.round(n).toLocaleString("en"); };
    write(from);
    const run = animate(from, value, { duration: 0.6, ease: [0.22, 1, 0.36, 1], onUpdate: write });
    return () => { run.stop(); write(value); };
  }, [value, still]);
  return <><span ref={shown} aria-hidden>{value.toLocaleString("en")}</span><span className="sr-only">{value.toLocaleString("en")}</span></>;
}

function Figures({ data }: { data: Summary }) {
  const { total, companies, typicalAge, fresh, workplaces, top } = data;
  const leader = top.companies[0];
  const figures = [
    { name: "Open internships", value: <Count value={total} />, detail: fresh ? `${fresh} posted in the past 3 days` : "None in the past 3 days" },
    { name: "Companies hiring", value: <Count value={companies} />, detail: leader ? `Most: ${leader.name} (${leader.count})` : "None in this period" },
    { name: "Remote", value: <><Count value={total ? Math.round((workplaces.REMOTE / total) * 100) : 0} />%</>, detail: `${workplaces.REMOTE} of ${total}` },
    { name: "Typical age", value: <><Count value={typicalAge} /> <span className="text-xl leading-none">{typicalAge === 1 ? "day" : "days"}</span></>, detail: "Half are this new or newer" },
  ];
  return (
    <dl className="enter grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:col-span-3 lg:grid-cols-4">
      {figures.map((f, i) => (
        <div key={f.name} className="flex min-w-0 flex-col bg-sheet p-5 sm:p-6">
          <dt className="text-sm font-medium text-muted-foreground">{f.name}</dt>
          <dd className={`mt-2 leading-none font-semibold tracking-tight ${i === 0 ? "text-5xl" : "text-4xl"} flex min-h-12 items-end`}><span>{f.value}</span></dd>
          <dd className="mt-3 text-sm break-words text-muted-foreground">{f.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

function Timeline({ timeline: { unit, buckets } }: { timeline: Summary["timeline"] }) {
  const [active, setActive] = useState<number | null>(null);
  const highest = Math.max(...buckets.map((b) => b.count));
  const peak = buckets.findIndex((b) => b.count === highest);
  const { top, ticks } = axis(highest);
  const step = buckets.length > 20 ? 7 : buckets.length > 8 ? 3 : 2;
  const last = buckets.length - 1;
  const center = (i: number) => ((i + 0.5) / buckets.length) * 100;
  const current = active === null ? null : buckets[active]!;

  const onKeyDown = (event: React.KeyboardEvent) => {
    const from = active ?? last;
    const next = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: last }[event.key];
    if (event.key === "Escape") setActive(null);
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next)));
  };
  // The nearest column answers, so nobody has to hit a thin bar exactly.
  const onPointer = (event: React.PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.min(last, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * buckets.length))));
  };

  return (
    <>
      <div className="flex gap-3 pt-10">
        <div aria-hidden className="relative h-52 w-6 text-right text-xs text-muted-foreground tabular-nums">
          {ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>{t}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="group" tabIndex={0} aria-label={`Column chart, ${unit === "week" ? "one column per week" : "one column per day"}. Use the arrow keys to read it.`}
            onKeyDown={onKeyDown} onFocus={() => setActive((a) => a ?? last)} onBlur={() => setActive(null)}
            onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)}
            className="relative h-52 touch-pan-y"
          >
            {ticks.map((t) => <div key={t} aria-hidden className={`absolute inset-x-0 h-px ${t === 0 ? "bg-line-strong" : "bg-line"}`} style={{ bottom: `${(t / top) * 100}%` }} />)}
            <div aria-hidden className="absolute inset-0 flex">
              {buckets.map((b, i) => (
                <div key={i} className={`flex h-full flex-1 justify-center px-px transition-opacity duration-150 ${active !== null && active !== i ? "opacity-45" : ""}`}>
                  <div className="flex h-full w-full max-w-6 items-end overflow-hidden">
                    <div className="grow-up w-full rounded-t bg-series-1" style={{ height: `${(b.count / top) * 100}%`, animationDelay: `${120 + (i / buckets.length) * 320}ms` }} />
                  </div>
                </div>
              ))}
            </div>
            {active === null && highest > 0 && (
              <span aria-hidden className="late absolute -translate-x-1/2 pb-1 text-sm font-semibold" style={{ left: `${center(peak)}%`, bottom: `${(highest / top) * 100}%` }}>{highest}</span>
            )}
            {current && (
              <div aria-hidden className="pointer-events-none absolute z-10 mb-2 rounded-md bg-ink px-3 py-1.5 text-sm whitespace-nowrap text-paper shadow-lg motion-safe:transition-[left,bottom,transform] motion-safe:duration-150"
                style={{ left: `${center(active!)}%`, transform: `translateX(-${center(active!)}%)`, bottom: `${(current.count / top) * 100}%` }}>
                <strong className="block">{plural(current.count, "internship")}</strong>{current.name}
              </div>
            )}
            <span aria-live="polite" className="sr-only">{current && `${current.name}: ${plural(current.count, "internship")}`}</span>
          </div>
          <div aria-hidden className="relative mt-2 h-4 text-xs text-muted-foreground">
            {buckets.map((b, i) => (last - i) % step === 0 && (
              <span key={i} className="absolute whitespace-nowrap" style={{ left: `${center(i)}%`, transform: `translateX(-${i === last ? Math.max(50, center(i)) : 50}%)` }}>{b.label}</span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-4 text-sm">
        <summary className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline sm:min-h-8">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs text-left">
          <thead className="text-muted-foreground"><tr><th scope="col" className="py-1 font-medium">{unit === "week" ? "Week starting" : "Day"}</th><th scope="col" className="py-1 text-right font-medium">Internships</th></tr></thead>
          <tbody>{buckets.map((b, i) => <tr key={i} className="border-t border-line"><th scope="row" className="py-1 font-normal">{b.label}</th><td className="py-1 text-right tabular-nums">{b.count}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}

const WORKPLACES = [
  { id: "REMOTE", label: "Remote", filter: "remote", color: "bg-series-1" },
  { id: "ONSITE", label: "On-site", filter: "onsite", color: "bg-series-2" },
  { id: "HYBRID", label: "Hybrid", filter: "hybrid", color: "bg-series-3" },
  { id: "UNKNOWN", label: "Not stated", filter: null, color: "bg-line-strong" },
] as const;

type LinkTo = (filters: Partial<Filters>) => string;

function Workplaces({ data: { workplaces, total }, link }: { data: Summary; link: LinkTo }) {
  return (
    <>
      <div aria-hidden className="grow-right flex h-3">
        {WORKPLACES.map(({ id, color }) => (
          <div key={id} className={`rounded-full motion-safe:transition-[flex-grow,min-width,margin] motion-safe:duration-500 motion-safe:ease-out ${color} ${workplaces[id] ? "mr-0.5 min-w-1.5 last:mr-0" : "min-w-0"}`} style={{ flexGrow: workplaces[id], flexBasis: 0 }} />
        ))}
      </div>
      <ul className="mt-4 divide-y divide-line">
        {WORKPLACES.map(({ id, label, filter, color }) => {
          const name = <><span aria-hidden className={`size-2.5 rounded-full ${color}`} />{label}</>;
          return (
            <li key={id} className="flex min-h-12 items-center justify-between gap-4">
              {filter && workplaces[id] > 0
                ? <Link href={link({ workplace: [filter] })} className="flex min-h-11 items-center gap-2.5 font-medium underline-offset-4 hover:underline">{name}</Link>
                : <span className="flex items-center gap-2.5 font-medium">{name}</span>}
              <span className="tabular-nums"><span className="font-semibold"><Count value={workplaces[id]} /></span><span className="ml-3 inline-block w-11 text-right text-muted-foreground">{share(workplaces[id], total)}</span></span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const share = (part: number, total: number) => {
  const percent = total ? (part / total) * 100 : 0;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
};

const LISTS = [
  { id: "skills", label: "Skills", filters: (name: string) => ({ skills: [name] }) },
  { id: "companies", label: "Companies", filters: (name: string) => ({ q: name }) },
  { id: "cities", label: "Cities", filters: (name: string) => ({ location: name }) },
] as const;

function TopLists({ data, link }: { data: Summary; link: LinkTo }) {
  const [list, setList] = useState<(typeof LISTS)[number]["id"]>("skills");
  const { filters } = LISTS.find((l) => l.id === list)!;
  const rows = data.top[list];
  const note = {
    skills: "One posting can name several skills.",
    companies: "A recruitment agency counts as one company. The links search by name, so they can also find similar names.",
    cities: `${plural(data.withoutCity, "posting")} ${data.withoutCity === 1 ? "names" : "name"} no city, ${data.withoutCity === data.remoteWithoutCity ? "all" : data.remoteWithoutCity} of them remote. The link for Delhi covers all of Delhi NCR.`,
  }[list];
  return (
    <Card title="Most common" order={3} note={note} action={<Switch label="Show" options={LISTS} value={list} onChange={setList} />}>
      {rows.length === 0 ? <p className="py-8 text-muted-foreground">Nothing to count in this period.</p> : <Bars key={list} rows={rows} href={(name) => link(filters(name))} />}
    </Card>
  );
}

/** Rows keep their identity between periods: they slide to their new rank while the bar grows or shrinks. */
function Bars({ rows, href }: { rows: Ranked[]; href: (name: string) => string }) {
  const highest = rows[0]!.count;
  return (
    <ul className="relative">
      <AnimatePresence initial={false} mode="popLayout">
        {rows.map(({ name, count }, i) => (
          <m.li key={name} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} className="w-full">
            <Link href={href(name)} className="group grid min-h-11 grid-cols-[minmax(0,8.5rem)_1fr] items-center gap-3 rounded-md sm:grid-cols-[minmax(0,12rem)_1fr]">
              <span className="truncate text-[0.9375rem] font-medium underline-offset-4 group-hover:underline" title={name}>{name}</span>
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="grow-right h-3.5 min-w-1 rounded-r bg-series-1 motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-out" style={{ width: `${(count / highest) * 88}%`, animationDelay: `${i * 45}ms` }} />
                <span className="text-sm font-semibold tabular-nums"><Count value={count} /><span className="sr-only"> internships</span></span>
              </span>
            </Link>
          </m.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
