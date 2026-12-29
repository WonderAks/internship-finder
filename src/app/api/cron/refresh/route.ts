import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { apiError, guarded } from "@/lib/api";
import { db } from "@/lib/db";
import { AlreadyRunningError, runEtl } from "@/lib/etl/pipeline";
import { loadSources } from "@/lib/etl/sources";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** For hosted schedulers. Vercel Cron sends "Authorization: Bearer <CRON_SECRET>" by itself. */
export function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return apiError(404, "Scheduled refresh over HTTP is turned off.");
  // Hashing first gives both sides the same length, which timingSafeEqual needs.
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return apiError(401, "Not authorised.");
  }
  return guarded("GET /api/cron/refresh", async () => {
    try {
      return NextResponse.json(await runEtl({ db: db(), sources: await loadSources(), trigger: "cron" }));
    } catch (error) {
      if (error instanceof AlreadyRunningError) return apiError(409, error.message);
      throw error;
    }
  });
}
