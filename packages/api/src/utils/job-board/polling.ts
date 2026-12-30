import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull, lt, lte, ne, or } from "@forge/db";
import { db } from "@forge/db/client";
import { JobSource } from "@forge/db/schemas/job-board";

import { retireJobSource } from "./ingest";

export interface JobSourceCatalogEntry {
  provider: string;
  boardKey: string;
  label: string;
}

const SOURCE_LEASE_MS = 15 * 60_000;
const MAX_POLL_INTERVAL_SECONDS = 60 * 60 * 24;

/** Add code-owned catalog entries without resetting officer-managed settings. */
export async function registerJobSourceCatalog(
  sources: readonly JobSourceCatalogEntry[],
  retiredSources: readonly JobSourceCatalogEntry[] = [],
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
  const inserted = await db
    .insert(JobSource)
    .values(
      sources.map((source) => ({
        ...source,
        enabled: true,
        nextPollAt: new Date(),
      })),
    )
    .onConflictDoNothing({
      target: [JobSource.provider, JobSource.boardKeyHash],
    })
    .returning({ id: JobSource.id });
  return inserted.length;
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

function nextPollAt(
  now: Date,
  pollIntervalSeconds: number,
  retryDelaySeconds = 0,
) {
  const interval = Math.min(
    Math.max(1, pollIntervalSeconds),
    MAX_POLL_INTERVAL_SECONDS,
  );
  return new Date(
    now.getTime() + Math.max(interval, retryDelaySeconds) * 1_000,
  );
}

/** Finish a successful poll only while this worker still owns the source lease. */
export async function completeJobSourcePoll(input: {
  id: string;
  claimToken: string;
  pollIntervalSeconds: number;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const [source] = await db
    .update(JobSource)
    .set({
      lastSuccessAt: now,
      lastError: null,
      nextPollAt: nextPollAt(now, input.pollIntervalSeconds),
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
  retryDelaySeconds?: number;
  error: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const [source] = await db
    .update(JobSource)
    .set({
      lastError: input.error.slice(0, 4_000),
      nextPollAt: nextPollAt(
        now,
        input.pollIntervalSeconds,
        input.retryDelaySeconds,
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
