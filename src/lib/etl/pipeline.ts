import pg from "pg";
import { z } from "zod";
import type { PrismaClient, RunStatus } from "@/generated/prisma/client";
import { logger as rootLogger, type Logger } from "../logger";
import { classify } from "./classifier";
import { contentHash, dedupe, roleKey } from "./dedupe";
import type { FetchOptions } from "./http";
import { locationText } from "./locations";
import { normalise } from "./normalise";
import { PROVIDERS, providersBefore } from "./providers";
import type { NormalisedPosting, ProviderName, Source } from "./types";

/** Any constant works, as long as every process that refreshes uses the same one. */
const LOCK_KEY = 7_203_114;
const STALE_AFTER_DAYS = 14;
const MAX_BOARD_MS = 90_000;

export type RunOptions = {
  db: PrismaClient;
  /** Every configured source. Postings from any other board are closed. */
  sources: Source[];
  /** Limits this run to some boards (lower case) without closing postings from the rest. */
  only?: ReadonlySet<string>;
  trigger: string;
  databaseUrl?: string;
  logger?: Logger;
  /** How many boards are processed at the same time. */
  concurrency?: number;
  http?: Partial<FetchOptions> & { baseUrls?: Partial<Record<ProviderName, string>>; crawlDelayMs?: number };
};

type Counts = {
  fetched: number; invalid: number; kept: number; duplicates: number;
  created: number; updated: number; unchanged: number; closed: number;
};
const noCounts = (): Counts => ({ fetched: 0, invalid: 0, kept: 0, duplicates: 0, created: 0, updated: 0, unchanged: 0, closed: 0 });

export type RunSummary = { runId: string; status: RunStatus; failedSources: string[] } & Counts;

export class AlreadyRunningError extends Error {
  constructor() {
    super("Another refresh is already running");
    this.name = "AlreadyRunningError";
  }
}

/**
 * Lets one refresh run at a time across all processes. The lock belongs to a dedicated connection,
 * so PostgreSQL releases it by itself if the process crashes.
 */
async function withLock<T>(databaseUrl: string, work: () => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5_000 });
  client.on("error", (error) => rootLogger.error("lost the refresh lock connection", { error }));
  await client.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [LOCK_KEY]);
    if (!rows[0]?.locked) throw new AlreadyRunningError();
    return await work();
  } finally {
    await client.end();
  }
}

/** Extract: one board, all postings, still in the provider's own format. */
function extract(source: Source, logger: Logger, http: RunOptions["http"], onAttempt: () => void): Promise<unknown[]> {
  return PROVIDERS[source.provider].fetch(source.board, { deadline: Date.now() + MAX_BOARD_MS, ...http, logger, onAttempt, baseUrl: http?.baseUrls?.[source.provider] });
}

/** "Summer Internship 2021" is still online in some places, but nobody can start it any more. */
const isOutdated = (title: string, now: Date) => {
  const years = (title.match(/\b20\d\d\b/g) ?? []).map(Number);
  return years.length > 0 && Math.max(...years) < now.getUTCFullYear();
};

/** Transform: validate, keep internships in India only, clean up and merge duplicates. Does no I/O. */
export function transform(source: Source, items: unknown[], logger: Logger, now = new Date()) {
  const { parse } = PROVIDERS[source.provider];
  const kept: NormalisedPosting[] = [];
  let invalid = 0;
  for (const item of items) {
    try {
      const raw = parse(item);
      const verdict = classify(raw);
      if (!verdict.isInternship || isOutdated(raw.title, now) || (raw.expiresAt && raw.expiresAt <= now)) continue;
      const posting = normalise(raw, raw.company ?? source.company, verdict);
      if (posting.locations.length > 0) kept.push(posting);
    } catch (error) {
      // One malformed posting must not lose the rest of the board.
      invalid++;
      logger.warn("skipped an invalid posting", {
        reason: error instanceof z.ZodError ? z.prettifyError(error) : String(error),
      });
    }
  }
  const { unique, duplicates } = dedupe(kept, locationText);
  return { postings: unique, invalid, kept: kept.length, duplicates };
}

/** Leaves out roles that a source closer to the company already shows. */
async function dropKnownRoles(db: PrismaClient, source: Source, postings: NormalisedPosting[]) {
  const earlier = providersBefore(PROVIDERS[source.provider].stage);
  if (earlier.length === 0 || postings.length === 0) return postings;
  const open = await db.job.findMany({
    where: { provider: { in: earlier }, closedAt: null, isSample: false }, select: { company: true, title: true },
  });
  const known = new Set(open.map(roleKey));
  return postings.filter((posting) => !known.has(roleKey(posting)));
}

/** Load: write only what changed, and close postings that have disappeared. One transaction per board. */
async function load(db: PrismaClient, source: Source, postings: NormalisedPosting[], canClose: boolean) {
  const { provider, board } = source;
  return db.$transaction(
    async (tx) => {
      const now = new Date();
      const existing = new Map(
        (await tx.job.findMany({
          where: { provider, board },
          select: { id: true, externalId: true, contentHash: true, closedAt: true },
        })).map((job) => [job.externalId, job]),
      );
      const toCreate = [];
      const unchanged: string[] = [];
      let updated = 0;
      for (const posting of postings) {
        const hash = contentHash(posting);
        const data = { ...posting, provider, board, skillsText: posting.skills.join(" "), contentHash: hash, lastSeenAt: now, closedAt: null };
        const current = existing.get(posting.externalId);
        existing.delete(posting.externalId);
        if (!current) toCreate.push(data);
        else if (current.contentHash === hash && !current.closedAt) unchanged.push(current.id);
        else {
          await tx.job.update({ where: { id: current.id }, data });
          updated++;
        }
      }
      // skipDuplicates makes this INSERT ... ON CONFLICT DO NOTHING on (provider, board, externalId).
      const created = toCreate.length ? (await tx.job.createMany({ data: toCreate, skipDuplicates: true })).count : 0;
      if (unchanged.length) await tx.job.updateMany({ where: { id: { in: unchanged } }, data: { lastSeenAt: now } });
      const missing = canClose ? [...existing.values()].filter((job) => !job.closedAt).map((job) => job.id) : [];
      if (missing.length) await tx.job.updateMany({ where: { id: { in: missing } }, data: { closedAt: now } });
      return { created, updated, unchanged: unchanged.length, closed: missing.length };
    },
    { timeout: 60_000, maxWait: 15_000 },
  );
}

async function processSource(source: Source, runId: string, options: RunOptions, parentLogger: Logger): Promise<{ status: RunStatus; counts: Counts }> {
  const { db, http } = options;
  const logger = parentLogger.child({ provider: source.provider, board: source.board });
  const started = Date.now();
  const counts = noCounts();
  let attempts = 0;
  let status: RunStatus = "SUCCESS";
  let error: string | null = null;
  try {
    const items = await extract(source, logger, http, () => attempts++);
    const { postings: found, ...transformed } = transform(source, items, logger);
    const postings = await dropKnownRoles(db, source, found);
    Object.assign(counts, transformed, { fetched: items.length, duplicates: transformed.duplicates + found.length - postings.length });
    // Lever answers "[]" for a board that has moved away, and an unreadable posting may be one we already show.
    // In both cases nothing is closed: showing a job slightly too long beats wiping a company by mistake.
    const canClose = items.length > 0 && counts.invalid === 0;
    Object.assign(counts, await load(db, source, postings, canClose));
    if (!canClose) {
      status = "PARTIAL";
      error = items.length === 0 ? "The board returned no postings" : `${counts.invalid} postings could not be read`;
      logger.warn("kept missing postings open", { reason: error });
    }
  } catch (cause) {
    status = "FAILED";
    error = (cause instanceof Error ? cause.message : String(cause)).slice(0, 500);
    logger.error("source failed", { error: cause });
  }
  const durationMs = Date.now() - started;
  await db.etlSourceRun.create({ data: { runId, ...source, status, attempts, ...counts, durationMs, error } });
  logger.info("source finished", { status, attempts, durationMs, ...counts });
  return { status, counts };
}

/**
 * Closes postings from boards that were removed from the config or have been failing for two weeks.
 * The history of removed boards goes too, so the Sources page only shows boards that are really read.
 */
async function closeOrphans(db: PrismaClient, sources: Source[]): Promise<number> {
  const removed = { NOT: { OR: sources.map(({ provider, board }) => ({ provider, board })) } };
  await db.etlSourceRun.deleteMany({ where: removed });
  const { count } = await db.job.updateMany({
    where: {
      isSample: false,
      closedAt: null,
      OR: [
        removed,
        { lastSeenAt: { lt: new Date(Date.now() - STALE_AFTER_DAYS * 86_400_000) } },
      ],
    },
    data: { closedAt: new Date() },
  });
  return count;
}

export async function bumpSearchVersion(db: PrismaClient): Promise<void> {
  await db.searchState.upsert({ where: { id: 1 }, create: { id: 1, version: 1 }, update: { version: { increment: 1 } } });
}

export async function runEtl(options: RunOptions): Promise<RunSummary> {
  const { db, trigger, only, concurrency = 4 } = options;
  const sources = only ? options.sources.filter((s) => only.has(s.board.toLowerCase())) : options.sources;
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");
  if (sources.length === 0) throw new Error("No job sources are enabled");

  return withLock(databaseUrl, async () => {
    // Holding the lock proves that no other refresh is alive, so older "running" rows are from crashes.
    await db.etlRun.updateMany({ where: { status: "RUNNING" }, data: { status: "FAILED", finishedAt: new Date() } });
    const run = await db.etlRun.create({ data: { trigger } });
    const logger = (options.logger ?? rootLogger).child({ runId: run.id, trigger });
    logger.info("refresh started", { sources: sources.length });
    const totals = noCounts();
    const statuses: RunStatus[] = [];
    const failedSources: string[] = [];
    let status: RunStatus = "FAILED";
    try {
      const worker = async (queue: Source[]) => {
        for (let source = queue.shift(); source; source = queue.shift()) {
          const result = await processSource(source, run.id, options, logger);
          statuses.push(result.status);
          if (result.status === "FAILED") failedSources.push(`${source.provider}:${source.board}`);
          for (const key of Object.keys(totals) as (keyof Counts)[]) totals[key] += result.counts[key];
        }
      };
      const stageOf = (source: Source) => PROVIDERS[source.provider].stage;
      for (const stage of new Set(sources.map(stageOf).sort())) {
        const queue = sources.filter((source) => stageOf(source) === stage);
        await Promise.all(Array.from({ length: stage === 0 ? Math.min(concurrency, queue.length) : 1 }, () => worker(queue)));
      }
      totals.closed += await closeOrphans(db, options.sources);
      status = statuses.every((s) => s === "SUCCESS") ? "SUCCESS" : statuses.every((s) => s === "FAILED") ? "FAILED" : "PARTIAL";
    } finally {
      if (totals.created + totals.updated + totals.closed > 0) await bumpSearchVersion(db);
      await db.etlRun.update({ where: { id: run.id }, data: { status, finishedAt: new Date() } });
    }
    logger.info("refresh finished", { status, failedSources, ...totals });
    return { runId: run.id, status, failedSources, ...totals };
  });
}
