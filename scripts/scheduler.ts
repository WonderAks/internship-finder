import "dotenv/config";
import { setTimeout as sleep } from "node:timers/promises";
import { db } from "@/lib/db";
import { AlreadyRunningError, runEtl } from "@/lib/etl/pipeline";
import { loadSources } from "@/lib/etl/sources";
import { logger } from "@/lib/logger";

/** Refreshes at start-up and then at a fixed interval, measured from the end of each run so runs never pile up. */
const configured = Number(process.env.REFRESH_INTERVAL_MINUTES || 360);
const minutes = Number.isFinite(configured) ? Math.max(15, configured) : 360;
const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());

logger.info("scheduler started", { everyMinutes: minutes });
while (!stop.signal.aborted) {
  try {
    await runEtl({ db: db(), sources: await loadSources(), trigger: "scheduler" });
  } catch (error) {
    if (error instanceof AlreadyRunningError) logger.info("skipped: another refresh is running");
    else logger.error("refresh did not run", { error });
  }
  await sleep(minutes * 60_000, undefined, { signal: stop.signal }).catch(() => {});
}
await db().$disconnect();
logger.info("scheduler stopped");
