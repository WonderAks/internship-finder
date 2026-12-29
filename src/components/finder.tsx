"use client";

import { MapPin, Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useRouter } from "next/navigation";
import { createContext, use, useId, useMemo, useRef, useState, useTransition } from "react";
import { DEFAULT_FILTERS, POSTED_OPTIONS, toQueryString, WORKPLACE_OPTIONS, type Filters } from "@/lib/filters";
import type { FacetCount } from "@/lib/search/service";

type FinderState = {
  filters: Filters;
  pending: boolean;
  /** Applies a change, goes back to page 1 and keeps the address bar in step, so every search can be shared. */
  update: (change: Partial<Filters>) => void;
};
const FinderContext = createContext<FinderState | null>(null);

export function useFinder(): FinderState {
  const state = use(FinderContext);
  if (!state) throw new Error("useFinder must be used inside <FinderProvider>");
  return state;
}

export function FinderProvider({ filters, children }: { filters: Filters; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Quick clicks build on each other instead of on the last page that finished loading.
  const [draft, setDraft] = useState({ base: filters, value: filters });
  const current = draft.base === filters ? draft.value : filters;
  const update = (change: Partial<Filters>) => {
    const next = { ...current, page: 1, ...change };
    setDraft({ base: filters, value: next });
    startTransition(() => router.push(`/${toQueryString(next)}`, { scroll: false }));
  };
  return <FinderContext value={{ filters: current, pending, update }}>{children}</FinderContext>;
}

export function SearchBar({ locations }: { locations: string[] }) {
  const { filters, update, pending } = useFinder();
  const id = useId();
  const box = "flex min-h-14 flex-1 items-center gap-3 px-4 focus-within:shadow-[inset_0_0_0_3px_var(--primary)] rounded-lg";
  const input = "w-full min-w-0 bg-transparent py-2 text-base outline-none placeholder:text-muted";
  return (
    <form
      // A plain GET form underneath: searching also works before the JavaScript has loaded.
      action="/"
      role="search"
      key={`${filters.q}|${filters.location}`}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        update({ q: String(data.get("q")).trim(), location: String(data.get("location")).trim() });
      }}
      className="flex flex-col gap-1 rounded-xl bg-sheet p-1.5 text-ink shadow-[0_18px_40px_-18px_rgb(0_0_0/0.55)] md:flex-row md:items-center"
    >
      <div className={box}>
        <Search aria-hidden className="size-5 shrink-0 text-muted" />
        <label htmlFor={`${id}-q`} className="sr-only">Role, skill or company</label>
        <input id={`${id}-q`} name="q" type="search" defaultValue={filters.q} maxLength={120} placeholder="Role, skill or company" autoComplete="off" className={input} />
      </div>
      <div aria-hidden className="mx-4 h-px bg-line md:mx-0 md:h-8 md:w-px" />
      <div className={box}>
        <MapPin aria-hidden className="size-5 shrink-0 text-muted" />
        <label htmlFor={`${id}-l`} className="sr-only">City or country</label>
        <input id={`${id}-l`} name="location" type="search" list={`${id}-places`} defaultValue={filters.location} maxLength={80} placeholder="City or country" autoComplete="off" className={input} />
        <datalist id={`${id}-places`}>{locations.map((l) => <option key={l} value={l} />)}</datalist>
      </div>
      <button type="submit" aria-disabled={pending} className="min-h-13 rounded-lg bg-primary px-7 font-semibold text-on-primary transition-[background-color,scale] hover:bg-primary-hover active:scale-[0.98]">
        Search
      </button>
    </form>
  );
}

type Facets = { skills: FacetCount[]; workplaces: Record<string, number> };

function FilterFields({ facets }: { facets: Facets }) {
  const { filters, update } = useFinder();
  const id = useId();
  const [skillQuery, setSkillQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const skills = useMemo(() => {
    const wanted = skillQuery.trim().toLowerCase();
    if (wanted) return facets.skills.filter((s) => s.name.toLowerCase().includes(wanted));
    const top = showAll ? facets.skills : facets.skills.slice(0, 8);
    // A chosen skill never disappears from the list, or it could not be switched off again.
    const hidden = filters.skills.filter((name) => !top.some((s) => s.name === name));
    return [...hidden.map((name) => facets.skills.find((s) => s.name === name) ?? { name, count: 0 }), ...top];
  }, [facets.skills, filters.skills, showAll, skillQuery]);
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const row = "flex min-h-11 items-center gap-3 rounded-md px-2 -mx-2 text-[0.9375rem] hover:bg-sunken lg:min-h-9";
  const box = "size-4.5 shrink-0 accent-primary";
  const heading = "mb-2 font-display text-base font-semibold";

  return (
    <div className="space-y-7">
      <fieldset>
        <legend className={heading}>Workplace</legend>
        {WORKPLACE_OPTIONS.map(({ value, label }) => (
          <label key={value} className={row}>
            <input type="checkbox" className={box} checked={filters.workplace.includes(value)} onChange={() => update({ workplace: toggle(filters.workplace, value) })} />
            <span className="flex-1">{label}</span>
            <span className="text-sm text-muted tabular-nums">{facets.workplaces[value] ?? 0}</span>
          </label>
        ))}
        {(facets.workplaces.unknown ?? 0) > 0 && <p className="mt-1 text-sm text-muted">{facets.workplaces.unknown} postings do not say.</p>}
      </fieldset>

      <div>
        <label htmlFor={`${id}-posted`} className={`block ${heading}`}>Date posted</label>
        <select id={`${id}-posted`} value={filters.posted} onChange={(e) => update({ posted: e.target.value as Filters["posted"] })} className="min-h-11 w-full rounded-md border border-line-strong bg-sheet px-3">
          <option value="">Any time</option>
          {POSTED_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <fieldset>
        <legend className={heading}>Skills</legend>
        <label htmlFor={`${id}-skill`} className="sr-only">Find a skill</label>
        <input id={`${id}-skill`} type="search" value={skillQuery} onChange={(e) => setSkillQuery(e.target.value)} placeholder="Find a skill" className="mb-2 min-h-11 w-full rounded-md border border-line-strong bg-sheet px-3 placeholder:text-muted" />
        <div className={showAll || skillQuery ? "max-h-80 overflow-y-auto px-2 -mx-2" : ""}>
          {skills.map(({ name, count }) => (
            <label key={name} className={row}>
              <input type="checkbox" className={box} checked={filters.skills.includes(name)} onChange={() => update({ skills: toggle(filters.skills, name) })} />
              <span className="flex-1">{name}</span>
              <span className="text-sm text-muted tabular-nums">{count}</span>
            </label>
          ))}
          {skills.length === 0 && <p className="py-2 text-sm text-muted">No open internship mentions that skill.</p>}
        </div>
        {!skillQuery && facets.skills.length > 8 && (
          <button type="button" onClick={() => setShowAll(!showAll)} className="mt-1 min-h-11 text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {showAll ? "Show fewer" : `Show all ${facets.skills.length}`}
          </button>
        )}
      </fieldset>
    </div>
  );
}

export function FilterRail({ facets }: { facets: Facets }) {
  return (
    <aside aria-label="Filters">
      <FilterFields facets={facets} />
    </aside>
  );
}

export function FilterSheet({ facets, total }: { facets: Facets; total: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { filters, update, pending } = useFinder();
  const active = filters.workplace.length + filters.skills.length + (filters.posted ? 1 : 0);
  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => dialog.current?.showModal()} className="flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-sheet px-4 font-semibold">
        <SlidersHorizontal aria-hidden className="size-4" />
        Filters{active > 0 && <span className="rounded-full bg-primary px-2 text-sm text-on-primary">{active}</span>}
      </button>
      <dialog
        ref={dialog}
        aria-label="Filters"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none flex-col rounded-t-2xl bg-sheet p-0 backdrop:bg-black/60 open:flex"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-2">
          <h2 className="font-display text-lg font-semibold">Filters</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close filters" className="-mr-2 grid size-11 place-items-center rounded-md hover:bg-sunken">
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5"><FilterFields facets={facets} /></div>
        <div className="flex gap-3 border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => update({ workplace: [], skills: [], posted: "" })} className="min-h-12 rounded-md border border-line-strong px-5 font-semibold">Clear</button>
          <button type="button" onClick={() => dialog.current?.close()} className="min-h-12 flex-1 rounded-md bg-primary font-semibold text-on-primary">
            {pending ? "Updating…" : `Show ${total.toLocaleString("en")} ${total === 1 ? "internship" : "internships"}`}
          </button>
        </div>
      </dialog>
    </div>
  );
}

export function ActiveFilters() {
  const { filters, update } = useFinder();
  const chips: { label: string; remove: Partial<Filters> }[] = [
    ...(filters.location ? [{ label: filters.location, remove: { location: "" } }] : []),
    ...filters.workplace.map((w) => ({
      label: WORKPLACE_OPTIONS.find((o) => o.value === w)!.label, remove: { workplace: filters.workplace.filter((v) => v !== w) },
    })),
    ...(filters.posted ? [{ label: POSTED_OPTIONS.find((o) => o.value === filters.posted)!.label, remove: { posted: "" as const } }] : []),
    ...filters.skills.map((s) => ({ label: s, remove: { skills: filters.skills.filter((v) => v !== s) } })),
  ];
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      <AnimatePresence initial={false} mode="popLayout">
      {chips.map(({ label, remove }) => (
        <m.li key={label} layout="position" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.12 } }}>
          <button type="button" onClick={() => update(remove)} aria-label={`Remove filter: ${label}`} className="flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong bg-sheet py-1 pr-2.5 pl-3.5 text-sm font-medium transition-colors hover:bg-sunken">
            {label}<X aria-hidden className="size-3.5" />
          </button>
        </m.li>
      ))}
      </AnimatePresence>
      <m.li layout="position"><ClearFilters className="min-h-9 px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline">Clear filters</ClearFilters></m.li>
    </ul>
  );
}

export function ClearFilters({ children, className, everything = false }: { children: React.ReactNode; className?: string; everything?: boolean }) {
  const { filters, update } = useFinder();
  const change = everything ? DEFAULT_FILTERS : { ...DEFAULT_FILTERS, q: filters.q, sort: filters.sort, engine: filters.engine };
  return <button type="button" onClick={() => update(change)} className={className}>{children}</button>;
}

export function ResultControls() {
  const { filters, update } = useFinder();
  const id = useId();
  if (!filters.q) return null;
  const select = "min-h-11 rounded-md border border-line-strong bg-sheet px-2.5 text-sm lg:min-h-10";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-sort`} className="text-muted">Sort</label>
        <select id={`${id}-sort`} className={select} value={filters.sort} onChange={(e) => update({ sort: e.target.value as Filters["sort"] })}>
          <option value="relevance">Best match</option>
          <option value="newest">Newest</option>
        </select>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-engine`} className="text-muted">Engine</label>
        <select id={`${id}-engine`} className={select} value={filters.engine} onChange={(e) => update({ engine: e.target.value as Filters["engine"] })}>
          <option value="bm25">BM25 index</option>
          <option value="postgres">PostgreSQL</option>
        </select>
      </div>
    </div>
  );
}

/** Dims the old results while new ones load, so the page does not jump. */
export function ResultsFrame({ children }: { children: React.ReactNode }) {
  const { pending } = useFinder();
  return (
    <section aria-label="Results" aria-busy={pending} className="relative">
      {pending && <div aria-hidden className="busy-bar absolute inset-x-0 -top-3 h-1 rounded-full bg-sunken" />}
      <div className={`transition-opacity duration-150 ${pending ? "opacity-50" : ""}`}>{children}</div>
    </section>
  );
}

