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
import type * as KnightHacksSchema from "@forge/db/schemas/knight-hacks";
import type { DisposableDatabase } from "@forge/db/testing";
import type {
  CareerJobListing,
  CareerJobSourceSnapshot,
} from "@forge/validators";
import { desc, sql } from "@forge/db";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
} from "@forge/db/testing";

import type { closeExpiredJobs as CloseExpiredJobs } from "../../utils/job-board/closing";
import type { ingestJobSnapshot as IngestJobSnapshot } from "../../utils/job-board/ingest";

const INTERN_CHANNEL = "123456789012345678";

function listing(overrides: Partial<CareerJobListing> = {}): CareerJobListing {
  return {
    externalId: "row-1",
    companyLabel: "Acme",
    title: "Software Engineer Intern",
    applyUrl: "https://boards.greenhouse.io/acme/jobs/123",
    locationTexts: ["Orlando, FL"],
    sourceUrl: "https://github.com/simplify/internships",
    sourceData: {},
    ...overrides,
  };
}

function snapshot(
  listings: CareerJobListing[],
  overrides: Partial<CareerJobSourceSnapshot> = {},
): CareerJobSourceSnapshot {
  return {
    source: {
      provider: "github",
      boardKey: "simplify/internships",
      label: "Simplify",
    },
    fetchedAt: new Date(),
    complete: true,
    inventory: "rolling",
    listings,
    ...overrides,
  };
}

const greenhouse = { provider: "greenhouse", boardKey: "acme", label: "Acme" };
/** A second board that lists the same postings as `greenhouse`. */
const other = { provider: "greenhouse", boardKey: "acme-2", label: "Acme" };

describe.skipIf(!canRunDatabaseTests())("job board ingestion", () => {
  let client: typeof db;
  let schema: typeof JobBoardSchema;
  let Company: typeof KnightHacksSchema.Company;
  let database: DisposableDatabase;
  let ingest: typeof IngestJobSnapshot;
  let closeExpired: typeof CloseExpiredJobs;

  /** Runs a snapshot at a later instant than the previous one. */
  let clock = Date.UTC(2026, 10, 1);
  const run = (
    value: CareerJobSourceSnapshot,
    destinations: Parameters<typeof IngestJobSnapshot>[1] = {},
  ) =>
    ingest({ ...value, fetchedAt: new Date((clock += 60_000)) }, destinations);

  const jobs = () => client.select().from(schema.Job);
  const observations = () => client.select().from(schema.JobObservation);
  const board = (listings: CareerJobListing[]) =>
    snapshot(listings, { source: greenhouse, inventory: "full" });
  /** A full-inventory run of `source` at `minutes` past the clock, in any order. */
  const full = (
    source: typeof greenhouse,
    listings: CareerJobListing[],
    minutes: number,
  ) =>
    ingest(
      {
        ...snapshot(listings, { source, inventory: "full" }),
        fetchedAt: new Date(clock + minutes * 60_000),
      },
      {},
    );

  beforeAll(async () => {
    database = await provisionDisposableDatabase("forge_job_ingest");
    vi.stubEnv("DATABASE_URL", database.url);
    ({ db: client } = await import("@forge/db/client"));
    schema = await import("@forge/db/schemas/job-board");
    ({ Company } = await import("@forge/db/schemas/knight-hacks"));
    ({ closeExpiredJobs: closeExpired } =
      await import("../../utils/job-board/closing"));
    ({ ingestJobSnapshot: ingest } =
      await import("../../utils/job-board/ingest"));
  }, 120_000);

  beforeEach(async () => {
    await client.execute(
      sql`TRUNCATE ${schema.JobLocation}, ${schema.JobObservation}, ${schema.Job}, ${schema.JobSource}, ${Company} CASCADE`,
    );
  });

  afterAll(async () => {
    await client.$client.end().catch(() => undefined);
    await database.drop();
  });

  it("fills a missing posted date from a fresh sighting without duplicating the job", async () => {
    await run(board([listing()]));
    expect(await jobs()).toMatchObject([{ postedAt: null }]);
    expect(await observations()).toMatchObject([{ postedAt: null }]);
    const postedAt = new Date("2026-10-30T14:00:00Z");
    await run(board([listing({ postedAt })]));
    expect(await jobs()).toMatchObject([{ postedAt }]);
    expect(await observations()).toMatchObject([{ postedAt }]);
    await run(board([listing()]));
    expect(await jobs()).toMatchObject([{ postedAt }]);
  });

  it("keeps unseen jobs active and defers the baseline when adapter rows are lost", async () => {
    const otherJob = listing({
      externalId: "row-2",
      title: "Data Engineer Intern",
      applyUrl: "https://boards.greenhouse.io/acme/jobs/456",
    });
    const first = await run({
      ...board([listing(), otherJob]),
      skippedRows: { invalid_listing: 1 },
    });
    expect(first).toMatchObject({ created: 2, baselined: false });
    expect(await client.select().from(schema.JobSource)).toMatchObject([
      { baselineCompletedAt: null },
    ]);
    const partial = await run({
      ...board([listing({ title: "Updated Software Engineer Intern" })]),
      skippedRows: { malformed_width: 1 },
    });
    expect(partial).toMatchObject({
      updated: 1,
      deactivated: 0,
      baselined: false,
    });
    expect(await jobs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Updated Software Engineer Intern",
          active: true,
        }),
        expect.objectContaining({ title: otherJob.title, active: true }),
      ]),
    );
    const clean = await run({
      ...board([listing({ title: "Updated Software Engineer Intern" })]),
      skippedRows: { closed: 1, editorial_note: 1 },
    });
    expect(clean).toMatchObject({ deactivated: 1, baselined: true });
  });

  it("TC-011 keeps a new source's first run silent and records the baseline", async () => {
    const result = await run(snapshot([listing()]), {
      internship: INTERN_CHANNEL,
    });
    expect(result).toMatchObject({ created: 1, baselined: true });

    const [job] = await jobs();
    expect(job).toMatchObject({
      deliveryState: "suppressed",
      track: "internship",
      category: "swe",
      companyKey: "acme",
      identityKey: "ats:greenhouse:123",
    });
    const [source] = await client.select().from(schema.JobSource);
    expect(source?.baselineCompletedAt).not.toBeNull();
    const [location] = await client.select().from(schema.JobLocation);
    expect(location).toMatchObject({
      kind: "city",
      cityKey: "12-53000",
      state: "FL",
    });
  });

  it("does not baseline a full source on a first run that accepted nothing", async () => {
    const destinations = { internship: INTERN_CHANNEL };
    const empty = await run(board([]), destinations);
    const rejected = await run(
      board([listing({ title: "Senior Software Engineer" })]),
      destinations,
    );
    expect([empty.baselined, rejected.baselined]).toEqual([false, false]);
    const [source] = await client.select().from(schema.JobSource);
    expect(source?.baselineCompletedAt).toBeNull();
    expect(source?.lastSuccessAt).not.toBeNull();

    // The corrected run becomes the silent baseline instead of flooding Discord.
    const corrected = await run(board([listing()]), destinations);
    expect(corrected.baselined).toBe(true);
    expect((await jobs())[0]).toMatchObject({ deliveryState: "suppressed" });
  });

  it("TC-012/TC-013 queues new jobs after the baseline only when the track has a channel", async () => {
    await run(snapshot([]));
    await run(
      snapshot([
        listing({ externalId: "a" }),
        listing({
          externalId: "b",
          track: "new_grad",
          applyUrl: "https://acme.com/jobs/ng",
          title: "Software Engineer, New Grad",
        }),
      ]),
      { internship: INTERN_CHANNEL, new_grad: null },
    );

    const byTrack = Object.fromEntries(
      (await jobs()).map((job) => [job.track, job]),
    );
    expect(byTrack.internship).toMatchObject({
      deliveryState: "pending",
      deliveryTrack: "internship",
      discordChannelId: INTERN_CHANNEL,
    });
    expect(byTrack.new_grad).toMatchObject({ deliveryState: "suppressed" });
  });

  it("TC-009 merges the same job seen from two sources", async () => {
    // Different URLs: only the Greenhouse job ID links them.
    await run(
      snapshot([listing({ applyUrl: "https://acme.com/careers?gh_jid=123" })]),
    );
    await run(
      snapshot(
        [
          listing({
            externalId: "gh-123",
            sourceUrl: "https://boards.greenhouse.io/acme",
          }),
        ],
        {
          source: greenhouse,
          inventory: "full",
        },
      ),
    );

    expect(await jobs()).toHaveLength(1);
    expect((await jobs())[0]?.identityKey).toBe("ats:greenhouse:123");
    expect(await client.select().from(schema.JobObservation)).toHaveLength(2);
  });

  it("merges two feeds that link one requisition differently", async () => {
    await run(
      snapshot([
        listing({
          applyUrl: "https://www.amazon.jobs/en/jobs/42/software-intern",
        }),
      ]),
    );
    await run(snapshot([], { source: other }));
    await run(
      snapshot(
        [
          listing({
            externalId: "b",
            applyUrl: "https://www.amazon.jobs/jobs/42",
          }),
        ],
        { source: other },
      ),
      { internship: INTERN_CHANNEL },
    );
    expect(await jobs()).toHaveLength(1);
    expect((await jobs())[0]?.deliveryState).toBe("suppressed");
  });

  it.each([
    ["the same company label", "Amazon"],
    ["another company label", "Amazon Web Services"],
  ])(
    "recognizes a closed job saved before its link's ID was read, under %s",
    async (_name, companyLabel) => {
      const applyUrl = "https://www.amazon.jobs/en/jobs/42/software-intern";
      await run(snapshot([listing({ applyUrl, companyLabel })]));
      await run(snapshot([], { source: other }));
      // As when a release retires the board that listed it.
      await client.update(schema.Job).set({
        identityKey: `url:${applyUrl}`,
        active: false,
        inactiveAt: new Date(0),
      });

      // "4" is part of the saved ID but a different requisition.
      const relisted = (id: string) =>
        listing({
          externalId: id,
          companyLabel: "Amazon",
          applyUrl: `https://www.amazon.jobs/jobs/${id}`,
        });
      await run(snapshot([relisted("42"), relisted("4")], { source: other }), {
        internship: INTERN_CHANNEL,
      });

      const stored = await jobs();
      expect(stored).toHaveLength(2);
      const known = stored.find((job) => job.identityKey === `url:${applyUrl}`);
      expect(known).toMatchObject({
        active: true,
        deliveryState: "suppressed",
      });
    },
  );

  it("keeps the place inside a repaired location the source no longer sends", async () => {
    await run(snapshot([listing({ locationTexts: ["Austin, TX"] })]));
    await client.update(schema.JobLocation).set({
      sourceText: "4 locationsAustin, TX",
      kind: "state",
      cityKey: null,
    });

    await run(snapshot([listing({ locationTexts: [] })]));

    expect(await client.select().from(schema.JobLocation)).toMatchObject([
      { sourceText: "Austin, TX", state: "TX" },
    ]);
  });

  it("repairs a company name and locations saved under older rules", async () => {
    await run(snapshot([listing({ locationTexts: ["LA", "Austin, TX"] })]));
    const [job] = await jobs();
    if (!job) throw new Error("Missing job.");
    await client.update(schema.Job).set({ companyLabel: "🔥 Acme" });
    await client
      .update(schema.JobLocation)
      .set({ kind: "state", cityKey: null, state: "LA" })
      .where(sql`${schema.JobLocation.sourceText} = 'LA'`);
    await client.insert(schema.JobLocation).values([
      {
        jobId: job.id,
        sourceText: "4 locationsAustin, TX",
        kind: "state",
        state: "TX",
      },
      { jobId: job.id, sourceText: "Tokyo", kind: "unknown" },
    ]);

    await run(snapshot([listing({ locationTexts: ["LA", "Austin, TX"] })]));

    expect((await jobs())[0]?.companyLabel).toBe("Acme");
    const locations = await client.select().from(schema.JobLocation);
    expect(
      locations
        .map(({ sourceText, kind, state }) => [sourceText, kind, state])
        .sort(),
    ).toEqual([
      ["Austin, TX", "city", "TX"],
      ["LA", "city", "CA"],
    ]);
  });

  it("TC-010 is idempotent for an unchanged source", async () => {
    // With a channel, so a baseline job that started queueing would show up.
    const destinations = { internship: INTERN_CHANNEL };
    await run(snapshot([listing()]), destinations);
    const [before] = await jobs();
    const result = await run(snapshot([listing()]), destinations);
    const [after] = await jobs();

    expect(result).toMatchObject({ created: 0, updated: 1, baselined: false });
    expect(after?.lastSeenAt.getTime()).toBeGreaterThan(
      before?.lastSeenAt.getTime() ?? 0,
    );
    expect({ ...after, lastSeenAt: null }).toEqual({
      ...before,
      lastSeenAt: null,
    });
    expect(await client.select().from(schema.JobLocation)).toHaveLength(1);
  });

  it("TC-014/TC-016 closes jobs missing from a full inventory and reopens them silently", async () => {
    const destinations = { internship: INTERN_CHANNEL };
    // An empty full run doesn't baseline; an empty rolling run still does.
    await run(snapshot([], { source: greenhouse }));
    await run(board([listing()]), destinations);
    expect((await jobs())[0]).toMatchObject({ deliveryState: "pending" });
    // #654 posts it: the receipt must survive closing and reopening.
    const receipt = {
      deliveryState: "sent" as const,
      discordMessageId: "223456789012345678",
      deliveredAt: new Date(Date.UTC(2026, 10, 2)),
    };
    await client.update(schema.Job).set(receipt);

    const closed = await run(board([]));
    expect(closed.deactivated).toBe(1);
    expect((await jobs())[0]?.active).toBe(false);
    expect((await jobs())[0]?.inactiveAt).not.toBeNull();
    expect((await observations())[0]?.inactiveAt).not.toBeNull();

    await run(board([listing()]), destinations);
    expect((await jobs())[0]).toMatchObject({
      active: true,
      inactiveAt: null,
      ...receipt,
    });
    expect((await observations())[0]?.inactiveAt).toBeNull();

    // Reopened observations can close again.
    expect((await run(board([]))).deactivated).toBe(1);
  });

  it("does not let a stale snapshot reopen a job a newer run closed", async () => {
    await run(board([listing()]));
    const stale = new Date(clock + 30_000);
    await run(board([]));
    await ingest({ ...board([listing()]), fetchedAt: stale }, {});
    expect((await jobs())[0]?.active).toBe(false);
    expect((await observations())[0]?.inactiveAt).not.toBeNull();
  });

  it("does not let a stale snapshot replace newer details", async () => {
    await run(snapshot([listing({ title: "Old Software Engineer Intern" })]));
    const stale = new Date(clock + 30_000);
    await run(snapshot([listing({ title: "New Software Engineer Intern" })]));
    await ingest(
      {
        ...snapshot([listing({ title: "Stale Software Engineer Intern" })]),
        fetchedAt: stale,
      },
      {},
    );
    expect((await jobs())[0]?.title).toBe("New Software Engineer Intern");
  });

  it("keeps a job closed when a replay leaves its observation closed", async () => {
    await full(greenhouse, [listing({ externalId: "a" })], 10);
    await full(other, [listing({ externalId: "b" })], 10);
    expect(await jobs()).toHaveLength(1); // A and B are the same job.
    await full(other, [], 40); // B closes its observation at t40.
    await full(greenhouse, [], 20); // A's delayed t20 run closes the last one.
    expect((await jobs())[0]?.active).toBe(false);

    // A replay of B's t30 listing leaves B's observation closed (t40).
    await full(other, [listing({ externalId: "b" })], 30);
    expect((await jobs())[0]?.active).toBe(false);

    // A fresh B sighting after t40 reopens both.
    await full(other, [listing({ externalId: "b" })], 50);
    expect((await jobs())[0]?.active).toBe(true);
    const observationB = (await observations()).find(
      (row) => row.externalId === "b",
    );
    expect(observationB?.inactiveAt).toBeNull();
  });

  it("TC-037 keeps a job closed when a stale sighting reopens only its observation", async () => {
    await full(greenhouse, [listing({ externalId: "a" })], 5);
    await full(other, [listing({ externalId: "b" })], 5);
    await full(other, [], 10); // B's observation closes at t10.
    await full(greenhouse, [], 40); // A closes the job at t40.
    // B's delayed t30 run reopens B's observation (closed at t10), but the
    // job was closed later, at t40, so it stays closed.
    await full(other, [listing({ externalId: "b" })], 30);
    expect((await jobs())[0]?.active).toBe(false);
    const reopened = (await observations()).find(
      (row) => row.externalId === "b",
    );
    expect(reopened?.inactiveAt).toBeNull();
  });

  it("TC-038 closes a job once when two sources drop it at the same time", async () => {
    const both = (listings: CareerJobListing[]) =>
      Promise.all([
        run(snapshot(listings, { source: greenhouse, inventory: "full" })),
        run(snapshot(listings, { source: other, inventory: "full" })),
      ]);
    // Repeat so the two closes overlap at least once.
    for (let round = 0; round < 5; round++) {
      await both([listing()]);
      expect((await jobs())[0]?.active).toBe(true);
      const results = await both([]);
      expect((await jobs())[0]?.active).toBe(false);
      expect(results[0].deactivated + results[1].deactivated).toBe(1);
    }
  });

  it("keeps newer observation metadata when an older snapshot replays", async () => {
    const sighting = (row: string, day: number) =>
      listing({
        sourceData: { row },
        sourceUrl: `https://github.com/simplify/internships#${row}`,
        postedAt: new Date(Date.UTC(2026, 9, day, 15)),
      });
    await run(snapshot([sighting("old", 1)]));
    const stale = new Date(clock + 30_000);
    await run(snapshot([sighting("new", 3)]));
    await ingest({ ...snapshot([sighting("stale", 2)]), fetchedAt: stale }, {});
    expect((await observations())[0]).toMatchObject({
      sourceData: { row: "new" },
      sourceUrl: "https://github.com/simplify/internships#new",
      postedAt: new Date(Date.UTC(2026, 9, 3, 15)),
    });
  });

  it("links an existing job by its own company key, not a later label", async () => {
    await run(snapshot([listing()]));
    await client.insert(Company).values({
      displayName: "Beta",
      normalizedDisplayName: "beta",
      aliases: [],
      reviewState: "approved",
    });
    await run(snapshot([listing({ companyLabel: "Beta" })]));
    expect((await jobs())[0]).toMatchObject({
      companyKey: "acme",
      companyId: null,
    });

    // Once Acme itself is approved, the next sighting links the job.
    const [acme] = await client
      .insert(Company)
      .values({
        displayName: "Acme",
        normalizedDisplayName: "acme",
        aliases: [],
        reviewState: "approved",
      })
      .returning();
    await run(snapshot([listing({ companyLabel: "Beta" })]));
    expect((await jobs())[0]?.companyId).toBe(acme?.id);
  });

  it("reports the baseline from only one of two concurrent first runs", async () => {
    const results = await Promise.all([
      run(snapshot([listing()])),
      run(snapshot([listing({ externalId: "row-2" })])),
    ]);
    expect(results.filter((result) => result.baselined)).toHaveLength(1);
  });

  it("keeps stored details when a sparser feed sees the job again", async () => {
    await run(
      board([
        listing({
          description: "Build compilers.",
          compensation: "$40/hr",
          postedAt: new Date(Date.UTC(2026, 9, 1, 15)),
        }),
      ]),
    );
    await run(snapshot([listing()]));
    expect((await jobs())[0]).toMatchObject({
      description: "Build compilers.",
      compensation: "$40/hr",
      postedAt: new Date(Date.UTC(2026, 9, 1, 15)),
    });
  });

  it("keeps separate jobs that share a careers landing page", async () => {
    const landing = "https://acme.com/careers";
    await run(
      snapshot([
        listing({ externalId: "1", applyUrl: landing }),
        listing({ externalId: "2", applyUrl: landing, title: "Data Intern" }),
      ]),
    );
    expect(await jobs()).toHaveLength(2);
  });

  it("closes a job whose listing no longer qualifies on a full inventory", async () => {
    await run(board([listing()]));
    const result = await run(
      board([listing({ title: "Senior Software Engineer" })]),
    );
    expect(result).toMatchObject({
      deactivated: 1,
      rejected: { not_student_role: 1 },
    });
    expect((await jobs())[0]?.active).toBe(false);
  });

  describe("CAREER-002-S9 the 365-day limit", () => {
    const daysAgo = (days: number) => new Date(clock - days * 86_400_000);
    const sweep = () => closeExpired(new Date((clock += 60_000)));

    it("skips a new listing past the limit and keeps one without a date", async () => {
      const result = await run(
        snapshot([
          listing({ postedAt: daysAgo(366) }),
          listing({
            externalId: "row-2",
            applyUrl: "https://boards.greenhouse.io/acme/jobs/456",
          }),
        ]),
      );
      expect(result).toMatchObject({ created: 1, rejected: { too_old: 1 } });
      expect(await jobs()).toMatchObject([{ active: true, postedAt: null }]);
    });

    it("picks one date before importing when a list repeats a job", async () => {
      const old = listing({ postedAt: daysAgo(400) });
      const postedAt = daysAgo(10);
      // An old date beats none, so Discord never gets the job.
      for (const rows of [
        [old, listing()],
        [listing(), old],
      ]) {
        expect(await run(snapshot(rows))).toMatchObject({
          created: 0,
          rejected: { too_old: 2 },
        });
      }
      for (const rows of [
        [old, listing({ postedAt })],
        [listing({ postedAt }), old],
      ]) {
        await run(snapshot(rows));
        expect(await jobs()).toMatchObject([{ active: true, postedAt }]);
      }
    });

    it.each([
      ["another date", 200],
      ["no date", null],
    ])(
      "drops a withdrawn copy's date when the one left has %s",
      async (_, age) => {
        const postedAt = age ? daysAgo(age) : undefined;
        await run(snapshot([listing({ postedAt })], { source: other }));
        await run(board([listing({ postedAt: daysAgo(10) })]));
        await run(board([]));
        expect(await jobs()).toMatchObject([
          { active: true, postedAt: postedAt ?? null },
        ]);
      },
    );

    it("closes saved jobs when a full source dates them past the limit", async () => {
      const second = {
        externalId: "row-2",
        applyUrl: "https://boards.greenhouse.io/acme/jobs/456",
      };
      const [first, older] = [daysAgo(366), daysAgo(900)];
      await run(board([listing(), listing(second)]));
      const result = await run(
        board([
          listing({ postedAt: first }),
          listing({ ...second, postedAt: older }),
        ]),
      );
      expect(result.deactivated).toBe(2);
      expect((await jobs()).map((job) => job.active)).toEqual([false, false]);
      // Each copy keeps its own date.
      const copies = await client
        .select()
        .from(schema.JobObservation)
        .orderBy(desc(schema.JobObservation.postedAt));
      expect(copies).toMatchObject([
        { postedAt: first },
        { externalId: "row-2", postedAt: older },
      ]);
    });

    it("closes a saved rolling job until the source gives it a newer date", async () => {
      await run(snapshot([listing()]));
      const stale = new Date(clock + 30_000);
      // Closed in the same run, so Discord can't post it first. The foreign
      // location alone would reject it, but not close it.
      const result = await run(
        snapshot([
          listing({ postedAt: daysAgo(366), locationTexts: ["London, UK"] }),
        ]),
      );
      expect(result.deactivated).toBe(1);
      expect(await jobs()).toMatchObject([{ active: false }]);

      // Neither an older fetch nor losing the date again makes it current.
      await ingest(
        {
          ...snapshot([listing({ postedAt: daysAgo(5) })]),
          fetchedAt: stale,
        },
        {},
      );
      await run(snapshot([listing()]));
      expect(await jobs()).toMatchObject([{ active: false }]);

      const postedAt = daysAgo(1);
      await run(snapshot([listing({ postedAt })]));
      expect(await sweep()).toBe(0);
      expect(await jobs()).toMatchObject([{ active: true, postedAt }]);
    });

    it("closes saved copies that age past the limit without another sighting", async () => {
      await run(snapshot([listing({ postedAt: daysAgo(364) })]));
      expect(await sweep()).toBe(0);
      clock += 2 * 86_400_000;
      expect(await sweep()).toBe(1);
      expect(await jobs()).toMatchObject([{ active: false }]);
    });

    it("CAREER-002-S10 keeps the job, title and date of a copy that still counts", async () => {
      const current = daysAgo(200);
      const from = (source: typeof greenhouse, value: CareerJobListing) =>
        run(snapshot([value], { source }));
      await from(other, listing({ postedAt: current }));
      await from(greenhouse, listing({ postedAt: daysAgo(10) }));
      await from(greenhouse, listing({ postedAt: daysAgo(400) }));
      // The expired copy comes back without a date and with another title.
      await from(greenhouse, listing({ title: "Expired Data Intern" }));

      expect(await jobs()).toMatchObject([
        { active: true, postedAt: current, title: listing().title },
      ]);
      const open = (await observations()).filter((row) => !row.inactiveAt);
      expect(open).toMatchObject([{ postedAt: current }]);
    });

    it("ignores an undated copy that aged out before the sweep closed it", async () => {
      const from = (source: typeof greenhouse, value: CareerJobListing) =>
        run(snapshot([value], { source }));
      await from(greenhouse, listing({ postedAt: daysAgo(364) }));
      const current = daysAgo(200);
      await from(other, listing({ postedAt: current }));
      clock += 2 * 86_400_000;
      await from(greenhouse, listing({ title: "Expired Data Intern" }));

      const kept = { active: true, postedAt: current, title: listing().title };
      expect(await jobs()).toMatchObject([kept]);
      expect(await sweep()).toBe(0);
      expect(await jobs()).toMatchObject([kept]);
    });

    it("reopens a job for a current copy fetched just before the other expired", async () => {
      const from = (value: CareerJobListing) =>
        run(snapshot([value], { source: greenhouse }));
      await from(listing({ title: "Old Intern", postedAt: daysAgo(10) }));
      const fetchedAt = new Date(clock + 30_000);
      await from(listing({ postedAt: daysAgo(400) }));
      // Later sightings of the closed copy don't count for the job.
      await from(listing({ locationTexts: ["Miami, FL"] }));
      expect(await jobs()).toMatchObject([{ active: false }]);

      await ingest(
        { ...snapshot([listing()], { source: other }), fetchedAt },
        {},
      );
      expect(await jobs()).toMatchObject([
        { active: true, postedAt: null, title: listing().title },
      ]);
      expect(await client.select().from(schema.JobLocation)).toHaveLength(1);
    });
  });

  it("TC-015 never closes jobs missing from a rolling feed", async () => {
    await run(snapshot([listing()]));
    const result = await run(snapshot([]));
    expect(result.deactivated).toBe(0);
    expect((await jobs())[0]).toMatchObject({ active: true });
  });

  it("keeps a job open while another source still lists it", async () => {
    await run(snapshot([listing()]));
    await run(
      snapshot([listing({ externalId: "gh" })], {
        source: greenhouse,
        inventory: "full",
      }),
    );
    await run(snapshot([], { source: greenhouse, inventory: "full" }));
    expect((await jobs())[0]).toMatchObject({ active: true });
  });

  it("TC-017/TC-018 keeps the first track and prefers the employer link", async () => {
    await run(
      snapshot([
        listing({
          applyUrl: "https://simplify.jobs/p/1",
          externalId: "x",
          title: "Intern",
        }),
      ]),
    );
    const [first] = await jobs();
    expect(first?.applyUrl).toBe("https://simplify.jobs/p/1");

    // Same source row, now pointing at the employer and claiming new grad.
    await run(
      snapshot([
        listing({
          externalId: "x",
          track: "new_grad",
          applyUrl: "https://acme.com/jobs/1",
          title: "Software Engineer Intern",
        }),
      ]),
    );
    const [job] = await jobs();
    expect(job).toMatchObject({
      id: first?.id,
      track: "internship",
      applyUrl: "https://acme.com/jobs/1",
      title: "Software Engineer Intern",
    });
  });

  it("TC-019 links an approved Guild company by alias without creating one", async () => {
    const [company] = await client
      .insert(Company)
      .values({
        displayName: "Acme Corporation",
        normalizedDisplayName: "acme corporation",
        aliases: ["Acme"],
        reviewState: "approved",
      })
      .returning();

    await run(snapshot([listing()]));
    expect((await jobs())[0]?.companyId).toBe(company?.id);
    expect(await client.select().from(Company)).toHaveLength(1);
  });

  it("TC-039 keeps openings that share an encoded-space link apart", async () => {
    const applyUrl = "https://acme.com/jobs/Remote%20Only";
    const result = await run(
      snapshot([
        listing({ externalId: "a", applyUrl }),
        listing({ externalId: "b", applyUrl, title: "Data Science Intern" }),
      ]),
    );
    expect(result).toMatchObject({ created: 2, updated: 0 });
    expect(await jobs()).toHaveLength(2);
  });

  it("TC-040 rejects all-caps foreign prose that looks like a state code", async () => {
    const result = await run(
      snapshot([
        listing({ externalId: "ca", locationTexts: ["REMOTE IN CANADA"] }),
        listing(),
      ]),
    );
    expect(result).toMatchObject({ created: 1, rejected: { non_us: 1 } });
  });

  it("counts rejected listings by reason and still ingests the rest", async () => {
    const malformed = { ...listing({ externalId: "blank" }), title: " " };
    const result = await run(
      snapshot([
        listing({ externalId: "senior", title: "Senior Engineer" }),
        listing({ externalId: "uk", locationTexts: ["London, UK"] }),
        listing({
          externalId: "creds",
          applyUrl: "https://user:pw@acme.com/jobs/9",
        }),
        malformed,
        listing(),
      ]),
    );
    expect(result.rejected).toEqual({
      not_student_role: 1,
      non_us: 1,
      invalid_apply_url: 1,
      invalid_listing: 1,
    });
    expect(result.created).toBe(1);
    expect(await jobs()).toHaveLength(1);
  });

  it("rejects a destination that is not a Discord ID before writing", async () => {
    await expect(
      run(snapshot([listing()]), { internship: "#internships" }),
    ).rejects.toThrow(/not a Discord ID/);
    expect(await client.select().from(schema.JobSource)).toHaveLength(0);
  });

  it("TC-NEG-001 rejects an incomplete snapshot before writing", async () => {
    await expect(
      run(snapshot([listing()], { complete: false })),
    ).rejects.toThrow(/incomplete/);
    expect(await client.select().from(schema.JobSource)).toHaveLength(0);
  });

  it("TC-NEG-002 creates one job when several sources ingest the same identity at once", async () => {
    const sources = ["a", "b", "c", "d"].map((boardKey) => ({
      provider: "greenhouse",
      boardKey,
      label: boardKey,
    }));
    // Create the sources first so the runs reach the job insert together.
    await Promise.all(sources.map((source) => run(snapshot([], { source }))));
    const results = await Promise.all(
      sources.map((source) =>
        run(snapshot([listing({ externalId: source.boardKey })], { source })),
      ),
    );
    expect(results.reduce((sum, result) => sum + result.created, 0)).toBe(1);
    expect(results.reduce((sum, result) => sum + result.updated, 0)).toBe(3);
    expect(await jobs()).toHaveLength(1);
    expect(await observations()).toHaveLength(4);
  });
});
