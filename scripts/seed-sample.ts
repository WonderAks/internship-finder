import "dotenv/config";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { seedSamples } from "@/lib/sample-data";

try {
  logger.info("sample data ready", { samples: await seedSamples(db()) });
} catch (error) {
  logger.error("could not load the sample data", { error });
  process.exitCode = 1;
} finally {
  await db().$disconnect();
}
