import type { SQL } from "@forge/db";
import { and, eq, isNull, lt, lte, notExists, sql } from "@forge/db";
import { db } from "@forge/db/client";
import { Job, JobObservation } from "@forge/db/schemas/job-board";

import type { TransactionDb } from "../db";
import { oldestPostedAt } from "./listing";
import { identityHash } from "./normalize";

/** One array parameter, because PostgreSQL allows at most 65,535 per query. */
function isAnyOf(
  column:
    | typeof Job.id
    | typeof JobObservation.id
    | typeof JobObservation.jobId
    | typeof JobObservation.externalIdHash,
  values: string[],
) {
  return sql`${column} = any(${sql.param(values)})`;
}

/** Locks jobs in id order, like the listing transactions do, so they can't deadlock. */
async function lockJobs(tx: TransactionDb, jobIds: string[]) {
  await tx
    .select({ id: Job.id })
    .from(Job)
    .where(isAnyOf(Job.id, jobIds))
    .orderBy(Job.id)
    .for("update");
}

/** Gives open jobs the newest posting date among their open observations. */
async function refreshPostedAt(tx: TransactionDb, jobIds: string[]) {
  if (jobIds.length === 0) return;
  await tx
    .update(Job)
    .set({
      postedAt: sql`(select max(${JobObservation.postedAt}) from ${JobObservation} where ${JobObservation.jobId} = ${Job.id} and ${JobObservation.inactiveAt} is null)`,
    })
    .where(and(isAnyOf(Job.id, jobIds), eq(Job.active, true)));
}

/**
 * Closes the matching open observations, then the jobs left with none open.
 * Jobs that stay open take their posting date from the copies that remain.
 *
 * Leave out the closing time for age: that isn't news that the opening closed,
 * so each one closes as of its last sighting. Otherwise another source's current
 * copy, fetched moments earlier, would look older and leave the job closed.
 */
export async function closeObservations(
  tx: TransactionDb,
  condition: SQL | undefined,
  closedAt?: Date,
) {
  const closing = and(isNull(JobObservation.inactiveAt), condition);
  const candidates = await tx
    .selectDistinct({ jobId: JobObservation.jobId })
    .from(JobObservation)
    .where(closing);
  if (candidates.length === 0) return 0;

  // Lock the jobs first, in a statement of their own. Two sources closing the
  // last two open observations of one job then run one after the other, so the
  // second sees the first's closure and deactivates the job.
  const candidateIds = candidates.map((row) => row.jobId);
  await lockJobs(tx, candidateIds);

  // Only the locked jobs' observations: one committed after the candidate
  // read belongs to a job this transaction doesn't hold.
  const closed = await tx
    .update(JobObservation)
    .set({ inactiveAt: closedAt ?? sql`${JobObservation.lastSeenAt}` })
    .where(and(closing, isAnyOf(JobObservation.jobId, candidateIds)))
    .returning({ jobId: JobObservation.jobId });
  const jobIds = [...new Set(closed.map((row) => row.jobId))];
  if (jobIds.length === 0) return 0;

  const openObservation = tx
    .select({ id: JobObservation.id })
    .from(JobObservation)
    .where(
      and(eq(JobObservation.jobId, Job.id), isNull(JobObservation.inactiveAt)),
    );
  const deactivated = await tx
    .update(Job)
    .set({ active: false, inactiveAt: closedAt ?? sql`${Job.lastSeenAt}` })
    .where(
      and(
        isAnyOf(Job.id, jobIds),
        eq(Job.active, true),
        notExists(openObservation),
      ),
    )
    .returning({ id: Job.id });
  await refreshPostedAt(tx, jobIds);
  return deactivated.length;
}

/**
 * Closes one source's saved copies of listings it now dates past the age limit.
 * The date and the closing commit together, so Discord never sees one alone.
 */
export async function closeExpiredListings(
  tx: TransactionDb,
  sourceId: string,
  postedAtById: ReadonlyMap<string, Date>,
  seenAt: Date,
) {
  if (postedAtById.size === 0) return 0;
  const saved = await tx
    .select({
      id: JobObservation.id,
      jobId: JobObservation.jobId,
      externalId: JobObservation.externalId,
    })
    .from(JobObservation)
    .where(
      and(
        eq(JobObservation.sourceId, sourceId),
        isAnyOf(
          JobObservation.externalIdHash,
          [...postedAtById.keys()].map(identityHash),
        ),
      ),
    );
  if (saved.length === 0) return 0;
  await lockJobs(
    tx,
    saved.map((row) => row.jobId),
  );
  const dated = saved.flatMap(({ id, externalId }) => {
    const postedAt = postedAtById.get(externalId);
    return postedAt ? [{ id, postedAt: postedAt.toISOString() }] : [];
  });
  const ids = sql.param(dated.map((row) => row.id));
  const dates = sql.param(dated.map((row) => row.postedAt));
  const expired = await tx
    .update(JobObservation)
    .set({ postedAt: sql`dated.posted_at`, lastSeenAt: seenAt })
    .from(
      sql`unnest(${ids}::uuid[], ${dates}::timestamptz[]) as dated(id, posted_at)`,
    )
    .where(
      and(
        eq(JobObservation.id, sql`dated.id`),
        lte(JobObservation.lastSeenAt, seenAt),
      ),
    )
    .returning({ id: JobObservation.id });
  return closeObservations(
    tx,
    isAnyOf(
      JobObservation.id,
      expired.map((row) => row.id),
    ),
  );
}

/**
 * Closes every source's copies that have aged past the limit, then the jobs
 * left with no open copy. A job that stays open stops showing an expired date.
 */
export async function closeExpiredJobs(now = new Date()) {
  const cutoff = oldestPostedAt(now);
  const closed = await db.transaction((tx) =>
    closeObservations(tx, lt(JobObservation.postedAt, cutoff)),
  );
  // A transaction of its own, so each one locks its jobs in a single id-ordered pass.
  await db.transaction(async (tx) => {
    const jobs = await tx
      .select({ id: Job.id })
      .from(Job)
      .where(and(eq(Job.active, true), lt(Job.postedAt, cutoff)))
      .orderBy(Job.id)
      .for("update");
    await refreshPostedAt(
      tx,
      jobs.map((job) => job.id),
    );
  });
  return closed;
}
