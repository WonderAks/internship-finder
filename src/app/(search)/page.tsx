import Link from "next/link";
import { Fragment } from "react";
import { ActiveFilters, ClearFilters, FilterRail, FilterSheet, FinderProvider, ResultControls, ResultsFrame, SearchBar } from "@/components/finder";
import { Highlighted, JobList } from "@/components/job-row";
import { Message, primaryButton, secondaryButton } from "@/components/message";
import { Band, Deck, Glide, Rolling } from "@/components/motion";
import { Pagination } from "@/components/pagination";
import { DEFAULT_FILTERS, hasActiveFilters, parseFiltersLeniently, toQueryString, type Filters } from "@/lib/filters";
import { agoLabel, placesLabel, plural } from "@/lib/format";
import { getRefreshStatus, getSavedIds } from "@/lib/jobs";
import { searchService, type JobSummary, type SearchResult } from "@/lib/search/service";
import { highlight, queryTerms } from "@/lib/text/highlight";
import { currentVisitor } from "@/lib/visitor";

const SUGGESTIONS = ["software engineer", "machine learning", "product", "design", "human resources", "finance"];

const FIELD_LABELS: Record<string, string> = { q: "the search words", posted: "the date posted", skills: "skills", workplace: "workplace" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const { filters } = parseFiltersLeniently(await searchParams);
  const topic = [filters.q, filters.location && `in ${filters.location}`].filter(Boolean).join(" ");
  // Endless filter combinations should not fill up search engines.
  return topic ? { title: `${topic} internships`, robots: { index: false } } : {};
}

export default async function Home({ searchParams }: Props) {
  const { filters, ignored } = parseFiltersLeniently(await searchParams);
  const service = searchService();
  const [snapshot, result, savedIds, status] = await Promise.all([
    service.current(), service.search(filters), currentVisitor().then(getSavedIds), getRefreshStatus(),
  ]);
  const facets = { skills: snapshot.facets.skills, workplaces: snapshot.facets.workplaces };
  const active = hasActiveFilters(filters);
  const saved = new Set(savedIds);
  const terms = queryTerms(result.effectiveQuery);
  // Tells apart "the filters removed everything" and "no posting has this word".
  const withoutFilters = result.total === 0 && filters.q ? (await service.search({ ...DEFAULT_FILTERS, q: filters.q })).total : 0;
  const featured = active ? [] : pickFeatured(result.items);
  const stage = active ? "results" : "welcome";

  return (
    <FinderProvider filters={filters}>
      <div className="on-band relative isolate overflow-x-clip text-band-ink">
        <Band when={stage} />
        <div className={`mx-auto max-w-6xl px-4 sm:px-6 ${active ? "pt-3 pb-8" : "pt-10 pb-12 sm:pt-16 sm:pb-16"}`}>
          {active ? <h1 className="sr-only">Internship search</h1> : (
            <>
              <div className="flex items-center justify-between gap-12">
              <div>
              <h1 className="max-w-3xl font-display text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
                <RisingWords text="Find the internship worth" /> <span className="stroke">underlining</span>
              </h1>
              <p className="mt-5 mb-8 max-w-xl text-lg text-band-muted">
                {snapshot.isSample
                  ? "Try the search with sample postings while the first refresh runs."
                  : `${plural(snapshot.total, "open internship")} in India at ${plural(snapshot.companies, "company", "companies")}, collected from company job boards and Himalayas${status.lastRefresh ? ` ${agoLabel(status.lastRefresh)}` : ""}.`}
              </p>
              </div>
              {featured.length > 0 && <Deck sheets={featured.map((job) => ({ id: job.id, content: <FeaturedSheet job={job} /> }))} />}
              </div>
            </>
          )}
          <Glide when={stage}><SearchBar locations={snapshot.facets.locations.slice(0, 80).map((l) => l.name)} /></Glide>
          {!active && (
            <ul aria-label="Popular searches" className="mt-4 flex flex-wrap gap-x-5 text-[0.9375rem]">
              {SUGGESTIONS.map((q) => (
                <li key={q}><Link href={`/${toQueryString({ q })}`} className="inline-flex min-h-11 items-center text-band-muted underline decoration-band-muted/50 underline-offset-4 transition-colors hover:text-band-ink hover:decoration-marker">{q}</Link></li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div id="results" className="mx-auto flex max-w-6xl scroll-mt-4 gap-10 px-4 pt-8 sm:px-6">
        <Glide when={stage} className="hidden w-60 shrink-0 lg:block"><FilterRail facets={facets} /></Glide>
        <Glide when={stage} className="min-w-0 flex-1">
        <ResultsFrame>
          {result.isSample && result.total > 0 && (
            <p className="mb-5 rounded-lg bg-warn-soft px-4 py-3 text-warn">
              <strong>Sample data.</strong> These companies and roles are made up. Real internships replace them after the first refresh of the job boards.
            </p>
          )}
          {ignored.length > 0 && (
            <p role="status" className="mb-5 rounded-lg bg-warn-soft px-4 py-3 text-warn">
              This link had a value we could not use for {ignored.map((name) => FIELD_LABELS[name] ?? name).join(" and ")}, so it was left out.
            </p>
          )}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <Summary result={result} filters={filters} />
            <div className="flex flex-wrap items-center gap-3">
              <FilterSheet facets={facets} total={result.total} />
              <ResultControls />
            </div>
          </div>
          <div className="mb-4 empty:hidden"><ActiveFilters /></div>
          {result.total === 0 ? <NoResults filters={filters} hasJobs={snapshot.total > 0} withoutFilters={withoutFilters} /> : (
            <>
              <JobList jobs={result.items} terms={terms} saved={saved} />
              <Pagination filters={filters} page={result.page} pageCount={result.pageCount} />
            </>
          )}
        </ResultsFrame>
        </Glide>
      </div>
    </FinderProvider>
  );
}

// Skills of several words are left out: "Machine Learning" would also mark a lone "learn".
const featuredTerms = (job: JobSummary) => queryTerms(job.skills.filter((skill) => !skill.includes(" ")).join(" "));

/** The postings on this page with the most visible skill words, so that the sheets have something to mark. */
function pickFeatured(jobs: JobSummary[]): JobSummary[] {
  const marks = (job: JobSummary) => highlight(`${job.title}. ${job.snippet.slice(0, 130)}`, featuredTerms(job)).filter((s) => s.hit).length;
  const best = jobs.toSorted((a, b) => marks(b) - marks(a));
  // Three companies look more like a choice than three postings of one company.
  return best.filter((job, i) => best.findIndex((other) => other.company === job.company) === i).slice(0, 3);
}

/**
 * Words that rise from behind a line, adapted from "Vertical Cut Reveal" by Fancy Components (https://21st.dev/@danielpetho/components/vertical-cut-reveal).
 * CSS runs it, so the headline is never missing while scripts load.
 */
function RisingWords({ text }: { text: string }) {
  return text.split(" ").map((word, i) => (
    <Fragment key={i}>{i > 0 && " "}<span className="rise"><span style={{ animationDelay: `${i * 70}ms` }}>{word}</span></span></Fragment>
  ));
}

/** A real posting with its skills marked, the way a student would mark up a printout. */
function FeaturedSheet({ job }: { job: JobSummary }) {
  const marks = featuredTerms(job);
  return (
    <Link href={`/jobs/${job.id}`} className="flex h-full flex-col rounded-md bg-sheet p-6 text-ink shadow-[0_24px_50px_-20px_rgb(0_0_0/0.7)]">
      <span className="text-sm font-medium text-muted">{job.company}</span>
      <span className="mt-0.5 line-clamp-3 shrink-0 font-display text-xl leading-snug font-semibold"><Highlighted text={job.title} terms={marks} /></span>
      <span className="mt-3 line-clamp-3 text-[0.9375rem] text-muted"><Highlighted text={job.snippet} terms={marks} /></span>
      <span className="mt-auto block border-t border-line pt-3 text-sm">{placesLabel(job.locations, 1)}</span>
    </Link>
  );
}

function Summary({ result, filters }: { result: SearchResult; filters: Filters }) {
  const corrected = result.corrections.map((c) => `“${c.to}” instead of “${c.from}”`).join(", ");
  return (
    <div role="status">
      <h2 className="font-display text-xl font-semibold">
        <Rolling value={`${result.total} ${filters.q}`}>
          {plural(result.total, "internship")}{filters.q ? <> for “{filters.q}”</> : result.match === "browse" && !hasActiveFilters(filters) ? ", newest first" : ""}
        </Rolling>
      </h2>
      {corrected && <p className="text-sm text-muted">Searched for {corrected}.</p>}
      {result.match === "any" && result.total > 0 && <p className="text-sm text-muted">No posting has every word, so these match some of them.</p>}
      {filters.q && result.total > 0 && (
        <p className="text-sm text-muted tabular-nums">Ranked in {result.tookMs < 10 ? result.tookMs.toFixed(2) : Math.round(result.tookMs)} ms by {result.engine === "bm25" ? "the BM25 index" : "PostgreSQL"}</p>
      )}
    </div>
  );
}

function NoResults({ filters, hasJobs, withoutFilters }: { filters: Filters; hasJobs: boolean; withoutFilters: number }) {
  if (!hasJobs) {
    return <Message title="No internships yet"><p>The job boards have not been read yet. The first refresh takes a minute or two, so please check back shortly.</p></Message>;
  }
  const narrowed = hasActiveFilters({ ...filters, q: "" }) && (!filters.q || withoutFilters > 0);
  return (
    <Message
      title="Nothing matches this search"
      actions={
        <>
          {narrowed && filters.q && <ClearFilters className={primaryButton}>Show {plural(withoutFilters, "internship")} for “{filters.q}”</ClearFilters>}
          <ClearFilters everything className={narrowed && filters.q ? secondaryButton : primaryButton}>Show all internships</ClearFilters>
        </>
      }
    >
      <p>{narrowed ? "The filters may be too narrow together. Try a wider date range, or a state or “Delhi NCR” instead of one city." : "Try fewer or more general words, such as a field (“design”) or a skill (“Python”)."}</p>
    </Message>
  );
}
