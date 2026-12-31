import { z } from "zod";

import type { JOB_BOARD } from "@forge/consts";
import type { CareerJobSourceSnapshot } from "@forge/validators";
import { and, eq, gt, inArray, isNull, lt, or, sql } from "@forge/db";
import { db } from "@forge/db/client";
import {
  Job,
  JobLocation,
  JobObservation,
  JobSource,
} from "@forge/db/schemas/job-board";
import { Company } from "@forge/db/schemas/knight-hacks";
import {
  careerJobListingSchema,
  careerJobSourceSnapshotSchema,
  hasLossyCareerRowSkips,
} from "@forge/validators";

import type { TransactionDb } from "../db";
import type { ListingRejection, PreparedListing } from "./listing";
import type { ParsedLocation } from "./locations";
import { closeExpiredListings, closeObservations } from "./closing";
import { oldestPostedAt, prepareListing } from "./listing";
import { parseLocation, usLocationTexts } from "./locations";
import {
  atsKeys,
  cleanCompanyLabel,
  companyKey,
  identityHash,
  preferredApplyUrl,
} from "./normalize";

/** A board Cron no longer polls. */
export type RetiredJobSourceEntry = CareerJobSourceSnapshot["source"] & {
  /** The board key, from the same provider, that lists these jobs now. */
  replacedBy?: string;
};

/** Discord channel per track, read by cron from the Career config keys (#648). */
export type JobDestinations = Partial<
  Record<JOB_BOARD.JobTrack, string | null>
>;

export interface JobIngestResult {
  created: number;
  updated: number;
  rejected: Partial<Record<ListingRejection, number>>;
  deactivated: number;
  /** True when this run completed the source's silent first-run baseline. */
  baselined: boolean;
}

const DISCORD_ID = /^[0-9]{17,20}$/;

// The snapshot envelope is checked whole; each listing is checked on its own
// so one malformed listing is counted as rejected instead of failing the board.
const snapshotEnvelopeSchema = careerJobSourceSnapshotSchema.extend({
  listings: z.array(z.unknown()),
});

/** A hash collision on a different raw key: never overwrite, always surface. */
class IdentityMismatchError extends Error {}

export interface JobSourceClaim {
  id: string;
  claimToken: string;
}

export class JobSourceLeaseLostError extends Error {}

async function lockClaim(tx: TransactionDb, claim: JobSourceClaim) {
  // Check ownership and hold the source row through the write. Another worker
  // can reclaim an expired lease between listings, but never during one.
  const [source] = await tx
    .select()
    .from(JobSource)
    .where(
      and(
        eq(JobSource.id, claim.id),
        eq(JobSource.claimToken, claim.claimToken),
        gt(JobSource.leaseExpiresAt, sql`clock_timestamp()`),
        eq(JobSource.enabled, true),
      ),
    )
    .for("update");
  if (!source)
    throw new JobSourceLeaseLostError("Career source lease was lost.");
  return source;
}

async function findOrCreateSource(source: CareerJobSourceSnapshot["source"]) {
  const boardKeyHash = identityHash(source.boardKey);
  await db
    .insert(JobSource)
    .values(source)
    .onConflictDoNothing({
      target: [JobSource.provider, JobSource.boardKeyHash],
    });
  const [row] = await db
    .select()
    .from(JobSource)
    .where(
      and(
        eq(JobSource.provider, source.provider),
        eq(JobSource.boardKeyHash, boardKeyHash),
      ),
    );
  if (row?.boardKey !== source.boardKey) {
    throw new IdentityMismatchError(
      `Job source ${source.provider} board key does not match its hash.`,
    );
  }
  return row;
}

/** Approved Guild companies by normalized display name and alias. Never creates one. */
async function loadCompanyIds() {
  const companies = await db
    .select({
      id: Company.id,
      normalizedDisplayName: Company.normalizedDisplayName,
      aliases: Company.aliases,
    })
    .from(Company)
    .where(eq(Company.reviewState, "approved"));
  const ids = new Map<string, string>();
  for (const company of companies) {
    for (const alias of company.aliases) {
      const key = companyKey(alias);
      if (key) ids.set(key, company.id);
    }
  }
  // Display names win over aliases that collide with them.
  for (const company of companies) {
    const key = companyKey(company.normalizedDisplayName);
    if (key) ids.set(key, company.id);
  }
  return ids;
}

/**
 * Jobs whose saved link carries the listing's requisition ID. A job keeps the
 * identity key it was created with, so one saved before Forge could read its
 * link's ID doesn't match by key. Feeds label one employer differently
 * ("Amazon", "Amazon Web Services"), so the company isn't compared.
 */
async function findRequisitionJobs(
  tx: TransactionDb,
  listing: PreparedListing,
) {
  const keys = new Set(atsKeys(new URL(listing.applyUrl)));
  if (keys.size === 0) return [];
  // A key ends in the ID as the link spells it. The text search only narrows
  // the jobs down: "42" is also inside "1423", so `atsKeys` decides.
  const ids = [...keys].map((key) => key.slice(key.lastIndexOf(":") + 1));
  const saved = await tx
    .select({ id: Job.id, applyUrl: Job.applyUrl })
    .from(Job)
    .where(
      or(
        ...ids.map(
          (id) => sql`strpos(lower(${Job.applyUrl}), ${id.toLowerCase()}) > 0`,
        ),
      ),
    );
  return saved
    .filter((job) =>
      atsKeys(new URL(job.applyUrl)).some((key) => keys.has(key)),
    )
    .map((job) => job.id);
}

/**
 * The existing job for a listing: by its observation first, then by identity,
 * then by the requisition ID in its link.
 */
async function findJob(
  tx: TransactionDb,
  sourceId: string,
  listing: PreparedListing,
) {
  const [observation] = await tx
    .select({
      jobId: JobObservation.jobId,
      externalId: JobObservation.externalId,
    })
    .from(JobObservation)
    .where(
      and(
        eq(JobObservation.sourceId, sourceId),
        eq(JobObservation.externalIdHash, identityHash(listing.externalId)),
      ),
    );
  if (observation && observation.externalId !== listing.externalId) {
    throw new IdentityMismatchError(
      "Observation external ID does not match its hash.",
    );
  }

  const condition = observation
    ? eq(Job.id, observation.jobId)
    : inArray(Job.identityHash, listing.identityKeys.map(identityHash));
  // Lock in id order, as `closeMissing` does, so the two can't deadlock.
  const jobs = await tx
    .select()
    .from(Job)
    .where(condition)
    .orderBy(Job.id)
    .for("update");
  if (
    !observation &&
    jobs.some((job) => !listing.identityKeys.includes(job.identityKey))
  ) {
    throw new IdentityMismatchError(
      "Job identity key does not match its hash.",
    );
  }
  if (jobs.length === 0) {
    const ids = await findRequisitionJobs(tx, listing);
    if (ids.length === 0) return undefined;
    const [job] = await tx
      .select()
      .from(Job)
      .where(inArray(Job.id, ids))
      .orderBy(Job.id)
      .for("update");
    return job;
  }
  // Prefer the job matched by the strongest key.
  return (
    listing.identityKeys
      .map((key) => jobs.find((job) => job.identityKey === key))
      .find(Boolean) ?? jobs[0]
  );
}

async function ingestListing(
  sourceId: string,
  listing: PreparedListing,
  context: {
    seenAt: Date;
    baselined: boolean;
    destinations: JobDestinations;
    companyIds: Map<string, string>;
    claim?: JobSourceClaim;
  },
) {
  return db.transaction(async (tx) => {
    if (context.claim) await lockClaim(tx, context.claim);
    const { seenAt } = context;
    const companyId = context.companyIds.get(listing.companyKey) ?? null;
    let job = await findJob(tx, sourceId, listing);
    let created = false;

    if (!job) {
      const channel = context.destinations[listing.track];
      // Before the baseline, or with no channel for the track, jobs stay suppressed.
      const delivery =
        context.baselined && channel
          ? {
              deliveryState: "pending" as const,
              deliveryTrack: listing.track,
              discordChannelId: channel,
            }
          : {};
      const identityKey = listing.identityKeys[0];
      const [inserted] = await tx
        .insert(Job)
        .values({
          identityKey,
          companyId,
          companyLabel: listing.companyLabel,
          companyKey: listing.companyKey,
          title: listing.title,
          track: listing.track,
          category: listing.category,
          applyUrl: listing.applyUrl,
          description: listing.description,
          compensation: listing.compensation,
          workArrangement: listing.workArrangement,
          postedAt: listing.postedAt,
          firstSeenAt: seenAt,
          lastSeenAt: seenAt,
          ...delivery,
        })
        .onConflictDoNothing({ target: Job.identityHash })
        .returning();
      if (inserted) {
        job = inserted;
        created = true;
      } else {
        // A concurrent ingest inserted the same identity first. Its row may
        // already be stale or closed, so it goes through the update below.
        job = await findJob(tx, sourceId, listing);
        if (!job)
          throw new Error(
            `Job ${identityKey} vanished after an insert conflict.`,
          );
      }
    }

    // The observation goes first: whether the job may reopen depends on
    // whether this sighting leaves its observation open.
    const fresher = sql`${JobObservation.lastSeenAt} <= ${seenAt}`;
    // Workday stops dating a job after 30 days, so keep the date we had.
    const postedAt = sql`case when ${fresher} then coalesce(${listing.postedAt}::timestamptz, ${JobObservation.postedAt}) else ${JobObservation.postedAt} end`;
    const [observation] = await tx
      .insert(JobObservation)
      .values({
        sourceId,
        jobId: job.id,
        externalId: listing.externalId,
        sourceUrl: listing.sourceUrl,
        sourceData: listing.sourceData,
        postedAt: listing.postedAt,
        firstSeenAt: seenAt,
        lastSeenAt: seenAt,
      })
      .onConflictDoUpdate({
        target: [JobObservation.sourceId, JobObservation.externalIdHash],
        set: {
          // A stale replay keeps the newer sighting's metadata.
          sourceUrl: sql`case when ${fresher} then ${listing.sourceUrl} else ${JobObservation.sourceUrl} end`,
          sourceData: sql`case when ${fresher} then ${JSON.stringify(listing.sourceData)}::jsonb else ${JobObservation.sourceData} end`,
          postedAt,
          lastSeenAt: sql`greatest(${JobObservation.lastSeenAt}, ${seenAt})`,
          // Same stale-snapshot rule as the job: reopen only if seen after closing,
          // and never while the date we kept is past the age limit.
          inactiveAt: sql`case when ${JobObservation.inactiveAt} < ${seenAt} and coalesce((${postedAt}) >= ${oldestPostedAt(seenAt)}, true) then null else ${JobObservation.inactiveAt} end`,
        },
      })
      .returning({
        inactiveAt: JobObservation.inactiveAt,
        postedAt: JobObservation.postedAt,
      });
    // A closed copy says nothing about the job, and neither does one past the
    // age limit that the next sweep will close.
    if (
      observation?.inactiveAt !== null ||
      (observation.postedAt && observation.postedAt < oldestPostedAt(seenAt))
    ) {
      return created;
    }

    if (!created) {
      // Track and first-seen never change; a reactivated job is not reposted.
      // The job reopens only when this sighting is newer than its closing. A
      // sighting older than the job's last one must not replace its details either.
      const reopen = job.inactiveAt === null || job.inactiveAt < seenAt;
      const fresh = seenAt >= job.lastSeenAt;
      await tx
        .update(Job)
        .set({
          ...(fresh && {
            // The first label stays, minus any emoji an older import kept.
            companyLabel: cleanCompanyLabel(job.companyLabel),
            title: listing.title,
            category: listing.category,
            applyUrl: preferredApplyUrl(job.applyUrl, listing.applyUrl),
            description: listing.description ?? job.description,
            compensation: listing.compensation ?? job.compensation,
            workArrangement: listing.workArrangement ?? job.workArrangement,
            // A closed job's date may come from a copy that no longer counts.
            postedAt:
              observation.postedAt ?? (job.active ? job.postedAt : null),
          }),
          // Match by the job's own company key, which comes from its first
          // listing, not by this listing's label.
          companyId:
            job.companyId ?? context.companyIds.get(job.companyKey) ?? null,
          lastSeenAt: sql`greatest(${Job.lastSeenAt}, ${seenAt})`,
          ...(reopen && { active: true, inactiveAt: null }),
        })
        .where(eq(Job.id, job.id));
    }

    const known = new Set<string>();
    const repaired: ParsedLocation[] = [];
    const stored = await tx
      .select()
      .from(JobLocation)
      .where(eq(JobLocation.jobId, job.id));
    for (const row of stored) {
      // Reread rows saved under older location rules, so a fix reaches jobs
      // Forge already has.
      const texts = usLocationTexts([row.sourceText]);
      if (texts.length !== 1 || texts[0] !== row.sourceText) {
        await tx.delete(JobLocation).where(eq(JobLocation.id, row.id));
        repaired.push(...texts.map(parseLocation));
        continue;
      }
      known.add(row.sourceText);
      const { kind, cityKey, state } = parseLocation(row.sourceText);
      if (kind !== row.kind || cityKey !== row.cityKey || state !== row.state) {
        await tx
          .update(JobLocation)
          .set({ kind, cityKey, state })
          .where(eq(JobLocation.id, row.id));
      }
    }
    const additions = [...listing.locations, ...repaired].filter((location) => {
      if (known.has(location.sourceText)) return false;
      known.add(location.sourceText);
      return true;
    });
    if (additions.length > 0) {
      await tx
        .insert(JobLocation)
        .values(additions.map((location) => ({ ...location, jobId: job.id })));
    }

    return created;
  });
}

/** Closes this source's observations missing from a full inventory, then their jobs. */
function closeMissing(
  tx: TransactionDb,
  sourceId: string,
  inactiveAt: Date,
  seenBefore: Date | null = inactiveAt,
) {
  return closeObservations(
    tx,
    and(
      eq(JobObservation.sourceId, sourceId),
      seenBefore ? lt(JobObservation.lastSeenAt, seenBefore) : undefined,
    ),
    inactiveAt,
  );
}

/**
 * Disable polling and withdraw only this board's observations in one
 * transaction. A board that another key replaces keeps its observations until
 * the replacement's first complete import, or its jobs would close in between
 * and their queued posts would be dropped.
 */
export async function retireJobSource({
  replacedBy,
  ...source
}: RetiredJobSourceEntry) {
  await db.transaction(async (tx) => {
    // Reserve the disabled identity even if an older build has yet to register it.
    await tx
      .insert(JobSource)
      .values(source)
      .onConflictDoNothing({
        target: [JobSource.provider, JobSource.boardKeyHash],
      });
    const [row] = await tx
      .select()
      .from(JobSource)
      .where(
        and(
          eq(JobSource.provider, source.provider),
          eq(JobSource.boardKeyHash, identityHash(source.boardKey)),
        ),
      )
      .for("update");
    if (row?.boardKey !== source.boardKey) {
      throw new IdentityMismatchError(
        `Job source ${source.provider} board key does not match its hash.`,
      );
    }
    if (row.enabled || row.claimToken !== null) {
      await tx
        .update(JobSource)
        .set({
          enabled: false,
          claimToken: null,
          leaseExpiresAt: null,
        })
        .where(eq(JobSource.id, row.id));
    }
    if (replacedBy) {
      const [replacement] = await tx
        .select({ baselineCompletedAt: JobSource.baselineCompletedAt })
        .from(JobSource)
        .where(
          and(
            eq(JobSource.provider, source.provider),
            eq(JobSource.boardKeyHash, identityHash(replacedBy)),
          ),
        );
      if (!replacement?.baselineCompletedAt) return;
    }
    await closeMissing(tx, row.id, new Date(), null);
  });
}

/**
 * Turns one source's snapshot into deduplicated jobs (#649). Cron-only: see
 * `@forge/api/job-board.server`. Throws on an incomplete snapshot or a DB
 * failure, leaving the baseline unset so the next run is still silent.
 *
 * Scheduled callers pass their claim so each write is fenced against a
 * worker that reclaimed the source. Runs of different sources may overlap.
 */
export async function ingestJobSnapshot(
  input: CareerJobSourceSnapshot,
  destinations: JobDestinations,
  claim?: JobSourceClaim,
): Promise<JobIngestResult> {
  const snapshot = snapshotEnvelopeSchema.parse(input);
  if (!snapshot.complete) {
    throw new Error(
      `Job source ${snapshot.source.provider}:${snapshot.source.boardKey} sent an incomplete snapshot.`,
    );
  }
  for (const [track, channel] of Object.entries(destinations)) {
    if (channel && !DISCORD_ID.test(channel)) {
      throw new Error(
        `Career ${track} channel "${channel}" is not a Discord ID.`,
      );
    }
  }

  const source = claim
    ? await db.transaction((tx) => lockClaim(tx, claim))
    : await findOrCreateSource(snapshot.source);
  if (
    source.provider !== snapshot.source.provider ||
    source.boardKey !== snapshot.source.boardKey
  ) {
    throw new IdentityMismatchError(
      "Snapshot does not match its source claim.",
    );
  }
  const context = {
    seenAt: snapshot.fetchedAt,
    baselined: source.baselineCompletedAt !== null,
    destinations,
    companyIds: await loadCompanyIds(),
    claim,
  };
  const result: JobIngestResult = {
    created: 0,
    updated: 0,
    rejected: {},
    deactivated: 0,
    baselined: false,
  };

  const reject = (reason: ListingRejection) => {
    result.rejected[reason] = (result.rejected[reason] ?? 0) + 1;
  };
  const cutoff = oldestPostedAt(snapshot.fetchedAt);
  const expired = new Map<string, Date>();
  const accepted: PreparedListing[] = [];
  for (const raw of snapshot.listings) {
    const parsed = careerJobListingSchema.safeParse(raw);
    // Before the other rules, which would leave a rolling source's copy open.
    if (parsed.data?.postedAt && parsed.data.postedAt < cutoff) {
      expired.set(parsed.data.externalId, parsed.data.postedAt);
      reject("too_old");
      continue;
    }
    // A rejected listing counts as unseen, so a full inventory closes its job.
    const prepared = parsed.success
      ? prepareListing(parsed.data, source)
      : { ok: false as const, reason: "invalid_listing" as const };
    if (prepared.ok) accepted.push(prepared.listing);
    else reject(prepared.reason);
  }
  // A list can repeat a job. A current date beats an old one, which beats none.
  for (const { externalId, postedAt } of accepted)
    if (postedAt) expired.delete(externalId);

  if (expired.size > 0) {
    // Apart from `closeMissing`, so each transaction locks its jobs in one pass.
    result.deactivated = await db.transaction(async (tx) => {
      if (claim) await lockClaim(tx, claim);
      return closeExpiredListings(tx, source.id, expired, snapshot.fetchedAt);
    });
  }
  for (const listing of accepted) {
    if (expired.has(listing.externalId)) {
      reject("too_old");
      continue;
    }
    if (await ingestListing(source.id, listing, context)) result.created++;
    else result.updated++;
  }

  return db.transaction(async (tx) => {
    if (claim) await lockClaim(tx, claim);
    const lossy = hasLossyCareerRowSkips(snapshot.skippedRows);
    if (snapshot.inventory === "full" && !lossy) {
      result.deactivated += await closeMissing(
        tx,
        source.id,
        snapshot.fetchedAt,
      );
    }

    // Only the run that actually sets the baseline reports it. A full inventory
    // that accepted nothing is far likelier a broken adapter than an empty
    // board, so it doesn't count: otherwise the corrected run would queue every
    // posting on the board for Discord.
    const now = new Date();
    const accepted = result.created + result.updated > 0;
    const [baselinedSource] =
      lossy || (snapshot.inventory === "full" && !accepted)
        ? []
        : await tx
            .update(JobSource)
            .set({ baselineCompletedAt: now, lastSuccessAt: now })
            .where(
              and(
                eq(JobSource.id, source.id),
                isNull(JobSource.baselineCompletedAt),
              ),
            )
            .returning({ id: JobSource.id });
    if (!baselinedSource) {
      await tx
        .update(JobSource)
        .set({ lastSuccessAt: now })
        .where(eq(JobSource.id, source.id));
    }
    result.baselined = Boolean(baselinedSource);
    return result;
  });
}
