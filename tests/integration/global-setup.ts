import "dotenv/config";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import pg from "pg";
import { databaseUrlFor, SUITES } from "./databases";

export default async function setup() {
  await Promise.all(SUITES.map(async (suite) => {
    const url = databaseUrlFor(suite);
    const name = new URL(url).pathname.slice(1);
    const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await admin.connect();
    try {
      const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
      if (!rowCount) await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(name)} TEMPLATE template0`);
    } finally {
      await admin.end();
    }
    await promisify(exec)("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url } });
  }));
}
