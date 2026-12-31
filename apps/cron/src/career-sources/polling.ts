import type {
  JobDestinations,
  JobSourceCatalogEntry,
  JobSourceClaim,
  RetiredJobSourceEntry,
} from "@forge/api/job-board.server";
import type { CareerJobSourceSnapshot } from "@forge/validators";
import {
  claimDueJobSources,
  closeExpiredJobs,
  completeJobSourcePoll,
  failJobSourcePoll,
  ingestJobSnapshot,
  JobSourceLeaseLostError,
  registerJobSourceCatalog,
} from "@forge/api/job-board.server";
import { logger } from "@forge/utils";

import type { JobSourceAdapter, JobSourceHttp } from "./types";
import { JobSourceFetchError } from "./http";

interface PollingStore {
  register(
    sources: readonly JobSourceCatalogEntry[],
    retiredSources: readonly RetiredJobSourceEntry[],
  ): Promise<unknown>;
  claimDue(options: {
    workday: "only" | "exclude";
    dueBefore: Date;
  }): Promise<ClaimedSource[]>;
  ingest(
    snapshot: CareerJobSourceSnapshot,
    destinations: JobDestinations,
    claim: JobSourceClaim,
  ): Promise<unknown>;
  complete(input: {
    id: string;
    claimToken: string;
    pollIntervalSeconds: number;
    dueBefore: Date;
    now: Date;
  }): Promise<boolean>;
  fail(input: {
    id: string;
    claimToken: string;
    pollIntervalSeconds: number;
    dueBefore: Date;
    now: Date;
    retryDelaySeconds: number;
    error: string;
  }): Promise<boolean>;
  closeExpired(now: Date): Promise<number>;
}

interface ClaimedSource {
  id: string;
  provider: string;
  boardKey: string;
  claimToken: string | null;
  pollIntervalSeconds: number;
}

interface PollCareerSourcesOptions {
  adapters: readonly JobSourceAdapter[];
  retiredSources?: readonly RetiredJobSourceEntry[];
  destinations: JobDestinations;
  http: JobSourceHttp;
  store?: PollingStore;
  concurrency?: number;
  workdayState?: { resumeAt: number; running?: boolean };
  wait?: (milliseconds: number) => Promise<void>;
  now?: () => number;
}

const WORKDAY_BATCH_LIMIT = 10;
const WORKDAY_REQUEST_GAP_MS = 2_000;
const WORKDAY_DEFAULT_COOLDOWN_MS = 30 * 60_000;

const databaseStore: PollingStore = {
  register: registerJobSourceCatalog,
  claimDue: claimDueJobSources,
  ingest: ingestJobSnapshot,
  complete: completeJobSourcePoll,
  fail: failJobSourcePoll,
  closeExpired: closeExpiredJobs,
};

function errorMessage(error: unknown) {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

/** Register the code catalog, then poll each claimed source independently. */
export async function pollCareerSources({
  adapters,
  retiredSources = [],
  destinations,
  http,
  store = databaseStore,
  concurrency = 3,
  workdayState = { resumeAt: 0 },
  wait = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
  now = Date.now,
}: PollCareerSourcesOptions) {
  const adapterBySource = new Map(
    adapters.map((adapter) => [
      `${adapter.source.provider}\0${adapter.source.boardKey}`,
      adapter,
    ]),
  );
  if (adapterBySource.size !== adapters.length) {
    throw new Error("Career source adapters contain duplicate identities.");
  }
  if (!Number.isFinite(concurrency) || concurrency < 1) {
    throw new Error("Career source polling concurrency must be positive.");
  }

  await store.register(
    adapters.map((adapter) => adapter.source),
    retiredSources,
  );
  const dueBefore = new Date(now());
  let claimedCount = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;
  const failures: { sourceId: string; error: string }[] = [];
  const skippedRowsBySource: {
    sourceId: string;
    provider: string;
    boardKey: string;
    total: number;
    reasons: NonNullable<CareerJobSourceSnapshot["skippedRows"]>;
  }[] = [];

  async function pollSource(source: ClaimedSource) {
    if (!source.claimToken) {
      skipped += 1;
      return;
    }
    const adapter = adapterBySource.get(
      `${source.provider}\0${source.boardKey}`,
    );
    try {
      if (!adapter) {
        throw new Error(
          `No adapter registered for ${source.provider}:${source.boardKey}.`,
        );
      }
      const snapshot = await adapter.fetch(http);
      if (
        snapshot.source.provider !== source.provider ||
        snapshot.source.boardKey !== source.boardKey
      ) {
        throw new Error("Adapter returned a snapshot for a different source.");
      }
      await store.ingest(snapshot, destinations, {
        id: source.id,
        claimToken: source.claimToken,
      });
      if (snapshot.skippedRows) {
        const total = Object.values(snapshot.skippedRows).reduce(
          (sum, count) => sum + count,
          0,
        );
        if (total > 0) {
          skippedRowsBySource.push({
            sourceId: source.id,
            provider: source.provider,
            boardKey: source.boardKey,
            total,
            reasons: snapshot.skippedRows,
          });
        }
      }
      const completed = await store.complete({
        id: source.id,
        claimToken: source.claimToken,
        pollIntervalSeconds: source.pollIntervalSeconds,
        dueBefore,
        now: new Date(now()),
      });
      if (completed) succeeded += 1;
      else skipped += 1;
    } catch (error) {
      if (error instanceof JobSourceLeaseLostError) {
        skipped += 1;
        return;
      }
      failed += 1;
      const message = errorMessage(error);
      failures.push({ sourceId: source.id, error: message });
      const retryAfterMs =
        error instanceof JobSourceFetchError ? error.retryAfterMs : undefined;
      const workdayThrottled =
        source.provider === "workday" &&
        error instanceof JobSourceFetchError &&
        error.status === 429;
      const delayMs = workdayThrottled
        ? Math.max(
            WORKDAY_REQUEST_GAP_MS,
            retryAfterMs ?? WORKDAY_DEFAULT_COOLDOWN_MS,
          )
        : (retryAfterMs ?? 0);
      const failedAt = now();
      if (workdayThrottled) workdayState.resumeAt = failedAt + delayMs;
      try {
        await store.fail({
          id: source.id,
          claimToken: source.claimToken,
          pollIntervalSeconds: source.pollIntervalSeconds,
          dueBefore,
          now: new Date(failedAt),
          retryDelaySeconds: Math.ceil(delayMs / 1_000),
          error: message,
        });
      } catch (recordError) {
        const name =
          recordError instanceof Error ? recordError.name : "Unknown error";
        logger.error(
          `Could not record Career poll failure for ${source.id} (${name}).`,
        );
      }
      return workdayThrottled;
    }
  }

  async function work() {
    for (;;) {
      const [source] = await store.claimDue({ workday: "exclude", dueBefore });
      if (!source) return;
      claimedCount += 1;
      await pollSource(source);
    }
  }

  async function pollWorkday() {
    if (workdayState.running || workdayState.resumeAt > now()) return;
    workdayState.running = true;
    try {
      for (let i = 0; i < WORKDAY_BATCH_LIMIT; i++) {
        // Claim only the board we're about to fetch so a 429 leaves the rest due.
        const [source] = await store.claimDue({ workday: "only", dueBefore });
        if (!source) return;
        claimedCount += 1;
        if (await pollSource(source)) return;
        if (i + 1 < WORKDAY_BATCH_LIMIT) await wait(WORKDAY_REQUEST_GAP_MS);
      }
    } finally {
      workdayState.running = false;
    }
  }

  const workerCount = Math.floor(concurrency);
  await Promise.all([
    ...Array.from({ length: workerCount }, () => work()),
    pollWorkday(),
  ]);
  // Catches copies that aged out without being listed again.
  const expired = await store.closeExpired(new Date(now()));
  return {
    claimed: claimedCount,
    succeeded,
    failed,
    skipped,
    expired,
    failures,
    skippedRowsBySource,
    ...(workdayState.resumeAt > now()
      ? { workdayResumeAt: new Date(workdayState.resumeAt).toISOString() }
      : {}),
  };
}
