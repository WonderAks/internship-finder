import type { PrismaClient } from "@/generated/prisma/client";
import { PERIODS, summarise, type PeriodId, type Summary } from "./dashboard-shared";
import { db } from "./db";
import { searchService } from "./search/service";

/** The open postings that the figures may be built from. */
export const countablePostings = (client: PrismaClient, isSample: boolean) =>
  client.job.findMany({
    // Adzuna's terms ask for a licence before figures derived from its listings are published.
    where: { isSample, closedAt: null, provider: { not: "ADZUNA" } },
    select: { company: true, workplace: true, skills: true, locations: true, postedAt: true },
  });

export async function getDashboard() {
  const { isSample } = await searchService().current();
  const jobs = await countablePostings(db(), isSample);
  const now = Date.now();
  return {
    isSample,
    periods: Object.fromEntries(PERIODS.map(({ id, days }) => [id, summarise(jobs, days, now)])) as Record<PeriodId, Summary>,
  };
}
