import type { Metadata } from "next";
import Link from "next/link";
import { Dashboard } from "@/components/dashboard";
import { Credit } from "@/components/job-row";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import { getDashboard } from "@/lib/dashboard";
import { DEFAULT_FILTERS } from "@/lib/filters";
import { agoLabel, isNew, postedLabel } from "@/lib/format";
import { getRefreshStatus } from "@/lib/jobs";
import { searchService } from "@/lib/search/service";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Which skills, companies and cities have open internships in India right now, and when they were posted.",
};
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [{ isSample, periods }, newest, status] = await Promise.all([
    getDashboard(), searchService().search(DEFAULT_FILTERS), getRefreshStatus(),
  ]);
  if (periods.all.total === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
        <h1 className="mb-8 font-display text-3xl font-bold tracking-tight sm:text-4xl">Dashboard</h1>
        <Message title="No internships yet" actions={<Button asChild><Link href="/sources">See the sources</Link></Button>}>
          <p>The charts appear after the first refresh of the job boards.</p>
        </Message>
      </div>
    );
  }
  return (
    <Dashboard
      periods={periods}
      intro={isSample
        ? "Sample data. These companies and roles are made up until the first refresh has run."
        : `Open internships in India, counted from the postings on this site${status.lastRefresh ? `. Updated ${agoLabel(status.lastRefresh)}` : ""}.`}
      newest={
        <ul className="divide-y divide-line">
          {newest.items.slice(0, 5).map((job) => (
            <li key={job.id} className="group relative py-3 first:pt-0 last:pb-0">
              <p className="text-sm text-muted-foreground">{job.company}{isNew(job.postedAt) && <span className="ml-2 font-semibold text-good">New</span>}</p>
              <Link href={`/jobs/${job.id}`} className="font-semibold break-words decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0">{job.title}</Link>
              <p className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
                <time dateTime={job.postedAt} className="first-letter:uppercase">{postedLabel(job.postedAt)}</time>
                <Credit provider={job.provider} />
              </p>
            </li>
          ))}
        </ul>
      }
    />
  );
}
