import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export function createDb(url = process.env.DATABASE_URL): PrismaClient {
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env first.");
  const schema = new URL(url).searchParams.get("schema") ?? "public";
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, max: 10, connectionTimeoutMillis: 5_000 }, { schema }),
  });
}

const store = globalThis as typeof globalThis & { __db?: PrismaClient };

/** Opened on first use, so that a build does not need a database. Kept on globalThis to survive hot reloads. */
export function db(): PrismaClient {
  return (store.__db ??= createDb());
}
