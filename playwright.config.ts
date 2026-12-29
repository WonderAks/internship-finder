import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { databaseUrlFor } from "./tests/integration/databases";

const PORT = 3200;
// The browser tests use the sample data in a database of their own, so the results are always the same.
const env = { ...process.env, DATABASE_URL: databaseUrlFor("e2e"), LOG_LEVEL: "error", CRON_SECRET: "test-cron-secret" } as Record<string, string>;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Needs a finished `npm run build`.
    command: `npx prisma migrate deploy && npm run db:seed && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    env,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
