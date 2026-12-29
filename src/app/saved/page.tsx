import Link from "next/link";
import { JobList, JobRow } from "@/components/job-row";
import { Message, primaryButton } from "@/components/message";
import { plural } from "@/lib/format";
import { getSavedJobs } from "@/lib/jobs";
import { currentVisitor } from "@/lib/visitor";

export const metadata = { title: "Saved internships", robots: { index: false } };

export default async function SavedPage() {
  const jobs = await getSavedJobs(await currentVisitor());
  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Saved internships</h1>
      <p className="mt-2 mb-8 max-w-prose text-muted">
        {jobs.length > 0 && `${plural(jobs.length, "internship")}. `}The list belongs to this browser and needs no account. Clearing your cookies clears it too.
      </p>
      {jobs.length === 0 ? (
        <Message title="Nothing saved yet" actions={<Link href="/" className={primaryButton}>Find internships</Link>}>
          <p>Use the bookmark next to any internship to keep it here and compare your favourites later.</p>
        </Message>
      ) : <JobList>{jobs.map((job) => <JobRow key={job.id} job={job} saved refreshOnChange level={2} />)}</JobList>}
    </div>
  );
}
