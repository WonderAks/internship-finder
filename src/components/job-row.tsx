import { MapPin } from "lucide-react";
import Link from "next/link";
import { ViewTransition } from "react";
import { CREDITS, isNew, placesLabel, postedLabel, postedVerb, WORKPLACE_LABELS } from "@/lib/format";
import type { JobSummary } from "@/lib/search/service";
import { highlight } from "@/lib/text/highlight";
import { AnimatedRows } from "./motion";
import { SaveButton } from "./save-button";
import { Badge } from "./ui/badge";
import { Skeleton } from "./ui/skeleton";

export function Highlighted({ text, terms }: { text: string; terms: ReadonlySet<string> }) {
  return highlight(text, terms).map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : s.text));
}

/** Moves a part of a posting between its row and its own page. Only that pair is animated, never a change of filters. */
export function Shared({ part, id, children }: { part: "mark" | "title"; id: string; children: React.ReactNode }) {
  return <ViewTransition name={`${part}-${id}`} default="none" share="move">{children}</ViewTransition>;
}

export function CompanyMark({ company, large = false }: { company: string; large?: boolean }) {
  const initials = company.split(/[\s&]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-lg bg-sunken font-display font-bold text-primary ${large ? "size-16 text-2xl" : "size-11 text-base"}`}>
      {initials}
    </span>
  );
}

/** A link to the job site that a posting was read from. Adzuna asks for at least 116 by 23 pixels. */
export function Credit({ provider }: { provider: string }) {
  const credit = CREDITS[provider];
  if (!credit) return null;
  return (
    <a href={credit.href} target="_blank" rel="noopener noreferrer" className="relative z-10 inline-flex min-h-6 min-w-[7.25rem] items-center text-muted-foreground underline underline-offset-4 hover:text-ink">
      {credit.label}<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

type RowProps = { job: JobSummary; terms?: ReadonlySet<string>; saved: boolean; refreshOnChange?: boolean; level?: 2 | 3 };
const NO_TERMS: ReadonlySet<string> = new Set();

function JobRow({ job, terms = NO_TERMS, saved, refreshOnChange, level = 3 }: RowProps) {
  const Heading = `h${level}` as const;
  return (
    <>
      <div className="hidden sm:block"><Shared part="mark" id={job.id}><CompanyMark company={job.company} /></Shared></div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-muted-foreground">
          <Highlighted text={job.company} terms={terms} />
          {job.isSample && <Badge variant="warning">Sample</Badge>}
          {job.isClosed && <Badge variant="destructive">Closed</Badge>}
          {!job.isClosed && isNew(job.postedAt) && <span className="font-semibold text-good">New</span>}
        </p>
        <Heading className="mt-0.5 font-display text-lg leading-snug font-semibold break-words sm:text-xl">
          {/* The link covers the whole row; the save button sits above it. */}
          <Link href={`/jobs/${job.id}`} className="decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0">
            <Shared part="title" id={job.id}><span className="inline-block"><Highlighted text={job.title} terms={terms} /></span></Shared>
          </Link>
        </Heading>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="flex min-w-0 items-center gap-1.5"><MapPin aria-hidden className="size-4 shrink-0 text-muted-foreground" />{placesLabel(job.locations)}</span>
          {WORKPLACE_LABELS[job.workplace] && <span>{WORKPLACE_LABELS[job.workplace]}</span>}
          <span className="text-muted-foreground">{postedVerb(job.postedAt)} <time dateTime={job.postedAt}>{postedLabel(job.postedAt)}</time></span>
          <Credit provider={job.provider} />
        </p>
        {job.snippet && <p className="mt-2.5 line-clamp-2 max-w-prose text-[0.9375rem] text-muted-foreground"><Highlighted text={job.snippet} terms={terms} /></p>}
        {job.skills.length > 0 && (
          <ul aria-label="Skills" className="mt-3 flex flex-wrap gap-1.5">
            {job.skills.slice(0, 5).map((s) => <Badge key={s} asChild variant="secondary"><li>{s}</li></Badge>)}
            {job.skills.length > 5 && <li className="px-1 py-0.5 text-sm text-muted-foreground">{job.skills.length - 5} more</li>}
          </ul>
        )}
      </div>
      <div className="-mt-1 -mr-2"><SaveButton key={`${job.id}${saved}`} jobId={job.id} title={job.title} initiallySaved={saved} refreshOnChange={refreshOnChange} /></div>
    </>
  );
}

export function JobList({ jobs, saved, ...row }: { jobs: JobSummary[]; saved: ReadonlySet<string> } & Omit<RowProps, "job" | "saved">) {
  return (
    <AnimatedRows
      className="relative overflow-clip rounded-xl border border-line bg-sheet"
      rowClassName="group relative flex w-full gap-4 border-b border-line bg-sheet px-4 py-5 transition-colors last:border-b-0 hover:bg-hover sm:px-5"
      items={jobs.map((job) => ({ id: job.id, content: <JobRow job={job} saved={saved.has(job.id)} {...row} /> }))}
    />
  );
}

export function JobListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status">
      <span className="sr-only">Loading internships</span>
      <div aria-hidden className="rounded-xl border border-line bg-sheet">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex gap-4 border-b border-line px-5 py-5 last:border-b-0">
            <Skeleton className="hidden size-11 sm:block" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-4 w-28" /><Skeleton className="h-6 w-3/5" />
              <Skeleton className="h-4 w-2/5" /><Skeleton className="h-4 w-11/12" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
