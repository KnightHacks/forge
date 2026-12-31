import type * as FsPromises from "node:fs/promises";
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
import { eq, inArray, sql } from "@forge/db";
import { User } from "@forge/db/schemas/auth";
import { Company, Member } from "@forge/db/schemas/knight-hacks";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
} from "@forge/db/testing";

import type * as AlertMatching from "../../utils/job-board/alert-matching";
import type * as Delivery from "../../utils/job-board/delivery";
import { insertJobBoardTestMember } from "../job-board/member-fixture";

const mode = vi.hoisted(() => ({
  nodeEnv: "production",
  failRecipients: false,
  failImage: false,
  // Runs while recipients load, after the claim and before the post.
  whileBuilding: undefined as (() => Promise<void>) | undefined,
}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return {
    ...actual,
    readFile: ((...args: Parameters<typeof actual.readFile>) => {
      const [path] = args;
      const name = path instanceof URL ? path.pathname : String(path as string);
      return mode.failImage && name.endsWith(".png")
        ? Promise.reject(new Error("EACCES"))
        : actual.readFile(...args);
    }) as typeof actual.readFile,
  };
});
vi.mock("../../env", () => ({
  // Placeholders: the storage client is built on import but never reached.
  env: {
    MINIO_ENDPOINT: "minio.invalid",
    MINIO_ACCESS_KEY: "x",
    MINIO_SECRET_KEY: "x",
  },
  isBladeE2E: false,
  get nodeEnv() {
    return mode.nodeEnv;
  },
}));
vi.mock("../../utils/job-board/alert-matching", async (importOriginal) => {
  const actual = await importOriginal<typeof AlertMatching>();
  return {
    ...actual,
    findAlertRecipientsForJob: (
      ...args: Parameters<typeof actual.findAlertRecipientsForJob>
    ) =>
      mode.failRecipients
        ? Promise.reject(new Error("connection reset"))
        : (mode.whileBuilding?.() ?? Promise.resolve()).then(() =>
            actual.findAlertRecipientsForJob(...args),
          ),
  };
});

const CHANNEL = "111111111111111111";
const NEW_GRAD_CHANNEL = "222222222222222222";
const GUILD = "999999999999999999";
const ROLE = "444444444444444444";
const BOT = "777777777777777777";
// 10:00 Eastern, Friday 2026-11-20.
const NOW = new Date("2026-11-20T15:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
/** Times read the cycle's clock, which moves a few real milliseconds. */
function expectJustAfter(value: Date | null | undefined, date: Date) {
  const gap = (value?.getTime() ?? Number.NaN) - date.getTime();
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(1_000);
}

type Body = Parameters<Delivery.JobDeliveryGateway["post"]>[1];

/** A channel that keeps what was posted, so recovery can read it back. */
function fakeDiscord(start = NOW) {
  const messages: (Delivery.ChannelMessage & {
    body: Body;
    channelId: string;
  })[] = [];
  // Real snowflakes for posts at NOW, so recovery's `after` cursor matters.
  let nextId = (BigInt(start.getTime()) - 1_420_070_400_000n) << 22n;
  const record = (body: Body, channelId = CHANNEL) => {
    const id = String(nextId++);
    messages.push({
      id,
      body,
      channelId,
      content: body.content ?? "",
      author: { id: BOT },
      embeds: (body.embeds ?? []).map((embed) => ({
        url: embed.url,
        title: embed.title,
        description: embed.description,
        ...(embed.footer ? { footer: { text: embed.footer.text } } : {}),
      })),
    });
    return { id };
  };
  const gateway = {
    post: vi.fn(
      (channelId: string, body: Body, _files?: Delivery.MessageFile[]) =>
        Promise.resolve(record(body, channelId)),
    ),
    listMessagesAfter: vi.fn((channelId: string, afterId: string) =>
      Promise.resolve(
        messages
          .filter(
            (message) =>
              message.channelId === channelId &&
              BigInt(message.id) > BigInt(afterId),
          )
          .slice(0, 100),
      ),
    ),
    botUserId: vi.fn(() => Promise.resolve(BOT)),
    guildId: vi.fn(() => Promise.resolve(GUILD)),
    channelId: vi.fn((track: string) =>
      Promise.resolve(track === "internship" ? CHANNEL : NEW_GRAD_CHANNEL),
    ),
    syncDigestRole: vi.fn(() =>
      Promise.resolve({ roleId: ROLE, revokeFailed: 0 }),
    ),
    companyLogo: vi.fn(
      (_companyId: string): Promise<Delivery.MessageFile | null> =>
        Promise.resolve(null),
    ),
    sendableChannels: vi.fn(
      (): Promise<string[] | null> => Promise.resolve(null),
    ),
  };
  return { gateway, messages, record };
}

const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { status });

describe.skipIf(!canRunDatabaseTests())("career Discord delivery", () => {
  let client: typeof db;
  let schema: typeof JobBoardSchema;
  let database: DisposableDatabase;
  let delivery: typeof Delivery;
  let serial = 0;

  async function insertJob(
    overrides: Partial<typeof JobBoardSchema.Job.$inferInsert> = {},
  ) {
    serial++;
    const seen = new Date(NOW.getTime() - 60 * 60_000);
    const [job] = await client
      .insert(schema.Job)
      .values({
        identityKey: `url:https://acme.com/jobs/${serial}`,
        companyLabel: "Acme",
        companyKey: "acme",
        title: `Software Engineer Intern ${serial}`,
        track: "internship",
        applyUrl: `https://acme.com/jobs/${serial}`,
        deliveryState: "pending",
        deliveryTrack: "internship",
        discordChannelId: CHANNEL,
        firstSeenAt: seen,
        lastSeenAt: seen,
        ...overrides,
      })
      .returning();
    if (!job) throw new Error("Could not create the job fixture.");
    await client
      .insert(schema.JobLocation)
      .values({ jobId: job.id, sourceText: "Orlando, FL", kind: "unknown" });
    return job;
  }

  async function subscribe(count: number) {
    const ids: string[] = [];
    for (let index = 0; index < count; index++) {
      const discordUserId = String(300_000_000_000_000_000n + BigInt(index));
      const memberId = await insertJobBoardTestMember(client, discordUserId);
      await client.insert(schema.JobAlertPreference).values({
        memberId,
        track: "internship",
        kind: "company",
        targetKey: "acme",
      });
      ids.push(discordUserId);
    }
    return ids;
  }

  async function subscribeOne(discordUserId: string) {
    const memberId = await insertJobBoardTestMember(client, discordUserId);
    await client.insert(schema.JobAlertPreference).values({
      memberId,
      track: "internship",
      kind: "company",
      targetKey: "acme",
    });
  }

  const reload = async (id: string) => {
    const [job] = await client
      .select()
      .from(schema.Job)
      .where(eq(schema.Job.id, id));
    return job;
  };

  beforeAll(async () => {
    database = await provisionDisposableDatabase("forge_job_delivery");
    vi.stubEnv("DATABASE_URL", database.url);
    ({ db: client } = await import("@forge/db/client"));
    schema = await import("@forge/db/schemas/job-board");
    delivery = await import("../../utils/job-board/delivery");
  }, 120_000);

  beforeEach(async () => {
    mode.nodeEnv = "production";
    mode.failRecipients = false;
    mode.failImage = false;
    mode.whileBuilding = undefined;
    vi.restoreAllMocks();
    await client.execute(
      sql`TRUNCATE ${schema.JobDigest}, ${schema.JobAlertPreference}, ${schema.JobLocation}, ${schema.Job}, ${Member}, ${User} CASCADE`,
    );
  });

  afterAll(async () => {
    await client.$client.end().catch(() => undefined);
    await database.drop();
    vi.unstubAllEnvs();
  });

  describe("job posts", () => {
    it("posts a pending job once with a stable nonce and marker", async () => {
      const job = await insertJob();
      const { gateway } = fakeDiscord();

      const first = await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      const second = await delivery.runJobDeliveryCycle({
        now: later(5),
        gateway,
      });

      expect(first.sent).toBe(1);
      expect(second.sent).toBe(0);
      expect(gateway.post).toHaveBeenCalledTimes(1);
      const [channelId, body] = gateway.post.mock.calls[0] ?? [];
      const key = `job:${job.id}:0`;
      expect(channelId).toBe(CHANNEL);
      expect(body).toMatchObject({
        nonce: delivery.deliveryNonce(key),
        enforce_nonce: true,
        allowed_mentions: { parse: [] },
      });
      expect(body?.nonce?.toString().length).toBeLessThanOrEqual(25);
      expect(delivery.deliveryMarker(key)).toMatch(/^ref [0-9a-f]{12}$/);
      // The job's ping messages share its code, with the part number added.
      const code = delivery.deliveryMarker(key);
      expect(delivery.deliveryMarker(`job:${job.id}:1`)).toBe(`${code}-1`);
      expect(delivery.deliveryMarker(`job:${job.id}:10`)).toBe(`${code}-10`);
      // Recovery never mistakes one part's marker for another's.
      expect(delivery.markersIn(`${code}-1`)).toEqual([`${code}-1`]);
      expect(delivery.markersIn(`${code}-10`)).toEqual([`${code}-10`]);
      expect(delivery.markersIn(`x · ${code}`)).toEqual([code]);
      // No pings follow it, so the footer needs no ref code.
      expect(body?.embeds?.[0]?.footer?.text).toBe("Knight Hacks Careers");
      const row = await reload(job.id);
      expect(row).toMatchObject({
        deliveryState: "sent",
        deliveryClaimToken: null,
        deliveryError: null,
      });
      expectJustAfter(row?.deliveredAt, NOW);
    });

    it("sends once when two workers run at the same time", async () => {
      await insertJob();
      const { gateway } = fakeDiscord();
      await Promise.all([
        delivery.runJobDeliveryCycle({ now: NOW, gateway }),
        delivery.runJobDeliveryCycle({ now: NOW, gateway }),
      ]);
      expect(gateway.post).toHaveBeenCalledTimes(1);
    });

    it("posts the embed alone, then pings every member once under it", async () => {
      const recipients = await subscribe(200);
      const job = await insertJob();
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      // The post, then 80 + 80 + 40 pings.
      expect(messages).toHaveLength(4);
      expect(messages[0]?.content).toBe("");
      expect(messages[0]?.body.embeds).toHaveLength(1);
      expect(messages[0]?.body.allowed_mentions).toEqual({ parse: [] });
      const pinged = messages.flatMap(
        (message) => message.body.allowed_mentions?.users ?? [],
      );
      expect(pinged.sort()).toEqual([...recipients].sort());
      for (const message of messages) {
        const users = message.body.allowed_mentions?.users ?? [];
        expect(users.length).toBeLessThanOrEqual(80);
        expect(message.content.length).toBeLessThanOrEqual(2000);
      }
      // The ref code ties the post to the ping messages under it.
      expect(messages[0]?.body.embeds?.[0]?.footer?.text).toContain(
        delivery.deliveryMarker(`job:${job.id}:0`),
      );
      expect(messages[3]?.content).toContain(
        delivery.deliveryMarker(`job:${job.id}:3`),
      );
      expect((await reload(job.id))?.discordMessageId).toBe(messages[0]?.id);
    });

    it("clips a long title so the embed stays short", async () => {
      await insertJob({ title: "Silicon Bring-Up ".repeat(20) });
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      const title = messages[0]?.body.embeds?.[0]?.title ?? "";
      expect(title).toHaveLength(100);
      expect(title.endsWith("…")).toBe(true);
    });

    it.each([
      [9, 1],
      [10, 2],
    ])(
      "puts %i pings on the post only when there are 9 or fewer",
      async (count, expected) => {
        const recipients = await subscribe(count);
        await insertJob();
        const { gateway, messages } = fakeDiscord();

        await delivery.runJobDeliveryCycle({ now: NOW, gateway });

        expect(messages).toHaveLength(expected);
        expect(messages[0]?.body.embeds).toHaveLength(1);
        const pinged = messages.at(-1)?.body.allowed_mentions?.users ?? [];
        expect([...pinged].sort()).toEqual([...recipients].sort());
        // Inline pings sit on the post; otherwise the post mentions nobody.
        for (const id of recipients) {
          expect(messages.at(-1)?.content).toContain(`<@${id}>`);
        }
        if (expected > 1) expect(messages[0]?.content).toBe("");
      },
    );

    it("never mentions anyone outside production", async () => {
      mode.nodeEnv = "development";
      await subscribe(3);
      await insertJob();
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(messages).toHaveLength(1);
      expect(JSON.stringify(messages[0]?.body)).not.toMatch(/<@/);
      expect(messages[0]?.body.allowed_mentions).toEqual({ parse: [] });
    });

    it("pings only the preview's own testers outside production", async () => {
      mode.nodeEnv = "development";
      const [tester, stranger] = await subscribe(2);
      await insertJob();
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({
        now: NOW,
        gateway,
        mentionOnly: [tester ?? ""],
      });

      expect(messages).toHaveLength(1);
      expect(messages[0]?.body.allowed_mentions?.users).toEqual([tester]);
      expect(messages[0]?.content).toContain(`<@${tester}>`);
      expect(messages[0]?.content).not.toContain(`<@${stranger}>`);
    });

    it("builds the post in the CS Job Poster layout", async () => {
      const job = await insertJob({
        title: "Software Engineer Intern",
        category: "swe",
        postedAt: new Date("2026-11-20T03:00:00Z"),
      });
      const [source] = await client
        .insert(schema.JobSource)
        .values({
          provider: "github",
          boardKey: `preview-${serial}`,
          label: "SimplifyJobs Summer 2027",
        })
        .returning();
      if (!source) throw new Error("Could not create the source fixture.");
      await client.insert(schema.JobObservation).values({
        sourceId: source.id,
        jobId: job.id,
        externalId: `ext-${serial}`,
      });
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      const embed = messages[0]?.body.embeds?.[0];
      expect(embed).toMatchObject({
        title: "Software Engineer Intern",
        url: job.applyUrl,
        description: `[Apply here](${job.applyUrl})`,
        color: 0x5865f2,
      });
      expect(embed?.fields).toEqual([
        { name: "Company", value: "Acme", inline: true },
        { name: "Location", value: "Orlando, FL", inline: true },
        { name: "Track", value: "Internship", inline: true },
        { name: "Cycle", value: "Not listed", inline: true },
        // 03:00 UTC is still the 19th in Eastern time.
        { name: "Posted", value: "2026-11-19", inline: true },
        { name: "Highlights", value: "💻 SWE" },
      ]);
      expect(embed?.footer?.text).toBe(
        "Knight Hacks Careers · SimplifyJobs Summer 2027",
      );
    });

    it.each([
      [
        "closed",
        { active: false, inactiveAt: NOW },
        "Closed before it was posted.",
      ],
      [
        "older than 48 hours",
        {
          firstSeenAt: new Date(NOW.getTime() - 49 * 3_600_000),
          lastSeenAt: NOW,
        },
        "More than 48 hours old",
      ],
    ])("suppresses a job that is %s", async (_name, overrides, reason) => {
      const job = await insertJob(overrides);
      const { gateway } = fakeDiscord();

      const result = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(result.suppressed).toBe(1);
      expect(gateway.post).not.toHaveBeenCalled();
      const row = await reload(job.id);
      expect(row?.deliveryState).toBe("suppressed");
      expect(row?.deliveryError).toContain(reason);
    });

    it("suppresses the same company and title posted in the last 30 days", async () => {
      const original = await insertJob({ title: "Software Engineer, Intern" });
      const { gateway } = fakeDiscord();
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      const repost = await insertJob({
        title: "software engineer - intern",
        identityKey: "url:https://jobs.example.com/acme/1",
      });
      const result = await delivery.runJobDeliveryCycle({
        now: later(1),
        gateway,
      });

      expect(result.suppressed).toBe(1);
      expect(gateway.post).toHaveBeenCalledTimes(1);
      expect((await reload(repost.id))?.deliveryError).toContain(original.id);
    });
  });

  describe("a job Forge already listed", () => {
    const TITLE = "Software Engineer Intern";
    const DAY = 24 * 3_600_000;

    async function known(
      state: string | null,
      overrides: Partial<typeof JobBoardSchema.Job.$inferInsert> = {},
    ) {
      const job = await insertJob({
        title: TITLE,
        deliveryState: "suppressed",
        firstSeenAt: new Date(NOW.getTime() - 40 * DAY),
        ...overrides,
      });
      if (state) await place(job.id, state);
      return job;
    }

    const place = (jobId: string, state: string) =>
      client.insert(schema.JobLocation).values({
        jobId,
        sourceText: state,
        kind: "state",
        state,
      });

    it.each([
      ["the same state", "FL", "FL"],
      ["no state to compare", null, "FL"],
    ])("isn't new under another link with %s", async (_name, before, after) => {
      const original = await known(before);
      const copy = await insertJob({ title: "Software Engineer - Intern" });
      await place(copy.id, after);
      const { gateway } = fakeDiscord();

      const result = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(result.suppressed).toBe(1);
      expect(gateway.post).not.toHaveBeenCalled();
      expect((await reload(copy.id))?.deliveryError).toContain(original.id);
    });

    it("isn't new again when it was posted long ago and is still listed", async () => {
      const original = await known("FL", {
        deliveryState: "sent",
        deliveredAt: new Date(NOW.getTime() - 31 * DAY),
        discordMessageId: "555555555555555555",
      });
      const copy = await insertJob({ title: TITLE });
      await place(copy.id, "FL");
      const { gateway } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(gateway.post).not.toHaveBeenCalled();
      expect((await reload(copy.id))?.deliveryError).toBe(
        `Same company, track and title as job ${original.id}, which Forge already listed.`,
      );
    });

    it.each([
      ["in another state", "CA", {}],
      [
        "no feed has listed for 30 days",
        "FL",
        { lastSeenAt: new Date(NOW.getTime() - 31 * DAY) },
      ],
      ["that closed", "FL", { active: false, inactiveAt: NOW }],
    ])("doesn't hold back an opening %s", async (_name, state, overrides) => {
      await known(state, overrides);
      const opening = await insertJob({ title: TITLE });
      await place(opening.id, "FL");
      const { gateway } = fakeDiscord();

      const result = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(result.sent).toBe(1);
    });

    describe("in another season", () => {
      /** Saves the season the way a source sends it, outside the title. */
      const observe = async (jobId: string, Terms: string) => {
        const [source] = await client
          .insert(schema.JobSource)
          .values({ provider: "github", boardKey: jobId, label: "Terms" })
          .returning();
        await client.insert(schema.JobObservation).values({
          sourceId: source?.id ?? "",
          jobId,
          externalId: jobId,
          sourceData: { Terms },
        });
      };

      it.each([
        ["listed", {}],
        [
          "posted this month",
          {
            deliveryState: "sent" as const,
            deliveredAt: new Date(NOW.getTime() - DAY),
            discordMessageId: "555555555555555555",
          },
        ],
      ])("posts next summer's while this summer's is %s", async (_n, saved) => {
        await observe((await known("FL", saved)).id, "Summer 2026");
        const opening = await insertJob({ title: TITLE });
        await place(opening.id, "FL");
        await observe(opening.id, "Summer 2027");
        const { gateway } = fakeDiscord();

        const result = await delivery.runJobDeliveryCycle({
          now: NOW,
          gateway,
        });

        expect(result.sent).toBe(1);
      });

      it.each([
        ["the same season", "Summer 2027"],
        ["a shared season", "Spring 2027, Summer 2027"],
        ["no year", "Summer"],
        ["no season", null],
      ])("checks every match and finds one with %s", async (_name, terms) => {
        await observe((await known("FL")).id, "Summer 2026");
        const original = await known("FL");
        if (terms) await observe(original.id, terms);
        await observe((await known("FL")).id, "Fall 2026");
        const copy = await insertJob({ title: TITLE });
        await place(copy.id, "FL");
        await observe(copy.id, "Summer 2027");
        const { gateway } = fakeDiscord();

        const result = await delivery.runJobDeliveryCycle({
          now: NOW,
          gateway,
        });

        expect(result.suppressed).toBe(1);
        expect((await reload(copy.id))?.deliveryError).toContain(original.id);
      });
    });
  });

  describe("retries and recovery", () => {
    it("gives later jobs a lease from the real clock in a slow cycle", async () => {
      await insertJob();
      // Seen a minute later, so it is always claimed second.
      const second = await insertJob({
        firstSeenAt: new Date(NOW.getTime() - 59 * 60_000),
        lastSeenAt: new Date(NOW.getTime() - 59 * 60_000),
      });
      const { gateway, record } = fakeDiscord();
      // Each post takes 90 seconds of real time, longer than the lease.
      const realNow = Date.now.bind(Date);
      let elapsed = 0;
      const clock = vi
        .spyOn(Date, "now")
        .mockImplementation(() => realNow() + elapsed);
      let leaseDuringSecondPost: Date | null | undefined;
      gateway.post.mockImplementation(async (_channelId, body) => {
        if (gateway.post.mock.calls.length === 2) {
          leaseDuringSecondPost = (await reload(second.id))
            ?.deliveryLeaseExpiresAt;
        }
        elapsed += 90_000;
        return record(body);
      });

      try {
        const result = await delivery.runJobDeliveryCycle({
          now: NOW,
          gateway,
        });
        expect(result.sent).toBe(2);
      } finally {
        clock.mockRestore();
      }

      // The second claim happened 90 seconds in, so its lease runs past that.
      expect(leaseDuringSecondPost?.getTime()).toBeGreaterThan(
        later(1.5).getTime(),
      );
      expect(
        (await reload(second.id))?.deliveredAt?.getTime(),
      ).toBeGreaterThanOrEqual(later(3).getTime());
    });

    it("rechecks a fresh claim that failed before posting", async () => {
      const job = await insertJob();
      const { gateway } = fakeDiscord();
      mode.failRecipients = true;

      const first = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(first.retrying).toBe(1);
      expect(await reload(job.id)).toMatchObject({
        deliveryState: "pending",
        deliveryClaimToken: null,
        deliveryError: "connection reset",
      });

      // It closes before the retry: the retry must suppress, not post.
      mode.failRecipients = false;
      await client
        .update(schema.Job)
        .set({ active: false, inactiveAt: later(1) })
        .where(eq(schema.Job.id, job.id));
      const retry = await delivery.runJobDeliveryCycle({
        now: later(5),
        gateway,
      });

      expect(retry.suppressed).toBe(1);
      expect(gateway.post).not.toHaveBeenCalled();
    });

    it("retries a refused post later and gives up after eight attempts", async () => {
      const job = await insertJob();
      const { gateway } = fakeDiscord();
      gateway.post.mockRejectedValue(httpError(403));

      const first = await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      expect(first.retrying).toBe(1);
      const refused = await reload(job.id);
      expect(refused).toMatchObject({
        deliveryState: "pending",
        deliveryAttempts: 1,
        deliveryError: "HTTP 403",
      });
      expectJustAfter(
        refused?.deliveryNextAttemptAt,
        new Date(NOW.getTime() + 30_000),
      );

      for (let attempt = 2; attempt <= 8; attempt++) {
        await delivery.runJobDeliveryCycle({
          now: later(attempt * 60),
          gateway,
        });
      }
      expect((await reload(job.id))?.deliveryState).toBe("uncertain");
      expect(gateway.post).toHaveBeenCalledTimes(8);
    });

    it("resends with the same nonce when an unknown outcome left no message", async () => {
      const job = await insertJob();
      const { gateway, record } = fakeDiscord();
      gateway.post.mockRejectedValueOnce(httpError(503));

      expect(
        (await delivery.runJobDeliveryCycle({ now: NOW, gateway })).retrying,
      ).toBe(1);
      expect((await reload(job.id))?.deliveryState).toBe("sending");
      // Still claimed until the backoff lease ends.
      expect(
        (await delivery.runJobDeliveryCycle({ now: later(0.25), gateway }))
          .sent,
      ).toBe(0);

      gateway.post.mockImplementation((_channelId, body) =>
        Promise.resolve(record(body)),
      );
      expect(
        (await delivery.runJobDeliveryCycle({ now: later(1), gateway })).sent,
      ).toBe(1);
      const nonces = gateway.post.mock.calls.map(([, body]) => body.nonce);
      expect(nonces).toHaveLength(2);
      expect(new Set(nonces).size).toBe(1);
      expect(gateway.listMessagesAfter).toHaveBeenCalledWith(
        CHANNEL,
        expect.any(String),
      );
    });

    it("records a message found in history instead of posting again", async () => {
      const job = await insertJob();
      const { gateway, record } = fakeDiscord();
      // Discord posts it, then the response is lost.
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      const result = await delivery.runJobDeliveryCycle({
        now: later(1),
        gateway,
      });

      expect(result.sent).toBe(1);
      expect(gateway.post).toHaveBeenCalledTimes(1);
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("resumes from the missing follow-up after a crash midway", async () => {
      await subscribe(170);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      gateway.post
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockRejectedValueOnce(httpError(502));

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      expect(messages).toHaveLength(1);
      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      // The post went out; the first ping message failed. Recovery sends the
      // three ping messages (80 + 80 + 10) and never reposts the embed.
      expect(messages.map((message) => message.body.nonce)).toEqual(
        [0, 1, 2, 3].map((part) =>
          delivery.deliveryNonce(`job:${job.id}:${part}`),
        ),
      );
      expect(await reload(job.id)).toMatchObject({
        deliveryState: "sent",
        discordMessageId: messages[0]?.id,
      });
    });

    it("pings only the newcomer when a 10th member joins before recovery", async () => {
      await subscribe(9);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      // The post with its 9 inline pings goes out; the reply is lost.
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      await subscribeOne("399999999999999999");

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect(messages).toHaveLength(2);
      expect(messages[1]?.body.allowed_mentions?.users).toEqual([
        "399999999999999999",
      ]);
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("pings each member once when the list shifts between attempts", async () => {
      await subscribe(170);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      // The post and the first 80 pings go out; the second ping message fails.
      gateway.post
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockRejectedValueOnce(httpError(502));
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      expect(messages).toHaveLength(2);
      // A newcomer sorts first, shifting everyone by one place.
      await subscribeOne("299999999999999999");

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      const pinged = messages.flatMap(
        (message) => message.body.allowed_mentions?.users ?? [],
      );
      expect(pinged).toHaveLength(171);
      expect(new Set(pinged).size).toBe(171);
      expect(pinged).toContain("299999999999999999");
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("sends the remaining ping messages after one is refused", async () => {
      const recipients = await subscribe(200);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      gateway.post
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockRejectedValueOnce(httpError(400));

      const result = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      // The post, then pings 2 and 3; ping 1 was refused.
      expect(result.sent).toBe(1);
      expect(messages).toHaveLength(3);
      const pinged = messages.flatMap(
        (message) => message.body.allowed_mentions?.users ?? [],
      );
      expect(pinged.sort()).toEqual(recipients.slice(80).sort());
      const saved = await reload(job.id);
      expect(saved?.deliveryState).toBe("sent");
      expect(saved?.deliveryError).toContain(
        delivery.deliveryMarker(`job:${job.id}:1`),
      );
      expect(saved?.deliveryError).toContain("HTTP 400");
    });

    it("abandons a send that outlives its lease", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const job = await insertJob();
        const { gateway } = fakeDiscord();
        let called!: () => void;
        const posting = new Promise<void>((resolve) => (called = resolve));
        // Stuck behind a rate limit until something aborts it.
        gateway.post.mockImplementationOnce(
          (_channelId, _body, _files, signal?: AbortSignal) =>
            new Promise((_resolve, reject) => {
              signal?.addEventListener("abort", () =>
                reject(new Error("aborted")),
              );
              called();
            }),
        );

        const run = delivery.runJobDeliveryCycle({ now: NOW, gateway });
        await posting;
        vi.advanceTimersByTime(60_000);

        expect((await run).retrying).toBe(1);
        // Still claimed: recovery checks history before sending again.
        expect((await reload(job.id))?.deliveryState).toBe("sending");
      } finally {
        vi.useRealTimers();
      }
    });

    it("stops waiting at the deadline when a rate limit ignores the abort", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const job = await insertJob();
        const { gateway } = fakeDiscord();
        let called!: () => void;
        const posting = new Promise<void>((resolve) => (called = resolve));
        // Asleep on a rate limit that never looks at the signal.
        gateway.post.mockImplementationOnce(() => {
          called();
          return new Promise(() => undefined);
        });

        const run = delivery.runJobDeliveryCycle({ now: NOW, gateway });
        await posting;
        vi.advanceTimersByTime(60_000);

        expect((await run).retrying).toBe(1);
        expect((await reload(job.id))?.deliveryState).toBe("sending");
      } finally {
        vi.useRealTimers();
      }
    });

    it("records a post the last attempt sent before its reply was lost", async () => {
      const job = await insertJob();
      const { gateway, record } = fakeDiscord();
      const { id: postId } = record({
        embeds: [
          { footer: { text: delivery.deliveryMarker(`job:${job.id}:0`) } },
        ],
      });
      // Eight attempts used, the eighth's outcome unknown and its lease over.
      await client
        .update(schema.Job)
        .set({
          deliveryState: "sending",
          deliveryAttempts: 8,
          deliveryClaimToken: crypto.randomUUID(),
          deliveryLeaseExpiresAt: NOW,
          deliveryError: "socket hang up",
        })
        .where(eq(schema.Job.id, job.id));

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect(gateway.post).not.toHaveBeenCalled();
      expect(await reload(job.id)).toMatchObject({
        deliveryState: "sent",
        discordMessageId: postId,
      });
    });

    it("marks the job uncertain after eight attempts with no post in history", async () => {
      const job = await insertJob();
      const { gateway } = fakeDiscord();
      await client
        .update(schema.Job)
        .set({
          deliveryState: "sending",
          deliveryAttempts: 8,
          deliveryClaimToken: crypto.randomUUID(),
          deliveryLeaseExpiresAt: NOW,
        })
        .where(eq(schema.Job.id, job.id));

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect(gateway.post).not.toHaveBeenCalled();
      expect((await reload(job.id))?.deliveryState).toBe("uncertain");
    });

    it("still pings when a member leaves before recovery, leaving 9", async () => {
      const recipients = await subscribe(10);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      // The embed-only post goes out, then the ping message fails.
      gateway.post
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockRejectedValueOnce(httpError(502));
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      const [leaver] = await client
        .select({ id: Member.id })
        .from(Member)
        .innerJoin(User, eq(User.id, Member.userId))
        .where(eq(User.discordUserId, recipients[0] ?? ""));
      await client
        .delete(schema.JobAlertPreference)
        .where(eq(schema.JobAlertPreference.memberId, leaver?.id ?? ""));

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      // The 9 still following get their pings under the post.
      expect(messages).toHaveLength(2);
      expect(messages[1]?.body.allowed_mentions?.users).toHaveLength(9);
      expect(messages[1]?.content).toContain(
        delivery.deliveryMarker(`job:${job.id}:1`),
      );
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("finds every earlier ping message after most followers leave", async () => {
      const recipients = await subscribe(170);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      // The post and all three ping messages (80 + 80 + 10) go out, but the
      // last reply is lost.
      gateway.post
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockImplementationOnce((_channelId, body) => {
          record(body);
          return Promise.reject(new Error("socket hang up"));
        });
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      expect(messages).toHaveLength(4);
      // 100 leave, so today's 70 would need one ping message; the third,
      // whose 10 members still follow, lies past that count.
      const leavers = await client
        .select({ id: Member.id })
        .from(Member)
        .innerJoin(User, eq(User.id, Member.userId))
        .where(inArray(User.discordUserId, recipients.slice(0, 100)));
      await client.delete(schema.JobAlertPreference).where(
        inArray(
          schema.JobAlertPreference.memberId,
          leavers.map((leaver) => leaver.id),
        ),
      );

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect(messages).toHaveLength(4);
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("sends no more pings when the post is found but history runs long", async () => {
      await subscribe(10);
      const job = await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      // The embed-only post goes out, then its ping message's reply is lost.
      gateway.post
        .mockImplementationOnce((_channelId, body) =>
          Promise.resolve(record(body)),
        )
        .mockImplementationOnce((_channelId, body) => {
          record(body);
          return Promise.reject(new Error("socket hang up"));
        });
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      for (let index = 0; index < 1_100; index++) record({ content: "chat" });

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect(messages.filter((message) => message.body.nonce)).toHaveLength(2);
      expect(await reload(job.id)).toMatchObject({
        deliveryState: "sent",
        deliveryError: expect.stringContaining("history too long") as string,
      });
    });

    it("retries a lookup that failed instead of caching the failure", async () => {
      const load = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error("HTTP 503"))
        .mockResolvedValue("ok");
      const cached = delivery.cachedUntilFailure(load);

      await expect(cached()).rejects.toThrow("HTTP 503");
      await expect(cached()).resolves.toBe("ok");
      await expect(cached()).resolves.toBe("ok");
      expect(load).toHaveBeenCalledTimes(2);
    });

    it("only posts in development channels outside production", async () => {
      mode.nodeEnv = "development";
      const allowed = await insertJob();
      const real = await insertJob({ discordChannelId: NEW_GRAD_CHANNEL });
      const { gateway, messages } = fakeDiscord();
      gateway.sendableChannels.mockResolvedValue([CHANNEL]);

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(messages.map((message) => message.channelId)).toEqual([CHANNEL]);
      expect((await reload(allowed.id))?.deliveryState).toBe("sent");
      expect((await reload(real.id))?.deliveryState).toBe("pending");
    });

    it("sends nothing outside production when no development channel is set", async () => {
      mode.nodeEnv = "development";
      // The seeded Career channels have no development IDs.
      const job = await insertJob();

      const result = await delivery.runJobDeliveryCycle({ now: NOW });

      expect(result.sent).toBe(0);
      expect((await reload(job.id))?.deliveryState).toBe("pending");
    });

    it("suppresses a job closed while its post was being built", async () => {
      const job = await insertJob();
      const { gateway, messages } = fakeDiscord();
      mode.whileBuilding = async () => {
        await client
          .update(schema.Job)
          .set({ active: false, inactiveAt: NOW })
          .where(eq(schema.Job.id, job.id));
      };

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(messages).toHaveLength(0);
      expect((await reload(job.id))?.deliveryState).toBe("suppressed");
    });

    it("records a post found early in a long channel history", async () => {
      const job = await insertJob();
      const { gateway, record } = fakeDiscord();
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      // More chatter than recovery reads, all after the post.
      for (let index = 0; index < 1_100; index++) record({ content: "chat" });

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("shows an internship's season, never a new grad's", async () => {
      await insertJob({ title: "SWE Intern - Summer 2027" });
      await insertJob({ title: "SWE Intern" });
      await insertJob({
        title: "New Grad SWE (Summer 2027 start)",
        track: "new_grad",
        deliveryTrack: "new_grad",
        discordChannelId: NEW_GRAD_CHANNEL,
      });
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      const season = (index: number) =>
        messages[index]?.body.embeds?.[0]?.fields?.find(
          (field) => field.name === "Cycle",
        )?.value;
      expect(messages).toHaveLength(3);
      expect(messages.map((_, index) => season(index)).sort()).toEqual([
        "Not listed",
        "Summer 2027",
        undefined,
      ]);
    });

    it("shows the company's logo, or the Knight Hacks logo without one", async () => {
      const [company] = await client
        .insert(Company)
        .values({ displayName: "Acme", normalizedDisplayName: "acme" })
        .returning();
      await insertJob({ companyId: company?.id });
      await insertJob();
      const { gateway, messages, record } = fakeDiscord();
      const logo = { name: "company-logo.png", data: Buffer.from("acme") };
      gateway.companyLogo.mockResolvedValue(logo);
      const files: (Delivery.MessageFile[] | undefined)[] = [];
      gateway.post.mockImplementation((_channelId, body, attached) => {
        files.push(attached);
        return Promise.resolve(record(body));
      });

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(gateway.companyLogo).toHaveBeenCalledTimes(1);
      expect(gateway.companyLogo).toHaveBeenCalledWith(company?.id);
      expect(files.map((attached) => attached?.[0]?.name)).toEqual([
        "company-logo.png",
        "digest-thumbnail.png",
      ]);
      expect(
        messages.map((message) => message.body.embeds?.[0]?.thumbnail?.url),
      ).toEqual([
        "attachment://company-logo.png",
        "attachment://digest-thumbnail.png",
      ]);
    });

    it("falls back to the Knight Hacks logo when the company's can't load", async () => {
      const [company] = await client
        .insert(Company)
        .values({ displayName: "Acme", normalizedDisplayName: "acme" })
        .returning();
      const job = await insertJob({ companyId: company?.id });
      const { gateway, messages } = fakeDiscord();
      gateway.companyLogo.mockRejectedValue(new Error("MinIO timeout"));

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(messages[0]?.body.embeds?.[0]?.thumbnail?.url).toBe(
        "attachment://digest-thumbnail.png",
      );
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("records a found post without reading any logo", async () => {
      const job = await insertJob();
      const { gateway, record } = fakeDiscord();
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      mode.failImage = true;

      await delivery.runJobDeliveryCycle({ now: later(1), gateway });

      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("drops the Apply link text when a long URL would break the limit", async () => {
      const applyUrl = `https://acme.com/${"a".repeat(4_080)}`;
      const job = await insertJob({ applyUrl });
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      const embed = messages[0]?.body.embeds?.[0];
      expect(embed?.description).toBeUndefined();
      expect(embed?.url).toBe(applyUrl);
      expect((await reload(job.id))?.deliveryState).toBe("sent");
    });

    it("rechecks a job whose worker died before posting", async () => {
      const job = await insertJob({ active: false, inactiveAt: NOW });
      // Claimed, then the process stopped before the first post.
      await client
        .update(schema.Job)
        .set({
          deliveryState: "sending",
          deliveryClaimToken: "11111111-1111-1111-1111-111111111111",
          deliveryLeaseExpiresAt: later(-1),
          deliveryAttempts: 1,
        })
        .where(eq(schema.Job.id, job.id));
      const { gateway } = fakeDiscord();

      const result = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(result.suppressed).toBe(1);
      expect(gateway.listMessagesAfter).toHaveBeenCalled();
      expect(gateway.post).not.toHaveBeenCalled();
      expect((await reload(job.id))?.deliveryError).toContain(
        "Closed before it was posted.",
      );
    });

    it("ignores a marker repeated by another bot", async () => {
      const job = await insertJob();
      const { gateway, record, messages } = fakeDiscord();
      gateway.post.mockRejectedValueOnce(new Error("timeout"));
      await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      // A quote or mirror bot repeats the marker in the same channel.
      record({
        content: `quoted: ${delivery.deliveryMarker(`job:${job.id}:0`)}`,
      });
      const quote = messages.at(-1);
      if (quote) quote.author = { id: "888888888888888888" };
      const result = await delivery.runJobDeliveryCycle({
        now: later(60),
        gateway,
      });

      expect(result.sent).toBe(1);
      expect(gateway.post).toHaveBeenCalledTimes(2);
      expect((await reload(job.id))?.discordMessageId).toBe(
        messages.at(-1)?.id,
      );
    });

    it("marks the job uncertain when history is too long to check", async () => {
      const job = await insertJob();
      const { gateway } = fakeDiscord();
      gateway.post.mockRejectedValueOnce(new Error("timeout"));
      let id = 2_000_000_000_000_000_000n;
      gateway.listMessagesAfter.mockImplementation(() =>
        Promise.resolve(
          Array.from({ length: 100 }, () => ({
            id: String(id++),
            content: "chatter",
            author: { id: "888888888888888888" },
            embeds: [],
            body: {},
            channelId: CHANNEL,
          })),
        ),
      );

      await delivery.runJobDeliveryCycle({ now: NOW, gateway });
      const result = await delivery.runJobDeliveryCycle({
        now: later(1),
        gateway,
      });

      expect(result.uncertain).toBe(1);
      expect(gateway.post).toHaveBeenCalledTimes(1);
      expect((await reload(job.id))?.deliveryState).toBe("uncertain");
    });

    it("does not let a worker that lost its claim record the result", async () => {
      const job = await insertJob();
      const { gateway, record } = fakeDiscord();
      gateway.post.mockImplementationOnce(async (_channelId, body) => {
        // Another worker recovers the row while this send is in flight.
        await client
          .update(schema.Job)
          .set({ deliveryClaimToken: crypto.randomUUID() })
          .where(eq(schema.Job.id, job.id));
        return record(body);
      });

      const result = await delivery.runJobDeliveryCycle({ now: NOW, gateway });

      expect(result.lost).toBe(1);
      expect(await reload(job.id)).toMatchObject({
        deliveryState: "sending",
        discordMessageId: null,
      });
    });
  });

  describe("daily digest", () => {
    // 4:30 PM Eastern on 2026-11-20 (EST, UTC-5).
    const AFTER_DIGEST = new Date("2026-11-20T21:30:00Z");
    const SCHEDULED = new Date("2026-11-20T21:00:00Z");

    it("finds the latest 4 PM Eastern across daylight saving time", () => {
      expect(delivery.digestSchedule(NOW)).toEqual({
        dateKey: "2026-11-19",
        scheduledAt: new Date("2026-11-19T21:00:00Z"),
        windowStart: new Date("2026-11-18T21:00:00Z"),
      });
      // Daylight time ends 2026-11-01: the window spans 25 hours.
      expect(delivery.digestSchedule(new Date("2026-11-01T22:00:00Z"))).toEqual(
        {
          dateKey: "2026-11-01",
          scheduledAt: new Date("2026-11-01T21:00:00Z"),
          windowStart: new Date("2026-10-31T20:00:00Z"),
        },
      );
    });

    async function sentJob(deliveredAt: Date, title: string) {
      const job = await insertJob({ title });
      await client
        .update(schema.Job)
        .set({
          deliveryState: "sent",
          discordMessageId: String(5_000_000_000_000_000_000n + BigInt(serial)),
          deliveredAt,
        })
        .where(eq(schema.Job.id, job.id));
      return job;
    }

    it("sends one brief per track per day, pinging the synced role", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      await sentJob(new Date("2026-11-19T20:00:00Z"), "Before window");
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });
      await delivery.runJobDigestCycle({ now: later(400), gateway });

      const digests = await client.select().from(schema.JobDigest);
      expect(digests).toHaveLength(2);
      expect(
        Object.fromEntries(
          digests.map((row) => [row.track, row.deliveryState]),
        ),
      ).toEqual({ internship: "sent", new_grad: "suppressed" });
      expect(digests[0]?.scheduledAt).toEqual(SCHEDULED);

      expect(messages).toHaveLength(1);
      const body = messages[0]?.body;
      expect(body?.content).toBe(`<@&${ROLE}>`);
      expect(body?.allowed_mentions).toEqual({ parse: [], roles: [ROLE] });
      expect(body?.embeds?.[0]?.description).toContain("Inside window");
      expect(body?.embeds?.[0]?.description).not.toContain("Before window");
      expect(body?.embeds?.[0]?.description).toContain(
        `https://discord.com/channels/${GUILD}/${CHANNEL}/`,
      );
      expect(gateway.syncDigestRole).toHaveBeenCalledWith("internship");
    });

    it("waits two minutes past 4 PM so late job posts make the brief", async () => {
      // Stamped one second before 4 PM by a send still finishing.
      await sentJob(new Date("2026-11-20T20:59:59Z"), "Last second");
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDigestCycle({
        now: new Date("2026-11-20T21:01:00Z"),
        gateway,
      });
      expect(
        (await client.select().from(schema.JobDigest)).filter(
          (row) => row.scheduledAt.getTime() === SCHEDULED.getTime(),
        ),
      ).toHaveLength(0);

      await delivery.runJobDigestCycle({
        now: new Date("2026-11-20T21:02:00Z"),
        gateway,
      });
      expect(messages).toHaveLength(1);
      expect(messages[0]?.body.embeds?.[0]?.description).toContain(
        "Last second",
      );
    });

    it("still posts the brief when the role sync fails", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages } = fakeDiscord();
      gateway.syncDigestRole.mockRejectedValue(new Error("missing permission"));

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      expect(messages).toHaveLength(1);
      expect(messages[0]?.body.content).toBeUndefined();
      expect(messages[0]?.body.allowed_mentions).toEqual({
        parse: [],
        roles: [],
      });
    });

    it("skips the role ping when an opted-out member kept the role", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages } = fakeDiscord();
      gateway.syncDigestRole.mockResolvedValue({
        roleId: ROLE,
        revokeFailed: 1,
      });

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      expect(messages).toHaveLength(1);
      expect(messages[0]?.body.content).toBeUndefined();
      expect(messages[0]?.body.allowed_mentions).toEqual({
        parse: [],
        roles: [],
      });
    });

    it("never pings the brief role outside production", async () => {
      mode.nodeEnv = "development";
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      expect(messages).toHaveLength(1);
      expect(messages[0]?.body.content).toBeUndefined();
      expect(messages[0]?.body.allowed_mentions).toEqual({
        parse: [],
        roles: [],
      });
      expect(gateway.syncDigestRole).not.toHaveBeenCalled();
    });

    it("pings the brief role outside production when the preview asks", async () => {
      mode.nodeEnv = "development";
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDigestCycle({
        now: AFTER_DIGEST,
        gateway,
        allowDevMentions: true,
      });

      expect(messages[0]?.body.content).toBe(`<@&${ROLE}>`);
    });

    it("records a posted brief even when the image can't be read", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      // Message ids from the brief's send time, so recovery reads them back.
      const { gateway, messages, record } = fakeDiscord(AFTER_DIGEST);
      // The brief goes out, the reply is lost, then the image file fails.
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });
      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });
      mode.failImage = true;

      await delivery.runJobDigestCycle({
        now: new Date(AFTER_DIGEST.getTime() + 10 * 60_000),
        gateway,
      });

      const [row] = await client
        .select()
        .from(schema.JobDigest)
        .where(eq(schema.JobDigest.track, "internship"));
      expect(row?.deliveryState).toBe("sent");
      expect(messages).toHaveLength(1);
    });

    it("records a posted brief even when the guild lookup fails", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages, record } = fakeDiscord(AFTER_DIGEST);
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });
      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });
      gateway.guildId.mockRejectedValue(new Error("HTTP 503"));

      await delivery.runJobDigestCycle({
        now: new Date(AFTER_DIGEST.getTime() + 10 * 60_000),
        gateway,
      });

      const [row] = await client
        .select()
        .from(schema.JobDigest)
        .where(eq(schema.JobDigest.track, "internship"));
      expect(row?.deliveryState).toBe("sent");
      expect(messages).toHaveLength(1);
    });

    it("schedules no brief for a channel outside the allowed ones", async () => {
      mode.nodeEnv = "development";
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages } = fakeDiscord();
      gateway.sendableChannels.mockResolvedValue([NEW_GRAD_CHANNEL]);

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      const rows = await client.select().from(schema.JobDigest);
      expect(rows.map((row) => row.track)).toEqual(["new_grad"]);
      expect(messages).toHaveLength(0);
    });

    it("retries a brief whose image failed, then sends it", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages } = fakeDiscord();
      mode.failImage = true;

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });
      expect(messages).toHaveLength(0);
      mode.failImage = false;
      await delivery.runJobDigestCycle({
        now: new Date(AFTER_DIGEST.getTime() + 60 * 60_000),
        gateway,
      });

      expect(messages).toHaveLength(1);
    });

    it("records a brief the last attempt sent before its reply was lost", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway, messages, record } = fakeDiscord(AFTER_DIGEST);
      // Discord posts the brief, then the response is lost.
      gateway.post.mockImplementationOnce((_channelId, body) => {
        record(body);
        return Promise.reject(new Error("socket hang up"));
      });
      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });
      // Pretend that was the eighth attempt and its lease is over.
      await client
        .update(schema.JobDigest)
        .set({ attempts: 8, leaseExpiresAt: AFTER_DIGEST })
        .where(eq(schema.JobDigest.track, "internship"));

      await delivery.runJobDigestCycle({
        now: new Date(AFTER_DIGEST.getTime() + 60_000),
        gateway,
      });

      const [row] = await client
        .select()
        .from(schema.JobDigest)
        .where(eq(schema.JobDigest.track, "internship"));
      expect(row).toMatchObject({
        deliveryState: "sent",
        discordMessageId: messages[0]?.id,
      });
      expect(gateway.post).toHaveBeenCalledTimes(1);
    });

    it("suppresses an empty brief whose worker died before posting", async () => {
      const { gateway, messages } = fakeDiscord();
      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });
      // Pretend the empty internship brief was claimed but never posted.
      await client
        .update(schema.JobDigest)
        .set({
          deliveryState: "sending",
          claimToken: "11111111-1111-1111-1111-111111111111",
          leaseExpiresAt: later(60),
          lastError: null,
          attempts: 1,
        })
        .where(eq(schema.JobDigest.track, "internship"));

      await delivery.runJobDigestCycle({
        now: new Date(AFTER_DIGEST.getTime() + 10 * 60_000),
        gateway,
      });

      const [row] = await client
        .select()
        .from(schema.JobDigest)
        .where(eq(schema.JobDigest.track, "internship"));
      expect(row?.deliveryState).toBe("suppressed");
      expect(messages).toHaveLength(0);
      expect(gateway.syncDigestRole).not.toHaveBeenCalled();
    });

    it.each([
      [
        "internship",
        " - 💼 Internship\n📅 Fri, Nov 20\n\n**2** fresh Internship roles",
      ],
      [
        "new_grad",
        " - 🎓 New Grad\n📅 Fri, Nov 20\n\n**2** fresh New Grad roles",
      ],
    ] as const)(
      "lays out the %s brief as track, date, count, then listings",
      (track, opening) => {
        const embed = delivery.digestEmbed({
          channelId: CHANNEL,
          guildId: GUILD,
          jobs: ["1", "2"].map((id) => ({
            companyLabel: "Acme",
            title: `Role ${id}`,
            discordMessageId: `50000000000000000${id}`,
          })),
          scheduledAt: SCHEDULED,
          track,
        });

        // A heading in the description: larger than an embed title.
        expect(embed.title).toBeUndefined();
        // No known seasons: every season shows its empty note. No category:
        // the new-grad rows count as Other.
        const seasons =
          track === "internship"
            ? "### ❄️ Winter\n*Nowhere to be seen 👀*\n" +
              "### 🌸 Spring\n*Still hibernating... 🐻*\n" +
              "### ☀️ Summer\n*Gone fishing 🎣*\n" +
              "### 🍂 Fall\n*Just tumbleweeds 🌵*\n" +
              "### ❓ Season not listed\n"
            : "### 🧭 Other\n";
        expect(embed.description).toBe(
          `# Daily Brief${opening} since the last brief!\n${seasons}` +
            `**1.** [Acme — Role 1](https://discord.com/channels/${GUILD}/${CHANNEL}/500000000000000001)\n-# Location not listed\n` +
            `**2.** [Acme — Role 2](https://discord.com/channels/${GUILD}/${CHANNEL}/500000000000000002)\n-# Location not listed`,
        );
      },
    );

    it("lists every season in the internship brief, unknown seasons last", () => {
      const link = (id: string) =>
        `https://discord.com/channels/${GUILD}/${CHANNEL}/50000000000000000${id}`;
      const job = (id: string, seasons: string[]) => ({
        companyLabel: "Acme",
        title: `Role ${id}`,
        discordMessageId: `50000000000000000${id}`,
        seasons,
      });
      const embed = delivery.digestEmbed({
        channelId: CHANNEL,
        guildId: GUILD,
        jobs: [
          job("1", []),
          job("2", ["Summer 2027"]),
          job("3", ["Fall 2026", "Winter 2027"]),
        ],
        scheduledAt: SCHEDULED,
        track: "internship",
      });

      const description = embed.description ?? "";
      // Counted once, though listed under two seasons.
      expect(description).toContain("**3** fresh Internship roles");
      expect(description.split("since the last brief!\n")[1]).toBe(
        [
          "### ❄️ Winter",
          `**1.** [Acme — Role 3](${link("3")})\n-# Location not listed`,
          "### 🌸 Spring",
          "*Still hibernating... 🐻*",
          "### ☀️ Summer",
          `**2.** [Acme — Role 2](${link("2")})\n-# Location not listed`,
          "### 🍂 Fall",
          `**3.** [Acme — Role 3](${link("3")})\n-# Location not listed`,
          "### ❓ Season not listed",
          `**4.** [Acme — Role 1](${link("1")})\n-# Location not listed`,
        ].join("\n"),
      );
    });

    it("groups the new-grad brief by category, only those with jobs", () => {
      const link = (id: string) =>
        `https://discord.com/channels/${GUILD}/${CHANNEL}/50000000000000000${id}`;
      const job = (id: string, category: "swe" | "it_security" | null) => ({
        companyLabel: "Acme",
        title: `Role ${id}`,
        discordMessageId: `50000000000000000${id}`,
        category,
      });
      const embed = delivery.digestEmbed({
        channelId: CHANNEL,
        guildId: GUILD,
        jobs: [
          job("1", "it_security"),
          job("2", null),
          job("3", "swe"),
          job("4", "it_security"),
        ],
        scheduledAt: SCHEDULED,
        track: "new_grad",
      });

      expect(embed.description?.split("since the last brief!\n")[1]).toBe(
        [
          "### 💻 SWE",
          `**1.** [Acme — Role 3](${link("3")})\n-# Location not listed`,
          "### 🔐 IT / Security",
          `**2.** [Acme — Role 1](${link("1")})\n-# Location not listed`,
          `**3.** [Acme — Role 4](${link("4")})\n-# Location not listed`,
          "### 🧭 Other",
          `**4.** [Acme — Role 2](${link("2")})\n-# Location not listed`,
        ].join("\n"),
      );
    });

    it("counts a job shown under two seasons once in the +N more line", () => {
      const jobs = Array.from({ length: 14 }, (_, index) => ({
        companyLabel: "Acme",
        title: `Role ${index}`,
        discordMessageId: String(500000000000000000n + BigInt(index)),
        seasons: ["Summer 2027", "Fall 2027"],
      }));
      const description =
        delivery.digestEmbed({
          channelId: CHANNEL,
          guildId: GUILD,
          jobs,
          scheduledAt: SCHEDULED,
          track: "internship",
        }).description ?? "";

      // 12 rows: all under Summer, so Fall shows only its heading.
      expect(description).toContain("### 🍂 Fall\n*+ 2 more in this channel.*");
      expect(description).toContain("### ❄️ Winter\n*Nowhere to be seen 👀*");
    });

    it("works out the brief's seasons from each job's sources", async () => {
      await sentJob(
        new Date("2026-11-20T14:00:00Z"),
        "SWE Intern - Summer 2027",
      );
      const termed = await sentJob(
        new Date("2026-11-20T15:00:00Z"),
        "QA Intern",
      );
      const [source] = await client
        .insert(schema.JobSource)
        .values({ provider: "github", boardKey: "terms", label: "Terms" })
        .returning();
      await client.insert(schema.JobObservation).values({
        sourceId: source?.id ?? "",
        jobId: termed.id,
        externalId: "terms-1",
        sourceData: { Terms: "Fall 2026" },
      });
      const { gateway, messages } = fakeDiscord(AFTER_DIGEST);

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      const description =
        messages.find((message) =>
          message.body.embeds?.[0]?.description?.includes("Internship"),
        )?.body.embeds?.[0]?.description ?? "";
      expect(description).toContain("### ☀️ Summer\n**1.** [Acme — SWE Intern");
      expect(description).toContain("### 🍂 Fall\n**2.** [Acme — QA Intern]");
      // Each row's locations, in small gray text under it.
      expect(description).toMatch(/QA Intern\]\([^)]+\)\n-# Orlando, FL$/m);
    });

    it("says role for a single job and keeps link labels plain", () => {
      const description =
        delivery.digestEmbed({
          channelId: CHANNEL,
          guildId: GUILD,
          jobs: [
            {
              companyLabel: "a_b*",
              title: "Foo](https://evil.example)",
              discordMessageId: "500000000000000001",
            },
          ],
          scheduledAt: SCHEDULED,
          track: "internship",
        }).description ?? "";

      expect(description).toContain(
        "**1** fresh Internship role since the last brief!",
      );
      // Discord shows escapes inside a link literally, so markup is replaced
      // and the title can't close the link early and point it elsewhere.
      expect(description).toContain("[a b — Foo)(https://evil.example)](");
      expect(description).not.toContain("\\");
    });

    it("keeps a brief of markup-heavy titles under Discord's limit", () => {
      const jobs = Array.from({ length: 12 }, (_, index) => ({
        companyLabel: "a_".repeat(30),
        title: "b*".repeat(55),
        discordMessageId: String(5_000_000_000_000_000_000n + BigInt(index)),
      }));

      const description =
        delivery.digestEmbed({
          channelId: CHANNEL,
          guildId: GUILD,
          jobs,
          scheduledAt: SCHEDULED,
          track: "internship",
        }).description ?? "";

      expect(description.length).toBeLessThanOrEqual(4096);
      const listed = description.match(/^\*\*\d+\.\*\* \[.*\)$/gm) ?? [];
      const hidden = Number(/\+ (\d+) more/.exec(description)?.[1] ?? 0);
      expect(listed.length + hidden).toBe(12);
      for (const line of listed) {
        expect(line).toMatch(
          new RegExp(
            `\\(https://discord\\.com/channels/${GUILD}/${CHANNEL}/\\d+\\)$`,
          ),
        );
      }
    });

    it("uploads an image with each brief and shows it as the thumbnail", async () => {
      await sentJob(new Date("2026-11-20T14:00:00Z"), "Inside window");
      const { gateway } = fakeDiscord();

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      const [, body, files] = gateway.post.mock.calls[0] ?? [];
      expect(files).toHaveLength(1);
      // The thumbnail points at whichever image was uploaded with the brief.
      expect(body?.embeds?.[0]?.thumbnail).toEqual({
        url: `attachment://${files?.[0]?.name}`,
      });
      // A PNG signature, so Discord can render it.
      expect(files?.[0]?.data.subarray(0, 4).toString("hex")).toBe("89504e47");
    });

    it("lists twelve jobs and counts the rest", async () => {
      for (let index = 0; index < 15; index++) {
        await sentJob(new Date("2026-11-20T14:00:00Z"), `Role ${index}`);
      }
      const { gateway, messages } = fakeDiscord();

      await delivery.runJobDigestCycle({ now: AFTER_DIGEST, gateway });

      const description = messages[0]?.body.embeds?.[0]?.description ?? "";
      const rows = description.match(/^\*\*\d+\.\*\* \[/gm) ?? [];
      expect(rows).toHaveLength(12);
      expect(rows[0]).toBe("**1.** [");
      expect(rows[11]).toBe("**12.** [");
      expect(description).toContain("+ 3 more");
    });
  });
});
