"use client";

import { MapPin, Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useRouter } from "next/navigation";
import { createContext, use, useId, useMemo, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTrigger } from "@/components/ui/sheet";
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
  // The frame around the icon and the field shows the focus.
  const input = "border-0 bg-transparent px-0 outline-none";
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
        <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <label htmlFor={`${id}-q`} className="sr-only">Role, skill or company</label>
        <Input id={`${id}-q`} name="q" type="search" defaultValue={filters.q} maxLength={120} placeholder="Role, skill or company" autoComplete="off" className={input} />
      </div>
      <div aria-hidden className="mx-4 h-px bg-line md:mx-0 md:h-8 md:w-px" />
      <div className={box}>
        <MapPin aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <label htmlFor={`${id}-l`} className="sr-only">City or state</label>
        <Input id={`${id}-l`} name="location" type="search" list={`${id}-places`} defaultValue={filters.location} maxLength={80} placeholder="City or state" autoComplete="off" className={input} />
        <datalist id={`${id}-places`}>{locations.map((l) => <option key={l} value={l} />)}</datalist>
      </div>
      <Button type="submit" aria-disabled={pending} className="min-h-13 rounded-lg px-7">Search</Button>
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
  const heading = "mb-2 font-display text-base font-semibold";

  return (
    <div className="space-y-7">
      <fieldset>
        <legend className={heading}>Workplace</legend>
        {WORKPLACE_OPTIONS.map(({ value, label }) => (
          <label key={value} className={row}>
            <Checkbox checked={filters.workplace.includes(value)} onCheckedChange={() => update({ workplace: toggle(filters.workplace, value) })} />
            <span className="flex-1">{label}</span>
            <span className="text-sm text-muted-foreground tabular-nums">{facets.workplaces[value] ?? 0}</span>
          </label>
        ))}
        {(facets.workplaces.unknown ?? 0) > 0 && <p className="mt-1 text-sm text-muted-foreground">{facets.workplaces.unknown} postings do not say.</p>}
      </fieldset>

      <div>
        <label htmlFor={`${id}-posted`} className={`block ${heading}`}>Date posted</label>
        <NativeSelect id={`${id}-posted`} value={filters.posted} onChange={(e) => update({ posted: e.target.value as Filters["posted"] })} className="w-full">
          <NativeSelectOption value="">Any time</NativeSelectOption>
          {POSTED_OPTIONS.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
        </NativeSelect>
      </div>

      <fieldset>
        <legend className={heading}>Skills</legend>
        <label htmlFor={`${id}-skill`} className="sr-only">Find a skill</label>
        <Input id={`${id}-skill`} type="search" value={skillQuery} onChange={(e) => setSkillQuery(e.target.value)} placeholder="Find a skill" className="mb-2" />
        <div className={showAll || skillQuery ? "max-h-80 overflow-y-auto px-2 -mx-2" : ""}>
          {skills.map(({ name, count }) => (
            <label key={name} className={row}>
              <Checkbox checked={filters.skills.includes(name)} onCheckedChange={() => update({ skills: toggle(filters.skills, name) })} />
              <span className="flex-1">{name}</span>
              <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
            </label>
          ))}
          {skills.length === 0 && <p className="py-2 text-sm text-muted-foreground">No open internship mentions that skill.</p>}
        </div>
        {!skillQuery && facets.skills.length > 8 && (
          <Button variant="link" size="inline" onClick={() => setShowAll(!showAll)} className="mt-1">{showAll ? "Show fewer" : `Show all ${facets.skills.length}`}</Button>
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
  const { filters, update, pending } = useFinder();
  const active = filters.workplace.length + filters.skills.length + (filters.posted ? 1 : 0);
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="lg:hidden">
          <SlidersHorizontal aria-hidden />Filters{active > 0 && <Badge>{active}</Badge>}
        </Button>
      </SheetTrigger>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader title="Filters" closeLabel="Close filters" />
        <div className="overflow-y-auto px-5 py-5"><FilterFields facets={facets} /></div>
        <SheetFooter>
          <Button variant="outline" onClick={() => update({ workplace: [], skills: [], posted: "" })}>Clear</Button>
          <SheetClose asChild>
            <Button className="flex-1">{pending ? "Updating…" : `Show ${total.toLocaleString("en")} ${total === 1 ? "internship" : "internships"}`}</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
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
          <Button variant="outline" size="sm" onClick={() => update(remove)} aria-label={`Remove filter: ${label}`} className="min-h-9 gap-1.5 rounded-full py-1 pr-2.5 text-sm font-medium">
            {label}<X aria-hidden className="size-3.5" />
          </Button>
        </m.li>
      ))}
      </AnimatePresence>
      <m.li layout="position"><ClearFilters variant="link" size="inline" className="min-h-9 px-2">Clear filters</ClearFilters></m.li>
    </ul>
  );
}

export function ClearFilters({ everything = false, ...button }: { everything?: boolean } & React.ComponentProps<typeof Button>) {
  const { filters, update } = useFinder();
  const change = everything ? DEFAULT_FILTERS : { ...DEFAULT_FILTERS, q: filters.q, sort: filters.sort, engine: filters.engine };
  return <Button onClick={() => update(change)} {...button} />;
}

export function ResultControls() {
  const { filters, update } = useFinder();
  const id = useId();
  if (!filters.q) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-sort`} className="text-muted-foreground">Sort</label>
        <NativeSelect id={`${id}-sort`} value={filters.sort} onChange={(e) => update({ sort: e.target.value as Filters["sort"] })}>
          <NativeSelectOption value="relevance">Best match</NativeSelectOption>
          <NativeSelectOption value="newest">Newest</NativeSelectOption>
        </NativeSelect>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-engine`} className="text-muted-foreground">Engine</label>
        <NativeSelect id={`${id}-engine`} value={filters.engine} onChange={(e) => update({ engine: e.target.value as Filters["engine"] })}>
          <NativeSelectOption value="bm25">BM25 index</NativeSelectOption>
          <NativeSelectOption value="postgres">PostgreSQL</NativeSelectOption>
        </NativeSelect>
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

