import path from "node:path";

/** Every test file gets its own database, so the files can run at the same time. */
export const SUITES = ["pipeline", "search"] as const;

export function databaseUrlFor(suite: string): string {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) throw new Error("Set TEST_DATABASE_URL (see .env.example) and start the database: docker compose up -d db");
  const url = new URL(base);
  // The tests delete rows, so they refuse to run against anything that is not clearly a test database.
  if (!url.pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a database whose name ends in _test");
  url.pathname = url.pathname.replace(/_test$/, `_${suite}_test`);
  return url.toString();
}

export const suiteOf = (file: string) => path.basename(file).replace(".test.ts", "");
