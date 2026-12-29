import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { BackLink } from "@/components/back-link";
import { CompanyMark, Credit, JobList, Shared } from "@/components/job-row";
import { primaryButton } from "@/components/message";
import { SaveButton } from "@/components/save-button";
import { toQueryString } from "@/lib/filters";
import { CREDITS, excerpt, placesLabel, postedLabel, postedVerb, PROVIDER_LABELS, WORKPLACE_LABELS } from "@/lib/format";
import { getJob, getSavedIds } from "@/lib/jobs";
import { searchService } from "@/lib/search/service";
import { currentVisitor } from "@/lib/visitor";

type Props = { params: Promise<{ id: string }> };
const loadJob = cache(getJob);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = await loadJob((await params).id);
  if (!job) return { title: "Internship not found" };
  // Closed and made-up postings should not turn up in search engines.
  return { title: `${job.title} at ${job.company}`, ...(job.isSample || job.closedAt ? { robots: { index: false } } : {}) };
}

export default async function JobPage({ params }: Props) {
  const job = await loadJob((await params).id);
  if (!job) notFound();
  const [savedIds, similar] = await Promise.all([currentVisitor().then(getSavedIds), searchService().similar(job)]);
  const saved = new Set(savedIds);
  const body = excerpt(job.description);
  const provider = PROVIDER_LABELS[job.provider];
  // Himalayas and Adzuna links open their own page first, not the company's.
  const listedElsewhere = job.provider in CREDITS;
  const facts: [string, string | undefined | null][] = [
    ["Workplace", WORKPLACE_LABELS[job.workplace]], ["Team", job.department], [postedVerb(job.postedAt), postedLabel(job.postedAt)],
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <BackLink />
      <div className="mt-4 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <header className="flex gap-5 max-sm:flex-col">
          <Shared part="mark" id={job.id}><CompanyMark company={job.company} large /></Shared>
          <div className="min-w-0">
            <p className="text-lg font-medium text-muted">{job.company}</p>
            <h1 className="font-display text-3xl leading-tight font-bold tracking-tight break-words sm:text-4xl"><Shared part="title" id={job.id}><span className="inline-block">{job.title}</span></Shared></h1>
            <p className="mt-3">{placesLabel(job.locations, 25)}</p>
          </div>
        </header>

        <aside aria-label="Apply" className="lg:row-span-2">
          <div className="rounded-xl border border-line bg-sheet p-5 lg:sticky lg:top-6">
            {job.isSample ? (
              <p className="mb-3 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn"><strong>Sample posting.</strong> The company is made up, so there is nothing to apply to.</p>
            ) : job.closedAt ? (
              <p className="mb-3 rounded-md bg-sunken px-3 py-2 text-sm"><strong>No longer listed.</strong> The company removed this posting {postedLabel(job.closedAt)}.</p>
            ) : (
              <a href={job.url} target="_blank" rel="noopener noreferrer" className={`${primaryButton} mb-3 w-full text-center`}>
                View and apply {listedElsewhere ? `on ${provider}` : `at ${job.company}`}<ArrowUpRight aria-hidden className="size-4 shrink-0" /><span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
            <SaveButton jobId={job.id} title={job.title} initiallySaved={saved.has(job.id)} withLabel />
            {listedElsewhere && <p className="mt-4 text-[0.9375rem]"><Credit provider={job.provider} /></p>}
            <dl className="mt-5 space-y-2.5 text-[0.9375rem]">
              {facts.filter(([, value]) => value).map(([name, value]) => (
                <div key={name} className="flex justify-between gap-4"><dt className="text-muted">{name}</dt><dd className="text-right font-medium">{value}</dd></div>
              ))}
            </dl>
          </div>
        </aside>

        <div className="max-w-prose min-w-0">
          {job.skills.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-3 font-display text-xl font-semibold">Skills mentioned</h2>
              <ul className="flex flex-wrap gap-2">
                {job.skills.map((s) => <li key={s}><Link href={`/${toQueryString({ skills: [s] })}`} className="inline-flex min-h-11 items-center rounded-md border border-line bg-sheet px-3.5 transition-colors hover:bg-sunken sm:min-h-9">{s}</Link></li>)}
              </ul>
            </section>
          )}
          <section>
            <h2 className="mb-3 font-display text-xl font-semibold">From the posting</h2>
            <PlainText text={body.text} />
            {body.shortened && !job.isSample && !job.closedAt && (
              <p className="mt-5"><a href={job.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-4">Read the full posting on {provider}<span className="sr-only"> (opens in a new tab)</span></a></p>
            )}
          </section>
          {job.alternates.length > 0 && !job.closedAt && (
            <section className="mt-10">
              <h2 className="mb-1 font-display text-xl font-semibold">Same role in other places</h2>
              <ul className="divide-y divide-line">
                {job.alternates.map((a) => (
                  <li key={a.url}><a href={a.url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-between gap-4 font-medium text-primary underline-offset-4 hover:underline">{placesLabel([a.location])}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a></li>
                ))}
              </ul>
            </section>
          )}
          <details className="mt-10 border-t border-line pt-3">
            <summary className="min-h-11 py-2 font-semibold">Why this counts as an internship</summary>
            <p className="mt-1 text-muted">Our classifier gave it {job.classifierScore} points and keeps postings with 5 or more:</p>
            <ul className="mt-2 list-disc pl-5 text-muted">{job.classifierReasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </details>
        </div>
      </div>
      {similar.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-4 font-display text-2xl font-semibold">Similar internships</h2>
          <JobList jobs={similar} saved={saved} />
        </section>
      )}
    </div>
  );
}

/** Descriptions are plain text, so React escapes them; only line breaks and bullets get structure. */
function PlainText({ text }: { text: string }) {
  return (
    <div className="space-y-4 break-words">
      {text.split(/\n{2,}/).map((block, i) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const intro = lines.filter((l) => !l.startsWith("•"));
        const items = lines.filter((l) => l.startsWith("•")).map((l) => l.slice(1).trim()).filter(Boolean);
        return (
          <div key={i}>
            {intro.map((l, j) => <p key={j}>{l}</p>)}
            {items.length > 0 && <ul className="mt-2 list-disc space-y-1.5 pl-5">{items.map((l, j) => <li key={j}>{l}</li>)}</ul>}
          </div>
        );
      })}
    </div>
  );
}
