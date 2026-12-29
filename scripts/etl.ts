import "dotenv/config";
import { db } from "@/lib/db";
import { runEtl } from "@/lib/etl/pipeline";
import { loadSources } from "@/lib/etl/sources";
import { logger } from "@/lib/logger";

// Optional arguments limit the run: npm run etl -- stripe palantir
const only = new Set(process.argv.slice(2).map((a) => a.toLowerCase()));

try {
  const sources = await loadSources();
  const unknown = [...only].filter((board) => !sources.some((s) => s.board.toLowerCase() === board));
  if (unknown.length) throw new Error(`Not in the source list: ${unknown.join(", ")}`);
  const summary = await runEtl({ db: db(), sources, only: only.size ? only : undefined, trigger: "manual" });
  if (summary.status === "FAILED") process.exitCode = 1;
} catch (error) {
  logger.error("refresh did not run", { error });
  process.exitCode = 1;
} finally {
  await db().$disconnect();
}
