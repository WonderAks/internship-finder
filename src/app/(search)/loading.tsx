import { JobListSkeleton } from "@/components/job-row";

// Only for the search page. A loading screen above /jobs/[id] would send status 200 before a missing job could answer 404.
export default function Loading() {
  return (
    <>
      <div className="bg-band"><div className="mx-auto h-24 max-w-6xl px-4 sm:px-6" /></div>
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6"><JobListSkeleton /></div>
    </>
  );
}
