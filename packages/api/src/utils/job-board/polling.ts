import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull, lt, lte, ne, or, sql } from "@forge/db";
import { db } from "@forge/db/client";
import { JobSource } from "@forge/db/schemas/job-board";

import type { RetiredJobSourceEntry } from "./ingest";
import { retireJobSource } from "./ingest";

export interface JobSourceCatalogEntry {
  provider: string;
  boardKey: string;
  label: string;
}

const SOURCE_LEASE_MS = 15 * 60_000;
const MAX_POLL_INTERVAL_SECONDS = 60 * 60 * 24;
const POLL_TICK_TOLERANCE_MS = 5_000;

/**
 * Add code-owned catalog entries without resetting officer-managed settings.
 * Returns how many are new. A label comes from the catalog, so it follows it.
 */
export async function registerJobSourceCatalog(
  sources: readonly JobSourceCatalogEntry[],
  retiredSources: readonly RetiredJobSourceEntry[] = [],
) {
  const activeKeys = new Set(
    sources.map(({ provider, boardKey }) => `${provider}\0${boardKey}`),
  );
  for (const { provider, boardKey } of retiredSources) {
    if (activeKeys.has(`${provider}\0${boardKey}`)) {
      throw new Error(
        `Career source ${provider}:${boardKey} is both active and retired.`,
      );
    }
  }
  for (const source of retiredSources) await retireJobSource(source);
  if (sources.length === 0) return 0;
  const rows = await db
    .insert(JobSource)
    .values(
      sources.map((source) => ({
        ...source,
        enabled: true,
        nextPollAt: new Date(),
      })),
    )
    .onConflictDoUpdate({
      target: [JobSource.provider, JobSource.boardKeyHash],
      set: { label: sql`excluded.label` },
      setWhere: sql`${JobSource.label} <> excluded.label`,
    })
    // A row this statement inserted has no deleting transaction.
    .returning({ inserted: sql<boolean>`xmax = 0` });
  return rows.filter((row) => row.inserted).length;
}

/** Atomically claim due sources; concurrent cron instances skip locked rows. */
export async function claimDueJobSources({
  limit = 1,
  now = new Date(),
  dueBefore,
  workday,
}: {
  limit?: number;
  now?: Date;
  dueBefore?: Date;
  workday?: "only" | "exclude";
} = {}) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("Job source claim limit must be a positive integer.");
  }
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: JobSource.id })
      .from(JobSource)
      .where(
        and(
          eq(JobSource.enabled, true),
          workday === "only"
            ? eq(JobSource.provider, "workday")
            : workday === "exclude"
              ? ne(JobSource.provider, "workday")
              : undefined,
          lte(JobSource.nextPollAt, dueBefore ?? now),
          // A long tick must not reclaim one of its own expired attempts.
          dueBefore
            ? or(
                isNull(JobSource.lastAttemptAt),
                lt(JobSource.lastAttemptAt, dueBefore),
              )
            : undefined,
          or(
            isNull(JobSource.leaseExpiresAt),
            lte(JobSource.leaseExpiresAt, now),
          ),
        ),
      )
      .orderBy(asc(JobSource.nextPollAt), asc(JobSource.createdAt))
      .for("update", { skipLocked: true })
      .limit(limit);
    if (rows.length === 0) return [];

    const claimed = [];
    for (const row of rows) {
      const claimToken = randomUUID();
      const [source] = await tx
        .update(JobSource)
        .set({
          claimToken,
          lastAttemptAt: now,
          leaseExpiresAt: new Date(now.getTime() + SOURCE_LEASE_MS),
        })
        .where(eq(JobSource.id, row.id))
        .returning();
      if (source) claimed.push(source);
    }
    return claimed;
  });
}

function intervalDueAt(dueBefore: Date, pollIntervalSeconds: number) {
  const intervalMs =
    Math.min(pollIntervalSeconds, MAX_POLL_INTERVAL_SECONDS) * 1_000;
  // Leave room for jitter between ticks without advancing provider retry deadlines.
  return (
    dueBefore.getTime() + Math.max(1_000, intervalMs - POLL_TICK_TOLERANCE_MS)
  );
}

/** Finish a successful poll only while this worker still owns the source lease. */
export async function completeJobSourcePoll(input: {
  id: string;
  claimToken: string;
  pollIntervalSeconds: number;
  dueBefore: Date;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const [source] = await db
    .update(JobSource)
    .set({
      lastSuccessAt: now,
      lastError: null,
      nextPollAt: new Date(
        intervalDueAt(input.dueBefore, input.pollIntervalSeconds),
      ),
      claimToken: null,
      leaseExpiresAt: null,
    })
    .where(
      and(
        eq(JobSource.id, input.id),
        eq(JobSource.claimToken, input.claimToken),
      ),
    )
    .returning({ id: JobSource.id });
  return source !== undefined;
}

/** Record a bounded error and honor the provider's minimum retry delay. */
export async function failJobSourcePoll(input: {
  id: string;
  claimToken: string;
  pollIntervalSeconds: number;
  dueBefore: Date;
  retryDelaySeconds?: number;
  error: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const intervalAt = intervalDueAt(input.dueBefore, input.pollIntervalSeconds);
  const retryDelay = input.retryDelaySeconds ?? 0;
  const nextPollAt =
    retryDelay > 0
      ? Math.max(intervalAt, now.getTime() + retryDelay * 1_000)
      : intervalAt;
  const [source] = await db
    .update(JobSource)
    .set({
      lastError: input.error.slice(0, 4_000),
      nextPollAt: new Date(nextPollAt),
      claimToken: null,
      leaseExpiresAt: null,
    })
    .where(
      and(
        eq(JobSource.id, input.id),
        eq(JobSource.claimToken, input.claimToken),
      ),
    )
    .returning({ id: JobSource.id });
  return source !== undefined;
}
