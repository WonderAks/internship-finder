import "dotenv/config";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { databaseUrlFor, SUITES } from "./databases";

export default async function setup() {
  await Promise.all(SUITES.map(async (suite) => {
    const url = databaseUrlFor(suite);
    // Creates the database as well if it does not exist yet.
    await promisify(exec)("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url } });
  }));
}
