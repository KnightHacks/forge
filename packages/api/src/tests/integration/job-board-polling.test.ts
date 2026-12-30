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
import type * as JobBoardSchema from "@forge/db/schemas/job-board";
import type { DisposableDatabase } from "@forge/db/testing";
import { eq, sql } from "@forge/db";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
} from "@forge/db/testing";

import type {
  claimDueJobSources as ClaimDueJobSources,
  completeJobSourcePoll as CompleteJobSourcePoll,
  failJobSourcePoll as FailJobSourcePoll,
  registerJobSourceCatalog as RegisterJobSourceCatalog,
} from "../../utils/job-board/polling";

describe.skipIf(!canRunDatabaseTests())(
  "job board source polling store",
  () => {
    let client: typeof db;
    let schema: typeof JobBoardSchema;
    let database: DisposableDatabase;
    let claim: typeof ClaimDueJobSources;
    let complete: typeof CompleteJobSourcePoll;
    let fail: typeof FailJobSourcePoll;
    let register: typeof RegisterJobSourceCatalog;

    beforeAll(async () => {
      database = await provisionDisposableDatabase("forge_job_polling");
      vi.stubEnv("DATABASE_URL", database.url);
      ({ db: client } = await import("@forge/db/client"));
      schema = await import("@forge/db/schemas/job-board");
      ({
        claimDueJobSources: claim,
        completeJobSourcePoll: complete,
        failJobSourcePoll: fail,
        registerJobSourceCatalog: register,
      } = await import("../../utils/job-board/polling"));
    }, 120_000);

    beforeEach(async () => {
      await client.execute(sql`TRUNCATE ${schema.JobSource} CASCADE`);
    });

    afterAll(async () => {
      await client.$client.end().catch(() => undefined);
      await database.drop();
    });

    it("bootstraps catalog rows without resetting persisted disablement", async () => {
      const catalog = [
        { provider: "test", boardKey: "one", label: "One" },
        { provider: "test", boardKey: "two", label: "Two" },
      ];
      await register(catalog);
      await client
        .update(schema.JobSource)
        .set({ enabled: false })
        .where(eq(schema.JobSource.boardKey, "two"));

      const [first, second] = catalog;
      if (!first || !second) throw new Error("Missing catalog fixtures.");
      // A label comes from the catalog, so a renamed one follows it.
      expect(await register([{ ...first, label: "Renamed" }, second])).toBe(0);
      const renamed = await client.select().from(schema.JobSource);
      expect(renamed.map((row) => row.label).sort()).toEqual([
        "Renamed",
        "Two",
      ]);
      expect(await register(catalog)).toBe(0);
      const rows = await client.select().from(schema.JobSource);
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.boardKey === "one")?.enabled).toBe(true);
      expect(rows.find((row) => row.boardKey === "two")?.enabled).toBe(false);
    });

    it("leases only enabled due sources and fences completion by claim token", async () => {
      const tick = Date.now() + 60_000;
      const dueBefore = new Date(tick);
      const claimedAt = new Date(tick + 20_000);
      const completedAt = new Date(tick + 40_000);
      await register([
        { provider: "test", boardKey: "one", label: "One" },
        { provider: "test", boardKey: "disabled", label: "Disabled" },
      ]);
      await client
        .update(schema.JobSource)
        .set({ enabled: false })
        .where(eq(schema.JobSource.boardKey, "disabled"));

      const claimed = await claim({ dueBefore, now: claimedAt });
      expect(claimed).toHaveLength(1);
      expect(claimed[0]).toMatchObject({
        boardKey: "one",
        enabled: true,
        lastAttemptAt: claimedAt,
      });
      expect(claimed[0]?.claimToken).toBeTruthy();
      expect(await claim({ dueBefore, now: claimedAt })).toHaveLength(0);

      const source = claimed[0];
      if (!source?.claimToken)
        throw new Error("Expected a claimed source token.");
      expect(
        await complete({
          id: source.id,
          claimToken: "00000000-0000-4000-8000-000000000001",
          pollIntervalSeconds: source.pollIntervalSeconds,
          dueBefore,
          now: completedAt,
        }),
      ).toBe(false);
      expect(
        await complete({
          id: source.id,
          claimToken: source.claimToken,
          pollIntervalSeconds: source.pollIntervalSeconds,
          dueBefore,
          now: completedAt,
        }),
      ).toBe(true);
      const [completed] = await client
        .select()
        .from(schema.JobSource)
        .where(eq(schema.JobSource.id, source.id));
      expect(completed?.lastSuccessAt).toEqual(completedAt);
      expect(completed?.nextPollAt).toEqual(new Date(tick + 895_000));
      expect(completed?.claimToken).toBeNull();
      const nextTick = new Date(tick + 898_000);
      expect(await claim({ dueBefore: nextTick, now: nextTick })).toHaveLength(
        1,
      );
    });

    it.each([
      [0, 895_000],
      [60, 895_000],
      [900, 920_000],
      [172_800, 172_820_000],
    ])(
      "records a source failure with a minimum retry delay of %s seconds",
      async (retryDelaySeconds, expectedOffset) => {
        const tick = Date.now() + 60_000;
        const dueBefore = new Date(tick);
        const failedAt = new Date(tick + 20_000);
        await register([{ provider: "test", boardKey: "one", label: "One" }]);
        const [source] = await claim({ dueBefore, now: dueBefore });
        if (!source?.claimToken)
          throw new Error("Expected a claimed source token.");

        expect(
          await fail({
            id: source.id,
            claimToken: source.claimToken,
            pollIntervalSeconds: source.pollIntervalSeconds,
            retryDelaySeconds,
            error: "Error: upstream unavailable",
            dueBefore,
            now: failedAt,
          }),
        ).toBe(true);
        const [failed] = await client
          .select()
          .from(schema.JobSource)
          .where(eq(schema.JobSource.id, source.id));
        expect(failed?.lastError).toBe("Error: upstream unavailable");
        const retryAt = new Date(tick + expectedOffset);
        expect(failed?.nextPollAt).toEqual(retryAt);
        expect(failed?.claimToken).toBeNull();
        const early = new Date(retryAt.getTime() - 1);
        expect(await claim({ dueBefore: early, now: early })).toHaveLength(0);
        expect(await claim({ dueBefore: retryAt, now: retryAt })).toHaveLength(
          1,
        );
      },
    );

    it("claims Workday separately without leasing the rest of its backlog", async () => {
      await register([
        { provider: "workday", boardKey: "one", label: "One" },
        { provider: "workday", boardKey: "two", label: "Two" },
        { provider: "github", boardKey: "three", label: "Three" },
      ]);
      const batch = await claim({ workday: "exclude" });
      expect(batch.map(({ provider }) => provider)).toEqual(["github"]);
      expect(await claim({ workday: "only", limit: 1 })).toHaveLength(1);
      const rows = await client.select().from(schema.JobSource);
      expect(
        rows.filter(
          ({ provider, claimToken }) => provider === "workday" && !claimToken,
        ),
      ).toHaveLength(1);
    });
  },
);
