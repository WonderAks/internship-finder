import { db } from "./db";
import type { Alternate } from "./etl/types";
import { toSummary, type JobSummary } from "./search/service";

export async function getJob(id: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  const job = await db().job.findUnique({ where: { id }, omit: { locationText: true, skillsText: true, contentHash: true } });
  return job && { ...job, alternates: job.alternates as Alternate[] };
}

export async function getSavedIds(visitorHash: string | null): Promise<string[]> {
  if (!visitorHash) return [];
  return (await db().savedJob.findMany({ where: { visitorHash }, select: { jobId: true } })).map((s) => s.jobId);
}

export async function getSavedJobs(visitorHash: string | null): Promise<JobSummary[]> {
  if (!visitorHash) return [];
  const saved = await db().savedJob.findMany({
    where: { visitorHash }, orderBy: { createdAt: "desc" }, take: MAX_SAVED, include: { job: true },
  });
  return saved.map(({ job }) => toSummary({
    provider: job.provider, id: job.id, title: job.title, company: job.company, department: job.department, locations: job.locations, workplace: job.workplace,
    skills: job.skills, isSample: job.isSample, postedAt: job.postedAt, closedAt: job.closedAt, description: job.description,
  }));
}

export const MAX_SAVED = 200;

export async function getRefreshStatus() {
  const [run, sources] = await Promise.all([
    db().etlRun.findFirst({ where: { status: { in: ["SUCCESS", "PARTIAL"] } }, orderBy: { startedAt: "desc" } }),
    db().etlSourceRun.findMany({ distinct: ["provider", "board"], orderBy: [{ provider: "asc" }, { board: "asc" }, { finishedAt: "desc" }] }),
  ]);
  return { lastRefresh: run?.finishedAt ?? null, sources };
}
