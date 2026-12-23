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

      expect(await register(catalog)).toBe(0);
      const rows = await client.select().from(schema.JobSource);
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.boardKey === "one")?.enabled).toBe(true);
      expect(rows.find((row) => row.boardKey === "two")?.enabled).toBe(false);
    });

    it("leases only enabled due sources and fences completion by claim token", async () => {
      const now = new Date(Date.now() + 60_000);
      await register([
        { provider: "test", boardKey: "one", label: "One" },
        { provider: "test", boardKey: "disabled", label: "Disabled" },
      ]);
      await client
        .update(schema.JobSource)
        .set({ enabled: false })
        .where(eq(schema.JobSource.boardKey, "disabled"));

      const claimed = await claim({ now });
      expect(claimed).toHaveLength(1);
      expect(claimed[0]).toMatchObject({
        boardKey: "one",
        enabled: true,
        lastAttemptAt: now,
      });
      expect(claimed[0]?.claimToken).toBeTruthy();
      expect(await claim({ now })).toHaveLength(0);

      const source = claimed[0];
      if (!source?.claimToken)
        throw new Error("Expected a claimed source token.");
      expect(
        await complete({
          id: source.id,
          claimToken: "00000000-0000-4000-8000-000000000001",
          pollIntervalSeconds: source.pollIntervalSeconds,
          now,
        }),
      ).toBe(false);
      expect(
        await complete({
          id: source.id,
          claimToken: source.claimToken,
          pollIntervalSeconds: source.pollIntervalSeconds,
          now,
        }),
      ).toBe(true);
      const [completed] = await client
        .select()
        .from(schema.JobSource)
        .where(eq(schema.JobSource.id, source.id));
      expect(completed?.lastSuccessAt).toEqual(now);
      expect(completed?.nextPollAt).toEqual(new Date(now.getTime() + 900_000));
      expect(completed?.claimToken).toBeNull();
    });

    it("records a source failure and schedules a retry", async () => {
      const now = new Date(Date.now() + 60_000);
      await register([{ provider: "test", boardKey: "one", label: "One" }]);
      const [source] = await claim({ now });
      if (!source?.claimToken)
        throw new Error("Expected a claimed source token.");

      expect(
        await fail({
          id: source.id,
          claimToken: source.claimToken,
          pollIntervalSeconds: source.pollIntervalSeconds,
          error: "Error: upstream unavailable",
          now,
        }),
      ).toBe(true);
      const [failed] = await client
        .select()
        .from(schema.JobSource)
        .where(eq(schema.JobSource.id, source.id));
      expect(failed?.lastError).toBe("Error: upstream unavailable");
      expect(failed?.nextPollAt).toEqual(new Date(now.getTime() + 900_000));
      expect(failed?.claimToken).toBeNull();
    });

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
