import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { db } from "@forge/db/client";
import { eq, sql } from "@forge/db";
import { Job, JobObservation, JobSource } from "@forge/db/schemas/job-board";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
} from "@forge/db/testing";

import type { pollCareerSources as PollCareerSources } from "../career-sources/polling";
import type { JobSourceAdapter } from "../career-sources/types";
import { createJobSourceHttp } from "../career-sources/http";
import { makeSnapshot } from "../career-sources/mapping";

function source(boardKey: string, provider = "test") {
  return { provider, boardKey, label: boardKey };
}

function snapshot(board: ReturnType<typeof source>, externalId: string) {
  return makeSnapshot(
    board,
    [
      {
        externalId,
        companyLabel: "Acme",
        title: "Software Engineer Intern",
        applyUrl: `https://boards.greenhouse.io/acme/jobs/${externalId}`,
        locationTexts: ["Orlando, FL"],
        sourceUrl: "https://boards.greenhouse.io/acme",
        sourceData: {},
      },
    ],
    "full",
  );
}

function adapter(
  board: ReturnType<typeof source>,
  fetch: JobSourceAdapter["fetch"],
): JobSourceAdapter {
  return { id: `${board.provider}:${board.boardKey}`, source: board, fetch };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe.runIf(canRunDatabaseTests())(
  "career poll cycle against Postgres",
  () => {
    let cleanup = () => Promise.resolve();
    let client: typeof db;
    let poll: typeof PollCareerSources;
    const destinations = { internship: "123456789012345678" };

    beforeAll(async () => {
      const database = await provisionDisposableDatabase("forge_career_poll");
      cleanup = database.drop;
      vi.stubEnv("DATABASE_URL", database.url);
      ({ db: client } = await import("@forge/db/client"));
      cleanup = async () => {
        try {
          await client.$client.end();
        } finally {
          await database.drop();
        }
      };
      ({ pollCareerSources: poll } = await import("../career-sources/polling"));
    }, 120_000);

    beforeEach(async () => {
      await client.execute(sql`TRUNCATE ${Job}, ${JobSource} CASCADE`);
    });

    afterAll(async () => {
      try {
        await cleanup();
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("imports a silent first baseline while a Workday 429 defers the other boards", async () => {
      const healthy = source("healthy");
      const throttled = source("blocked", "workday");
      const waiting = source("waiting", "workday");
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(null, {
            status: 429,
            headers: { "Retry-After": "172800" },
          }),
        )
        .mockImplementation(() => Promise.resolve(new Response("{}")));
      const waitingFetch = vi.fn(() =>
        Promise.resolve(snapshot(waiting, "303")),
      );
      const workdayState = { resumeAt: 0 };
      const options = {
        adapters: [
          adapter(healthy, () => Promise.resolve(snapshot(healthy, "101"))),
          adapter(throttled, async (http) => {
            await http.postJson(
              "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/jobs",
              {},
            );
            return snapshot(throttled, "202");
          }),
          adapter(waiting, waitingFetch),
        ],
        destinations,
        http: createJobSourceHttp(fetcher),
        wait: () => Promise.resolve(),
        workdayState,
      };

      // Establish poll order independently of the catalog insert order.
      await client
        .insert(JobSource)
        .values({ ...throttled, enabled: true, nextPollAt: new Date(0) });
      const first = await poll(options);
      expect(first).toMatchObject({ claimed: 2, succeeded: 1, failed: 1 });
      expect(fetcher).toHaveBeenCalledOnce();
      expect(waitingFetch).not.toHaveBeenCalled();
      expect(await client.select().from(Job)).toMatchObject([
        { deliveryState: "suppressed" },
      ]);
      expect(await client.select().from(JobObservation)).toMatchObject([
        { externalId: "101" },
      ]);
      const [blocked] = await client
        .select()
        .from(JobSource)
        .where(eq(JobSource.boardKey, throttled.boardKey));
      expect(blocked).toMatchObject({
        baselineCompletedAt: null,
        claimToken: null,
      });
      if (!blocked?.lastAttemptAt)
        throw new Error("Expected a recorded Workday attempt.");
      expect(blocked.lastError).toContain("HTTP 429");
      expect(
        blocked.nextPollAt.getTime() - blocked.lastAttemptAt.getTime(),
      ).toBeGreaterThanOrEqual(172_800_000);
      expect(await poll(options)).toMatchObject({ claimed: 0 });

      // Advance eligibility without waiting for the cooldown or altering the DB clock.
      workdayState.resumeAt = 0;
      await client
        .update(JobSource)
        .set({ nextPollAt: new Date(0), lastAttemptAt: new Date(0) })
        .where(eq(JobSource.boardKey, throttled.boardKey));
      expect(await poll(options)).toMatchObject({ succeeded: 2, failed: 0 });
      const recovered = await client.select().from(JobSource);
      expect(recovered).toHaveLength(3);
      for (const row of recovered)
        expect(row.baselineCompletedAt).toBeInstanceOf(Date);
      const jobs = await client.select().from(Job);
      expect(jobs).toHaveLength(3);
      expect(jobs.map(({ deliveryState }) => deliveryState)).toEqual(
        Array(3).fill("suppressed"),
      );
    });

    it("keeps a replaced board's jobs open until its replacement imports", async () => {
      const old = source("old");
      const replacement = source("new");
      const options = { destinations, http: createJobSourceHttp() };
      const oldSnapshot = snapshot(old, "101");
      oldSnapshot.listings.push(...snapshot(old, "202").listings);
      await poll({
        ...options,
        adapters: [adapter(old, () => Promise.resolve(oldSnapshot))],
      });
      await client.update(Job).set({
        deliveryState: "pending",
        deliveryTrack: "internship",
        discordChannelId: destinations.internship,
      });

      const fetchNew = vi
        .fn<JobSourceAdapter["fetch"]>()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce({
          ...snapshot(replacement, "101"),
          skippedRows: { invalid_listing: 1 },
        })
        .mockResolvedValue(snapshot(replacement, "101"));
      const handoff = {
        ...options,
        adapters: [adapter(replacement, fetchNew)],
        retiredSources: [{ ...old, replacedBy: replacement.boardKey }],
      };
      const activeJobs = () =>
        client.select().from(Job).where(eq(Job.active, true));

      expect(await poll(handoff)).toMatchObject({ claimed: 1, failed: 1 });
      expect(await activeJobs()).toHaveLength(2);

      await client.update(JobSource).set({ nextPollAt: new Date(0) });
      expect(await poll(handoff)).toMatchObject({ claimed: 1, succeeded: 1 });
      // A partial import may have missed the other job, so it doesn't count.
      await poll(handoff);
      expect(await activeJobs()).toHaveLength(2);

      await client.update(JobSource).set({ nextPollAt: new Date(0) });
      expect(await poll(handoff)).toMatchObject({ claimed: 1, succeeded: 1 });
      expect(await activeJobs()).toHaveLength(2);

      // The job only the old board listed closes once the new one has run.
      await poll(handoff);
      expect(await activeJobs()).toMatchObject([{ deliveryState: "pending" }]);
    });

    it("retires a board while keeping jobs still seen on another board", async () => {
      const retired = source("retired");
      const remaining = source("remaining");
      const retiredSnapshot = snapshot(retired, "101");
      retiredSnapshot.listings.push(...snapshot(retired, "202").listings);
      const retiredFetch = vi.fn(() => Promise.resolve(retiredSnapshot));
      const remainingAdapter = adapter(remaining, () =>
        Promise.resolve(snapshot(remaining, "202")),
      );
      const options = { destinations, http: createJobSourceHttp() };
      expect(
        await poll({
          ...options,
          adapters: [adapter(retired, retiredFetch), remainingAdapter],
        }),
      ).toMatchObject({ succeeded: 2 });

      const retirement = {
        ...options,
        adapters: [remainingAdapter],
        retiredSources: [retired],
      };
      expect(await poll(retirement)).toMatchObject({ claimed: 0 });
      expect(await poll(retirement)).toMatchObject({ claimed: 0 });
      expect(retiredFetch).toHaveBeenCalledOnce();
      const sources = await client.select().from(JobSource);
      const retiredRow = sources.find(
        (row) => row.boardKey === retired.boardKey,
      );
      expect(retiredRow).toMatchObject({ enabled: false, claimToken: null });
      const observations = await client.select().from(JobObservation);
      expect(observations).toHaveLength(3);
      for (const observation of observations) {
        if (observation.sourceId === retiredRow?.id) {
          expect(observation.inactiveAt).toBeInstanceOf(Date);
        } else {
          expect(observation.inactiveAt).toBeNull();
        }
      }
      const jobs = await client.select().from(Job);
      expect(jobs).toHaveLength(2);
      expect(
        jobs.find((job) => job.identityKey === "ats:greenhouse:101")?.active,
      ).toBe(false);
      expect(
        jobs.find((job) => job.identityKey === "ats:greenhouse:202")?.active,
      ).toBe(true);
    });

    it("leaves a queued source unclaimed and rejects a snapshot from a worker that lost its lease", async () => {
      const board = source("slow");
      const queued = source("queued");
      await client
        .insert(JobSource)
        .values({ ...board, enabled: true, nextPollAt: new Date(0) });
      const started = deferred<void>();
      const release = deferred<ReturnType<typeof snapshot>>();
      const options = {
        destinations,
        http: createJobSourceHttp(),
        concurrency: 1,
      };
      const queuedAdapter = adapter(queued, () =>
        Promise.resolve(snapshot(queued, "404")),
      );
      const first = poll({
        ...options,
        adapters: [
          adapter(board, () => {
            started.resolve();
            return release.promise;
          }),
          queuedAdapter,
        ],
      });
      await Promise.race([started.promise, first]);
      try {
        const [waiting] = await client
          .select()
          .from(JobSource)
          .where(eq(JobSource.boardKey, queued.boardKey));
        expect(waiting).toMatchObject({
          claimToken: null,
          lastAttemptAt: null,
        });
        await client
          .update(JobSource)
          .set({ leaseExpiresAt: new Date(0) })
          .where(eq(JobSource.boardKey, board.boardKey));
        const replacement = await poll({
          ...options,
          adapters: [
            adapter(board, () => Promise.resolve(snapshot(board, "505"))),
            queuedAdapter,
          ],
        });
        expect(replacement).toMatchObject({ succeeded: 2, failed: 0 });
      } finally {
        release.resolve(snapshot(board, "606"));
        await first;
      }
      expect(await first).toMatchObject({ skipped: 1, failed: 0 });
      const jobs = await client.select().from(Job);
      expect(jobs).toHaveLength(2);
      expect(
        jobs.every(
          ({ active, deliveryState }) =>
            active && deliveryState === "suppressed",
        ),
      ).toBe(true);
      const observations = await client.select().from(JobObservation);
      expect(observations.map(({ externalId }) => externalId).sort()).toEqual([
        "404",
        "505",
      ]);
    });
  },
);
