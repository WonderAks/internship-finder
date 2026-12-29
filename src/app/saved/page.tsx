import Link from "next/link";
import { JobList } from "@/components/job-row";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { getSavedJobs } from "@/lib/jobs";
import { currentVisitor } from "@/lib/visitor";

export const metadata = { title: "Saved internships", robots: { index: false } };

export default async function SavedPage() {
  const jobs = await getSavedJobs(await currentVisitor());
  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Saved internships</h1>
      <p className="mt-2 mb-8 max-w-prose text-muted-foreground">
        {jobs.length > 0 && `${plural(jobs.length, "internship")}. `}The list belongs to this browser and needs no account. Clearing your cookies clears it too.
      </p>
      {jobs.length === 0 ? (
        <Message title="Nothing saved yet" actions={<Button asChild><Link href="/">Find internships</Link></Button>}>
          <p>Use the bookmark next to any internship to keep it here and compare your favourites later.</p>
        </Message>
      ) : <JobList jobs={jobs} saved={new Set(jobs.map((job) => job.id))} refreshOnChange level={2} />}
    </div>
  );
}
