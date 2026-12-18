import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type { Session } from "@forge/auth/server";
import type { DisposableDatabase } from "@forge/db/testing";
import { and, eq, gt, inArray } from "@forge/db";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
  seedHackerProfiles,
} from "@forge/db/testing";

import { permissionBitstring } from "../support/permissions";

type DatabaseClient = typeof import("@forge/db/client").db;
type AuthSchemas = typeof import("@forge/db/schemas/auth");
type KnightHacksSchemas = typeof import("@forge/db/schemas/knight-hacks");

const OFFICER_USER = "10000000-0000-4000-8000-0000000000e1";
const OFFICER_ROLE = "30000000-0000-4000-8000-0000000000e1";
/** Fully configured: every sending status has mail. */
const READY_HACKATHON = "50000000-0000-4000-8000-0000000000e1";
/** Deliberately missing one status email. */
const UNREADY_HACKATHON = "50000000-0000-4000-8000-0000000000e2";
const TEMPLATE_ID = "80000000-0000-4000-8000-0000000000e1";
const REVISION_ID = "81000000-0000-4000-8000-0000000000e1";

const PLAIN_ATTENDEE = "60000000-0000-4000-8000-0000000000e1";
const BLACKLISTED_ATTENDEE = "60000000-0000-4000-8000-0000000000e2";
const UNREADY_ATTENDEE = "60000000-0000-4000-8000-0000000000e3";
const SECOND_ATTENDEE = "60000000-0000-4000-8000-0000000000e4";

const PLAIN_HACKER = "70000000-0000-4000-8000-0000000000e1";
const BLOCKED_HACKER = "70000000-0000-4000-8000-0000000000e2";
const UNREADY_HACKER = "70000000-0000-4000-8000-0000000000e3";
const SECOND_HACKER = "70000000-0000-4000-8000-0000000000e4";
/** Suffix per hacker id, so `afterEach` can rebuild the fixture addresses. */
const DAY_MS = 24 * 60 * 60 * 1000;
/** Fixture dates relative to the run, so no test expires on a calendar date. */
const since = (days: number) => new Date(Date.now() + days * DAY_MS);

const HACKER_SUFFIXES: [string, string][] = [
  [PLAIN_HACKER, "plain"],
  [BLOCKED_HACKER, "blocked"],
  [UNREADY_HACKER, "unready"],
  [SECOND_HACKER, "second"],
];

/**
 * The guards that stand between an officer and an applicant's inbox, exercised
 * against real SQL.
 *
 * Mocking the drizzle chain would assert the mock. These predicates decide
 * whether two hundred people get an email, and the transaction boundary between
 * a status change and its enqueue is only real in a database.
 *
 * Every guard has a positive control. A guard that refuses unconditionally
 * passes every negative case, and asserting it also *allows* the legal one is
 * the only way to tell the difference.
 */
describe.skipIf(!canRunDatabaseTests())("hacker management guards", () => {
  let disposable: DisposableDatabase | undefined;
  let client: DatabaseClient;
  let auth: AuthSchemas;
  let knightHacks: KnightHacksSchemas;
  let caller: Awaited<ReturnType<typeof officerCaller>>;

  async function officerCaller() {
    const trpc = await import("../../trpc");
    const { hackerRouter } = await import("../../routers/hacker");
    const { hackathonEventRouter } =
      await import("../../routers/hackathon-event");

    return trpc.createCallerFactory(
      trpc.createTRPCRouter({
        hacker: hackerRouter,
        hackathonEvent: hackathonEventRouter,
      }),
    )({
      headers: new Headers(),
      session: {
        session: { id: "hacker-guards", userAgent: "vitest" },
        user: { id: OFFICER_USER, name: "Officer" },
      } as unknown as Session,
      source: "hacker-guards-integration",
    });
  }

  beforeAll(async () => {
    disposable = await provisionDisposableDatabase("forge_api");
    // eslint-disable-next-line no-restricted-properties
    process.env.DATABASE_URL = disposable.url;
    // The same escape hatch the Playwright suite uses. `NODE_ENV` is
    // "development" under `pnpm test`, and status mail is refused there on
    // purpose — the delivery cycle rejects a hackathon audience in development
    // and would mark every send failed. Set before the dynamic imports below,
    // because `isBladeE2E` is read at module load.
    // eslint-disable-next-line no-restricted-properties
    process.env.BLADE_E2E_AUTH = "true";

    ({ db: client } = await import("@forge/db/client"));
    auth = await import("@forge/db/schemas/auth");
    knightHacks = await import("@forge/db/schemas/knight-hacks");

    // Same assertion as the hackathon guards test, and load-bearing for the
    // same reason: without it a silently-unapplied DATABASE_URL means these
    // tests mutate the shared dev database.
    const { env } = await import("@forge/db/env");
    expect(env.DATABASE_URL).toBe(disposable.url);

    await client
      .insert(auth.User)
      .values({ discordUserId: "discord-officer", id: OFFICER_USER });
    await client.insert(auth.Roles).values({
      discordRoleId: "990000000000000911",
      id: OFFICER_ROLE,
      name: "Officers",
      permissions: permissionBitstring("IS_OFFICER"),
    });
    await client
      .insert(auth.Permissions)
      .values({ roleId: OFFICER_ROLE, userId: OFFICER_USER });

    /*
      Relative to now, not a fixed year. `assertHackathonNotEnded` gates
      `setStatus`, `previewBulk` and `confirmBulk`, so a hard-coded `endDate`
      turns most of this file red on a date — and the failure looks like a
      readiness or blacklist regression, because those tests assert only
      `PRECONDITION_FAILED`, which an ended hackathon also throws.
    */
    const window = {
      applicationDeadline: since(29),
      applicationOpen: since(-2),
      confirmationDeadline: since(43),
      endDate: since(61),
      startDate: since(59),
      theme: "Guards",
    };
    await client.insert(knightHacks.Hackathon).values([
      { ...window, displayName: "Ready", id: READY_HACKATHON, name: "ready" },
      {
        ...window,
        displayName: "Unready",
        id: UNREADY_HACKATHON,
        name: "unready",
      },
    ]);

    await client.insert(knightHacks.EmailTemplate).values({
      createdBy: OFFICER_USER,
      domain: "hackathon",
      id: TEMPLATE_ID,
      kind: "code",
      name: "Status mail",
      normalizedName: "status mail",
      updatedBy: OFFICER_USER,
    });
    await client.insert(knightHacks.EmailTemplateRevision).values({
      compiledHtml: "<!doctype html><html><body><p>Hello</p></body></html>",
      compiledText: "Hello",
      createdBy: OFFICER_USER,
      id: REVISION_ID,
      personalizationContract: [],
      publishedAt: new Date(),
      source:
        'import { Container, Html, Text } from "@react-email/components";\n\nexport default (\n  <Html>\n    <Container>\n      <Text>Hello</Text>\n    </Container>\n  </Html>\n);\n',
      state: "published",
      templateId: TEMPLATE_ID,
      version: 1,
    });

    // Ready hackathon: all six. Unready: five, so exactly one is missing.
    const sendingStatuses = [
      "withdrawn",
      "pending",
      "accepted",
      "waitlisted",
      "confirmed",
      "denied",
    ] as const;
    await client.insert(knightHacks.HackathonStatusEmail).values(
      sendingStatuses.map((status) => ({
        hackathonId: READY_HACKATHON,
        status,
        subject: `Your ${status} update`,
        templateId: TEMPLATE_ID,
      })),
    );
    await client.insert(knightHacks.HackathonStatusEmail).values(
      sendingStatuses.slice(0, 5).map((status) => ({
        hackathonId: UNREADY_HACKATHON,
        status,
        subject: `Your ${status} update`,
        templateId: TEMPLATE_ID,
      })),
    );

    const hackerFixture = (id: string, suffix: string) => ({
      discordUser: `hacker-${suffix}`,
      dob: "2006-01-01",
      email: `hacker-${suffix}@example.test`,
      firstName: "Test",
      gradDate: "2030-05-01",
      id,
      lastName: suffix,
      levelOfStudy: "Undergraduate University (3+ year)" as const,
      phoneNumber: "0000000000",
      school: "University of Central Florida" as const,
      shirtSize: "M" as const,
      userId: id,
    });

    await client.insert(auth.User).values(
      HACKER_SUFFIXES.map(([id, suffix]) => ({
        id,
        discordUserId: `discord-${suffix}`,
      })),
    );
    await seedHackerProfiles(client, [
      hackerFixture(PLAIN_HACKER, "plain"),
      hackerFixture(BLOCKED_HACKER, "blocked"),
      hackerFixture(UNREADY_HACKER, "unready"),
      hackerFixture(SECOND_HACKER, "second"),
    ]);

    await client.insert(knightHacks.HackerAttendee).values([
      {
        hackathonId: READY_HACKATHON,
        profileId: PLAIN_HACKER,
        profileRevisionId: PLAIN_HACKER,
        id: PLAIN_ATTENDEE,
        status: "pending",
      },
      {
        blacklistReason: "Repeated code of conduct violations.",
        blacklistedAt: new Date(),
        blacklistedBy: OFFICER_USER,
        hackathonId: READY_HACKATHON,
        profileId: BLOCKED_HACKER,
        profileRevisionId: BLOCKED_HACKER,
        id: BLACKLISTED_ATTENDEE,
        status: "pending",
      },
      {
        hackathonId: UNREADY_HACKATHON,
        profileId: UNREADY_HACKER,
        profileRevisionId: UNREADY_HACKER,
        id: UNREADY_ATTENDEE,
        status: "pending",
      },
      {
        hackathonId: READY_HACKATHON,
        profileId: SECOND_HACKER,
        profileRevisionId: SECOND_HACKER,
        id: SECOND_ATTENDEE,
        status: "pending",
      },
    ]);

    caller = await officerCaller();
  }, 120_000);

  // Reset after every test, not on the success path of each one. A reset that
  // only runs when the assertions pass means the first failure mutates shared
  // rows and poisons everything after it — and a readiness test can then pass
  // for the wrong reason, because the blacklist guard throws the identical
  // PRECONDITION_FAILED code.
  afterEach(async () => {
    // Restore revision one after officer edits so later tests start with the original email.
    await client
      .update(knightHacks.HackerAttendee)
      .set({ profileRevisionId: PLAIN_HACKER })
      .where(eq(knightHacks.HackerAttendee.profileId, PLAIN_HACKER));
    await client
      .delete(knightHacks.HackerProfileRevision)
      .where(
        and(
          eq(knightHacks.HackerProfileRevision.profileId, PLAIN_HACKER),
          gt(knightHacks.HackerProfileRevision.revision, 1),
        ),
      );
    await client
      .update(knightHacks.HackerProfile)
      .set({
        revision: 1,
        email: "hacker-plain@example.test",
        phoneNumber: "0000000000",
      })
      .where(eq(knightHacks.HackerProfile.id, PLAIN_HACKER));
    await client
      .update(auth.Roles)
      .set({ permissions: permissionBitstring("IS_OFFICER") })
      .where(eq(auth.Roles.id, OFFICER_ROLE));
    await client
      .update(knightHacks.HackerAttendee)
      .set({ isFirstTime: false, survey1: "", survey2: "" })
      .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
    // Date of birth, which the age tests move.
    await client
      .update(knightHacks.HackerAttendee)
      .set({ ageAtApplication: 20 })
      .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
    await client
      .update(knightHacks.HackerProfileRevision)
      .set({ dob: "2006-01-01" })
      .where(eq(knightHacks.HackerProfileRevision.id, PLAIN_HACKER));
    // Emails too. The duplicate-email test rewrites one, and restoring it in the
    // test body means a failure before that line leaks the collision into every
    // later test — which today is masked only by declaration order, since the
    // one test that would break happens to be declared earlier in the file.
    for (const [id, suffix] of HACKER_SUFFIXES) {
      await client
        .update(knightHacks.HackerProfileRevision)
        .set({ email: `hacker-${suffix}@example.test` })
        .where(eq(knightHacks.HackerProfileRevision.id, id));
    }
    // Template health, for the same reason as the emails: these two restores
    // used to sit after the assertion in their own tests, so a failure there
    // cascaded into the positive control and the send test. Both happen to be
    // declared later in the file today, which is the only thing that kept it
    // from mattering.
    await client
      .update(knightHacks.EmailTemplate)
      .set({ archivedAt: null })
      .where(eq(knightHacks.EmailTemplate.id, TEMPLATE_ID));
    await client
      .update(knightHacks.EmailTemplateRevision)
      .set({ state: "published" })
      .where(eq(knightHacks.EmailTemplateRevision.id, REVISION_ID));
    // The ended-gate test moves this hackathon into the past.
    await client
      .update(knightHacks.Hackathon)
      .set({ endDate: since(61) })
      .where(eq(knightHacks.Hackathon.id, READY_HACKATHON));
    await client
      .update(knightHacks.HackerAttendee)
      .set({
        checkedInAt: null,
        checkedInBy: null,
        isVip: false,
        lastStatusSendId: null,
        status: "pending",
      })
      .where(eq(knightHacks.HackerAttendee.hackathonId, READY_HACKATHON));
    await client
      .update(knightHacks.HackerAttendee)
      .set({
        blacklistReason: null,
        blacklistedAt: null,
        blacklistedBy: null,
        checkedInAt: null,
        checkedInBy: null,
        lastStatusSendId: null,
        status: "pending",
      })
      .where(eq(knightHacks.HackerAttendee.id, UNREADY_ATTENDEE));
    await client
      .update(knightHacks.HackerAttendee)
      .set({
        blacklistReason: "Repeated code of conduct violations.",
        blacklistedAt: new Date(),
        blacklistedBy: OFFICER_USER,
      })
      .where(eq(knightHacks.HackerAttendee.id, BLACKLISTED_ATTENDEE));
    await client
      .update(knightHacks.HackerAttendee)
      .set({
        blacklistReason: null,
        blacklistedAt: null,
        blacklistedBy: null,
        survey1: null,
        survey2: null,
      })
      .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
    await client.delete(knightHacks.EmailSendRecipient);
    await client.delete(knightHacks.EmailSend);
  });

  it.each([
    {
      label: "application answers",
      survey1: "First paragraph.\n\nSecond paragraph.",
      survey2: "Build with friends.",
    },
    { label: "missing answers", survey1: null, survey2: null },
    { label: "intentionally empty answers", survey1: "", survey2: "" },
  ])("returns $label in applicant details", async ({ survey1, survey2 }) => {
    await client
      .update(knightHacks.HackerAttendee)
      .set({ survey1, survey2 })
      .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));

    const detail = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });
    expect(detail.survey1).toBe(survey1 ?? "");
    expect(detail.survey2).toBe(survey2 ?? "");
    const roster = await caller.hacker.listForHackathon({
      hackathonId: READY_HACKATHON,
    });
    expect(
      roster.hackers.find((row) => row.attendeeId === PLAIN_ATTENDEE),
    ).not.toHaveProperty("survey1");
  });

  describe("delegated hacker permissions", () => {
    it.each(["READ_HACKERS", "EDIT_HACKERS"] as const)(
      "%s reads real applicants and attendance without the blacklist",
      async (permission) => {
        await client
          .update(auth.Roles)
          .set({ permissions: permissionBitstring(permission) })
          .where(eq(auth.Roles.id, OFFICER_ROLE));
        const options = await caller.hacker.listHackathonOptions();
        expect(options.hackathons.map((row) => row.id)).toContain(
          READY_HACKATHON,
        );
        const roster = await caller.hacker.listForHackathon({
          hackathonId: READY_HACKATHON,
        });
        expect(roster.hackers).toHaveLength(3);
        for (const row of roster.hackers) {
          expect(row).toMatchObject({
            blacklisted: null,
            blacklistedAt: null,
            blacklistReason: null,
          });
        }
        const detail = await caller.hacker.get({
          attendeeId: BLACKLISTED_ATTENDEE,
        });
        expect(detail).toMatchObject({
          firstName: "Test",
          email: "hacker-blocked@example.test",
          blacklisted: null,
          blacklistedAt: null,
          blacklistReason: null,
        });
        await expect(
          caller.hacker.statusCounts({ hackathonId: READY_HACKATHON }),
        ).resolves.toMatchObject({ total: 3 });
        const filters = await caller.hacker.filterOptions({
          hackathonId: READY_HACKATHON,
        });
        expect(filters.schools).toContain("University of Central Florida");
        await expect(
          caller.hackathonEvent.listHackerEventAttendance({
            attendeeId: PLAIN_ATTENDEE,
            hackathonId: READY_HACKATHON,
          }),
        ).resolves.toMatchObject({ rows: [] });
      },
    );

    it("keeps Checked-In applicants officer-only in roster reads", async () => {
      await client
        .update(knightHacks.HackerAttendee)
        .set({ status: "checkedin" })
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
      await client
        .update(auth.Roles)
        .set({ permissions: permissionBitstring("READ_HACKERS") })
        .where(eq(auth.Roles.id, OFFICER_ROLE));

      const roster = await caller.hacker.listForHackathon({
        hackathonId: READY_HACKATHON,
      });
      expect(roster.hackers.map((row) => row.attendeeId)).not.toContain(
        PLAIN_ATTENDEE,
      );
      await expect(
        caller.hacker.statusCounts({ hackathonId: READY_HACKATHON }),
      ).resolves.toMatchObject({ total: 2 });
      await expect(
        caller.hacker.listForHackathon({
          filter: { status: "checkedin" },
          hackathonId: READY_HACKATHON,
        }),
      ).resolves.toMatchObject({ hackers: [] });
      await expect(
        caller.hacker.get({ attendeeId: PLAIN_ATTENDEE }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });

      await client
        .update(auth.Roles)
        .set({ permissions: permissionBitstring("IS_OFFICER") })
        .where(eq(auth.Roles.id, OFFICER_ROLE));
      await expect(
        caller.hacker.listForHackathon({
          filter: { status: "checkedin" },
          hackathonId: READY_HACKATHON,
        }),
      ).resolves.toMatchObject({
        hackers: [expect.objectContaining({ attendeeId: PLAIN_ATTENDEE })],
      });
    });

    it("keeps blacklist details available to officers", async () => {
      await expect(
        caller.hacker.get({ attendeeId: BLACKLISTED_ATTENDEE }),
      ).resolves.toMatchObject({
        blacklisted: true,
        blacklistReason: "Repeated code of conduct violations.",
      });
    });

    it("lets an editor update an application and queue its status mail", async () => {
      await client
        .update(auth.Roles)
        .set({ permissions: permissionBitstring("EDIT_HACKERS") })
        .where(eq(auth.Roles.id, OFFICER_ROLE));
      await expect(
        caller.hacker.updateProfile({
          expectedRevision: 1,
          attendeeId: PLAIN_ATTENDEE,
          email: "updated-hacker@example.test",
        }),
      ).resolves.toMatchObject({ updated: true });
      await expect(
        caller.hacker.setStatus({
          attendeeId: PLAIN_ATTENDEE,
          status: "accepted",
        }),
      ).resolves.toMatchObject({ status: "accepted" });
      const row = await client.query.HackerAttendee.findFirst({
        where: eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE),
      });
      expect(row?.status).toBe("accepted");
      expect(row?.lastStatusSendId).not.toBeNull();
    });

    it("does not let a delegated editor check in hackers", async () => {
      await client
        .update(auth.Roles)
        .set({ permissions: permissionBitstring("EDIT_HACKERS") })
        .where(eq(auth.Roles.id, OFFICER_ROLE));

      for (const operation of ["previewBulk", "confirmBulk"] as const) {
        await expect(
          caller.hacker[operation]({
            attendeeIds: [PLAIN_ATTENDEE],
            hackathonId: READY_HACKATHON,
            status: "checkedin",
          }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    });

    it("preserves blacklist safeguards without disclosing them to editors", async () => {
      await client
        .update(auth.Roles)
        .set({ permissions: permissionBitstring("EDIT_HACKERS") })
        .where(eq(auth.Roles.id, OFFICER_ROLE));
      await expect(
        caller.hacker.setStatus({
          attendeeId: BLACKLISTED_ATTENDEE,
          status: "accepted",
        }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message: "This status change requires officer review.",
      });
      await expect(
        caller.hacker.deleteApplication({
          attendeeId: BLACKLISTED_ATTENDEE,
          confirmed: true,
        }),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "Deleting this application requires officer review.",
      });
      for (const operation of ["previewBulk", "confirmBulk"] as const) {
        // Both the all-skipped and mixed-result response paths must redact.
        for (const attendeeIds of [
          [BLACKLISTED_ATTENDEE],
          [BLACKLISTED_ATTENDEE, PLAIN_ATTENDEE],
        ]) {
          const result = await caller.hacker[operation]({
            attendeeIds,
            hackathonId: READY_HACKATHON,
            status: "accepted",
          });
          expect(result.skipped).toEqual([
            {
              attendeeId: BLACKLISTED_ATTENDEE,
              name: "Test blocked",
              reason: null,
            },
          ]);
        }
      }
      await expect(
        caller.hacker.previewBulkDelete({
          attendeeIds: [BLACKLISTED_ATTENDEE],
          hackathonId: READY_HACKATHON,
        }),
      ).resolves.toEqual({
        deleting: [],
        skipped: [
          {
            attendeeId: BLACKLISTED_ATTENDEE,
            name: "Test blocked",
            reason: null,
          },
        ],
      });
      await expect(
        caller.hacker.confirmBulkDelete({
          attendeeIds: [BLACKLISTED_ATTENDEE],
          confirmed: true,
          hackathonId: READY_HACKATHON,
          previewedAttendeeIds: [],
        }),
      ).resolves.toMatchObject({ deletedCount: 0 });
      const blocked = await client.query.HackerAttendee.findFirst({
        where: eq(knightHacks.HackerAttendee.id, BLACKLISTED_ATTENDEE),
      });
      expect(blocked?.blacklistedAt).not.toBeNull();
      expect(blocked?.status).toBe("pending");
    });
  });

  afterAll(async () => {
    // Pool first, then drop. Dropping a database with live connections makes
    // Postgres terminate them, and vitest reports the resulting FATAL as an
    // unhandled error that buries the actual results.
    await client.$client.end().catch(() => undefined);
    await disposable?.drop();
  });

  describe("TC-NEG-005: the readiness gate", () => {
    it("refuses a transition that would send, naming the shortfall", async () => {
      await expect(
        caller.hacker.setStatus({
          attendeeId: UNREADY_ATTENDEE,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

      const [row] = await client
        .select({ status: knightHacks.HackerAttendee.status })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, UNREADY_ATTENDEE));
      expect(row?.status).toBe("pending");
    });

    it("still allows blacklisting on an unconfigured hackathon", async () => {
      // AC-006: only mail-sending transitions are gated. Triaging a
      // half-configured hackathon is legitimate work.
      await expect(
        caller.hacker.setBlacklist({
          attendeeId: UNREADY_ATTENDEE,
          blacklisted: true,
          reason: "Testing that triage still works.",
        }),
      ).resolves.toMatchObject({ blacklisted: true });
    });

    it("positive control: a configured hackathon allows the same transition", async () => {
      // Without this the gate could refuse everything and every case above
      // would still pass.
      await expect(
        caller.hacker.setStatus({
          attendeeId: PLAIN_ATTENDEE,
          status: "waitlisted",
        }),
      ).resolves.toMatchObject({ status: "waitlisted" });
    });
  });

  describe("TC-NEG-002: the blacklist guard", () => {
    it("refuses to accept a blacklisted applicant", async () => {
      await expect(
        caller.hacker.setStatus({
          attendeeId: BLACKLISTED_ATTENDEE,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

      const [row] = await client
        .select({ status: knightHacks.HackerAttendee.status })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, BLACKLISTED_ATTENDEE));
      expect(row?.status).toBe("pending");
    });

    it("AC-013: still allows a capacity reject", async () => {
      // The one transition a blacklisted applicant can make — it is how they
      // leave the funnel.
      await expect(
        caller.hacker.setStatus({
          attendeeId: BLACKLISTED_ATTENDEE,
          status: "denied",
        }),
      ).resolves.toMatchObject({ status: "denied" });
    });

    it("AC-014: skips a blacklisted applicant in bulk and names them", async () => {
      const result = await caller.hacker.confirmBulk({
        attendeeIds: [PLAIN_ATTENDEE, BLACKLISTED_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      // Best-effort: the eligible one still moved.
      expect(result.movedCount).toBe(1);
      expect(result.skipped).toEqual([
        expect.objectContaining({
          attendeeId: BLACKLISTED_ATTENDEE,
          reason: "blacklisted",
        }),
      ]);
    });
  });

  describe("TC-010: blacklisting is orthogonal to status", () => {
    it("does not change status and requires a reason", async () => {
      await caller.hacker.setBlacklist({
        attendeeId: PLAIN_ATTENDEE,
        blacklisted: true,
        reason: "Under review.",
      });

      const [row] = await client
        .select({
          blacklistReason: knightHacks.HackerAttendee.blacklistReason,
          blacklistedAt: knightHacks.HackerAttendee.blacklistedAt,
          blacklistedBy: knightHacks.HackerAttendee.blacklistedBy,
          status: knightHacks.HackerAttendee.status,
        })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));

      // The whole point: the applicant sits exactly where they were.
      expect(row?.status).toBe("pending");
      expect(row?.blacklistedAt).not.toBeNull();
      expect(row?.blacklistedBy).toBe(OFFICER_USER);
      expect(row?.blacklistReason).toBe("Under review.");
    });
  });

  describe("gaps the first review found", () => {
    it("checks in selected hackers without requiring or sending email", async () => {
      await client
        .update(knightHacks.HackerProfileRevision)
        .set({ email: "   " })
        .where(eq(knightHacks.HackerProfileRevision.id, UNREADY_HACKER));
      const input = {
        attendeeIds: [UNREADY_ATTENDEE],
        hackathonId: UNREADY_HACKATHON,
        status: "checkedin" as const,
      };

      await expect(caller.hacker.previewBulk(input)).resolves.toMatchObject({
        sending: [expect.objectContaining({ attendeeId: UNREADY_ATTENDEE })],
        skipped: [],
      });
      const result = await caller.hacker.confirmBulk(input);

      expect(result).toMatchObject({
        movedCount: 1,
        sendId: null,
        skipped: [],
        withheldCount: 0,
      });
      const [attendee] = await client
        .select({
          checkedInAt: knightHacks.HackerAttendee.checkedInAt,
          checkedInBy: knightHacks.HackerAttendee.checkedInBy,
          lastStatusSendId: knightHacks.HackerAttendee.lastStatusSendId,
          status: knightHacks.HackerAttendee.status,
        })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, UNREADY_ATTENDEE));
      expect(attendee?.checkedInAt).toBeInstanceOf(Date);
      expect(attendee).toMatchObject({
        checkedInBy: OFFICER_USER,
        lastStatusSendId: null,
        status: "checkedin",
      });
      await expect(
        client.select().from(knightHacks.EmailSend),
      ).resolves.toEqual([]);
    });

    it.each(["single", "bulk"] as const)(
      "removes revoked team owners through %s status changes",
      async (mode) => {
        await client
          .update(knightHacks.HackerAttendee)
          .set({ status: "confirmed" })
          .where(
            inArray(knightHacks.HackerAttendee.id, [
              PLAIN_ATTENDEE,
              SECOND_ATTENDEE,
            ]),
          );
        const [team] = await client
          .insert(knightHacks.HackerTeam)
          .values({ hackathonId: READY_HACKATHON, name: "Status departure" })
          .returning();
        if (!team) throw new Error("Missing team fixture");
        await client.insert(knightHacks.HackerTeamMember).values([
          {
            attendeeId: PLAIN_ATTENDEE,
            hackathonId: READY_HACKATHON,
            teamId: team.id,
            role: "owner",
          },
          {
            attendeeId: SECOND_ATTENDEE,
            hackathonId: READY_HACKATHON,
            teamId: team.id,
            role: "member",
          },
        ]);
        if (mode === "single")
          await caller.hacker.setStatus({
            attendeeId: PLAIN_ATTENDEE,
            status: "denied",
          });
        else
          await caller.hacker.confirmBulk({
            attendeeIds: [PLAIN_ATTENDEE],
            hackathonId: READY_HACKATHON,
            status: "denied",
          });
        expect(
          await client
            .select()
            .from(knightHacks.HackerTeamMember)
            .where(eq(knightHacks.HackerTeamMember.teamId, team.id)),
        ).toMatchObject([{ attendeeId: SECOND_ATTENDEE, role: "owner" }]);
        await caller.hacker.setStatus({
          attendeeId: SECOND_ATTENDEE,
          status: "denied",
        });
        expect(
          await client
            .select()
            .from(knightHacks.HackerTeam)
            .where(eq(knightHacks.HackerTeam.id, team.id)),
        ).toEqual([]);
      },
    );

    it("requires the allocation-aware check-in flow for team members", async () => {
      const [team] = await client
        .insert(knightHacks.HackerTeam)
        .values({ hackathonId: READY_HACKATHON, name: "Bulk guard" })
        .returning();
      if (!team) throw new Error("Missing team fixture");
      await client.insert(knightHacks.HackerTeamMember).values({
        attendeeId: PLAIN_ATTENDEE,
        hackathonId: READY_HACKATHON,
        teamId: team.id,
        role: "owner",
      });
      const input = {
        attendeeIds: [PLAIN_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "checkedin" as const,
      };
      await expect(caller.hacker.previewBulk(input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      await expect(caller.hacker.confirmBulk(input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      const [attendee] = await client
        .select()
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
      expect(attendee?.checkedInAt).toBeNull();
      await client
        .delete(knightHacks.HackerTeam)
        .where(eq(knightHacks.HackerTeam.id, team.id));
    });

    it("confirmBulk refuses on an unconfigured hackathon", async () => {
      // The readiness gate on the bulk path had a positive control and no
      // negative case, so deleting it entirely left the suite green while an
      // officer could mail two hundred people from a half-configured
      // hackathon.
      await expect(
        caller.hacker.confirmBulk({
          attendeeIds: [UNREADY_ATTENDEE],
          hackathonId: UNREADY_HACKATHON,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

      const sends = await client.select().from(knightHacks.EmailSend);
      expect(sends).toHaveLength(0);
    });

    it("TC-007: a bulk of many produces exactly one send", async () => {
      const result = await caller.hacker.confirmBulk({
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      // One campaign carrying everyone, not one per person. Cited by the
      // original test and never actually asserted.
      const sends = await client.select().from(knightHacks.EmailSend);
      expect(sends).toHaveLength(1);
      expect(sends[0]?.finalRecipientCount).toBe(2);
      expect(result.movedCount).toBe(2);

      const recipients = await client
        .select()
        .from(knightHacks.EmailSendRecipient);
      expect(recipients).toHaveLength(2);
    });

    it("a bulk that skips someone does not move them in the database", async () => {
      // The result object reporting "skipped" is not the same as the row being
      // left alone. Changing the update predicate to the full input list would
      // flip a blacklisted applicant while the result still read honestly.
      await caller.hacker.confirmBulk({
        attendeeIds: [PLAIN_ATTENDEE, BLACKLISTED_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      const [blocked] = await client
        .select({ status: knightHacks.HackerAttendee.status })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, BLACKLISTED_ATTENDEE));
      expect(blocked?.status).toBe("pending");
    });

    it("blacklisting sends no mail", async () => {
      // An applicant emailed about their own blacklisting would be a
      // disclosure of officer-tier data.
      await caller.hacker.setBlacklist({
        attendeeId: PLAIN_ATTENDEE,
        blacklisted: true,
        reason: "Under review.",
      });

      const sends = await client.select().from(knightHacks.EmailSend);
      expect(sends).toHaveLength(0);
    });

    it("refuses a transition to the status the applicant already holds", async () => {
      await caller.hacker.setStatus({
        attendeeId: PLAIN_ATTENDEE,
        status: "accepted",
      });

      await expect(
        caller.hacker.setStatus({
          attendeeId: PLAIN_ATTENDEE,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

      // One send, not two. A double-click must not mail twice.
      const sends = await client.select().from(knightHacks.EmailSend);
      expect(sends).toHaveLength(1);
    });

    it("skips an applicant already at the target status in bulk", async () => {
      await caller.hacker.setStatus({
        attendeeId: PLAIN_ATTENDEE,
        status: "accepted",
      });

      const result = await caller.hacker.confirmBulk({
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      expect(result.movedCount).toBe(1);
      expect(result.skipped).toEqual([
        expect.objectContaining({
          attendeeId: PLAIN_ATTENDEE,
          reason: "already",
        }),
      ]);
    });

    it("collapses a duplicated id rather than aborting the bulk", async () => {
      // `EmailSendRecipient` is unique on (sendId, normalizedEmail), so a
      // repeated id would otherwise surface as a raw constraint violation.
      const result = await caller.hacker.confirmBulk({
        attendeeIds: [PLAIN_ATTENDEE, PLAIN_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      expect(result.movedCount).toBe(1);
      const recipients = await client
        .select()
        .from(knightHacks.EmailSendRecipient);
      expect(recipients).toHaveLength(1);
    });

    it("names the shortfall rather than only refusing", async () => {
      // Both the readiness gate and the blacklist guard throw
      // PRECONDITION_FAILED, so asserting the code alone cannot tell them
      // apart — and the count is the only thing telling an officer what to fix.
      await expect(
        caller.hacker.setStatus({
          attendeeId: UNREADY_ATTENDEE,
          status: "accepted",
        }),
      ).rejects.toThrow(/5 of 6 status emails/);
    });
  });

  describe("TC-002/TC-017: the filters execute", () => {
    // These exist because every array filter shipped generating invalid SQL —
    // `= any(($1, $2))` rather than a Postgres array — and 500'd on the first
    // school an officer ticked. Nothing caught it: the access test calls
    // `listForHackathon` with no filter, and no other test named these fields.
    // Executing each one against real SQL is the only thing that would have.
    it("filters by school", async () => {
      const result = await caller.hacker.listForHackathon({
        filter: { schools: ["University of Central Florida"] },
        hackathonId: READY_HACKATHON,
      });
      expect(result.hackers.length).toBeGreaterThan(0);

      const none = await caller.hacker.listForHackathon({
        filter: { schools: ["A School Nobody Attends"] },
        hackathonId: READY_HACKATHON,
      });
      expect(none.hackers).toHaveLength(0);
    });

    /**
     * Every new facet, executed against real SQL.
     *
     * The array filters shipped once generating `= any(($1, $2))` instead of a
     * Postgres array and 500'd on the first value an officer ticked. Adding five
     * more facets adds five more chances to do it again, and a filter that
     * throws — or worse, silently matches nothing — looks to an officer like a
     * hackathon where nobody fits.
     */
    it.each([
      ["majors", "Computer Science", "Underwater Basket Weaving"],
      ["genders", "Prefer not to answer", "Not A Gender"],
      ["shirtSizes", "M", "XXXXL"],
    ] as const)("filters by %s", async (field, present, absent) => {
      const matching = await caller.hacker.listForHackathon({
        filter: { [field]: [present] },
        hackathonId: READY_HACKATHON,
      });
      expect(matching.hackers.length).toBeGreaterThan(0);

      const none = await caller.hacker.listForHackathon({
        filter: { [field]: [absent] },
        hackathonId: READY_HACKATHON,
      });
      expect(none.hackers).toHaveLength(0);
    });

    it("filters by an age range and by dietary needs", async () => {
      const inRange = await caller.hacker.listForHackathon({
        filter: { ageMax: 30, ageMin: 18 },
        hackathonId: READY_HACKATHON,
      });
      expect(inRange.hackers.length).toBeGreaterThan(0);

      const impossible = await caller.hacker.listForHackathon({
        filter: { ageMin: 99 },
        hackathonId: READY_HACKATHON,
      });
      expect(impossible.hackers).toHaveLength(0);

      // The fixtures state no dietary needs, so the two halves must partition.
      const withNeeds = await caller.hacker.listForHackathon({
        filter: { hasDietaryNeeds: true },
        hackathonId: READY_HACKATHON,
      });
      const without = await caller.hacker.listForHackathon({
        filter: { hasDietaryNeeds: false },
        hackathonId: READY_HACKATHON,
      });
      const all = await caller.hacker.listForHackathon({
        filter: {},
        hackathonId: READY_HACKATHON,
      });
      expect(withNeeds.hackers.length + without.hackers.length).toBe(
        all.hackers.length,
      );
    });

    it("filters by first hackathon in both directions", async () => {
      await client
        .update(knightHacks.HackerAttendee)
        .set({ isFirstTime: true })
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));

      const first = await caller.hacker.listForHackathon({
        filter: { isFirstTime: true },
        hackathonId: READY_HACKATHON,
      });
      expect(first.hackers.map((row) => row.attendeeId)).toContain(
        PLAIN_ATTENDEE,
      );

      // A null has never been answered, which is not the same as "no" — but for
      // the purpose of "who is returning" it has to fall on one side, and the
      // roster treats an unanswered question as not a declared first-timer.
      const returning = await caller.hacker.listForHackathon({
        filter: { isFirstTime: false },
        hackathonId: READY_HACKATHON,
      });
      expect(returning.hackers.map((row) => row.attendeeId)).not.toContain(
        PLAIN_ATTENDEE,
      );
      expect(
        first.hackers.length + returning.hackers.length,
      ).toBeGreaterThanOrEqual(1);
    });

    it("combines facets with AND", async () => {
      // Within a facet the values are OR; across facets they are AND. Getting
      // that backwards would widen a capacity filter instead of narrowing it.
      const both = await caller.hacker.listForHackathon({
        filter: {
          majors: ["Computer Science"],
          schools: ["A School Nobody Attends"],
        },
        hackathonId: READY_HACKATHON,
      });
      expect(both.hackers).toHaveLength(0);
    });

    it("offers only values this hackathon's applicants actually have", async () => {
      const options = await caller.hacker.filterOptions({
        hackathonId: READY_HACKATHON,
      });

      // Offering the whole enum would list a hundred majors nobody applied
      // with, and picking one returns an empty roster with no explanation.
      expect(options.majors).toEqual(["Computer Science"]);
      expect(options.genders.length).toBeGreaterThan(0);
      expect(options.shirtSizes).toEqual(["M"]);
      expect(options.racesOrEthnicities.length).toBeGreaterThan(0);
    });

    it("filters by a single school and by several", async () => {
      // One value and many take different SQL shapes; the broken version failed
      // differently for each, so both are pinned.
      for (const schools of [
        ["University of Central Florida"],
        ["University of Central Florida", "University of Florida"],
      ]) {
        const result = await caller.hacker.listForHackathon({
          filter: { schools },
          hackathonId: READY_HACKATHON,
        });
        expect(result.hackers.length).toBeGreaterThan(0);
      }
    });

    it("filters by level of study, graduation year, and term", async () => {
      const level = await caller.hacker.listForHackathon({
        filter: { levelsOfStudy: ["Undergraduate University (3+ year)"] },
        hackathonId: READY_HACKATHON,
      });
      expect(level.hackers.length).toBeGreaterThan(0);

      // Fixtures graduate 2030-05-01 — May, so Spring.
      const year = await caller.hacker.listForHackathon({
        filter: { graduationYears: [2030] },
        hackathonId: READY_HACKATHON,
      });
      expect(year.hackers.length).toBeGreaterThan(0);

      const spring = await caller.hacker.listForHackathon({
        filter: { graduationTerms: ["Spring"] },
        hackathonId: READY_HACKATHON,
      });
      expect(spring.hackers.length).toBeGreaterThan(0);

      const fall = await caller.hacker.listForHackathon({
        filter: { graduationTerms: ["Fall"] },
        hackathonId: READY_HACKATHON,
      });
      expect(fall.hackers).toHaveLength(0);
    });

    it("filters compose as AND", async () => {
      const both = await caller.hacker.listForHackathon({
        filter: {
          graduationTerms: ["Fall"],
          schools: ["University of Central Florida"],
        },
        hackathonId: READY_HACKATHON,
      });
      // The school matches and the term does not, so an AND returns nothing.
      // An OR would return every UCF applicant.
      expect(both.hackers).toHaveLength(0);
    });

    it("statusCounts keeps every bucket when a status is selected", async () => {
      // It groups *by* status, so applying the status filter collapsed the
      // result to one bucket and rendered every other tab as zero.
      const counts = await caller.hacker.statusCounts({
        filter: { status: "accepted" },
        hackathonId: READY_HACKATHON,
      });
      expect(counts.byStatus.pending).toBeGreaterThan(0);
    });

    it("filterOptions offers only values present in this hackathon", async () => {
      const options = await caller.hacker.filterOptions({
        hackathonId: READY_HACKATHON,
      });
      expect(options.schools).toEqual(["University of Central Florida"]);
      expect(options.graduationYears).toEqual([2030]);
    });
  });

  describe("two applicants sharing an email", () => {
    // `HackerProfileRevision.email` is not unique, and `EmailSendRecipient` is unique on
    // (sendId, normalizedEmail) — so only one of them could ever be mailed.
    // Collapsing silently meant the second person moved to accepted, was never
    // told, and never appeared in the Delivery pane either, because the send
    // they pointed at had succeeded.
    it("reports the duplicate rather than moving them unmailed", async () => {
      await client
        .update(knightHacks.HackerProfileRevision)
        .set({ email: "hacker-plain@example.test" })
        .where(eq(knightHacks.HackerProfileRevision.id, SECOND_HACKER));

      const result = await caller.hacker.confirmBulk({
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      expect(result.movedCount).toBe(1);
      expect(result.skipped).toEqual([
        expect.objectContaining({
          attendeeId: SECOND_ATTENDEE,
          reason: "duplicate_email",
        }),
      ]);

      // The one that was skipped must not have moved.
      const [second] = await client
        .select({ status: knightHacks.HackerAttendee.status })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, SECOND_ATTENDEE));
      expect(second?.status).toBe("pending");

      // And the recipient count matches what was actually sent.
      const recipients = await client
        .select()
        .from(knightHacks.EmailSendRecipient);
      expect(recipients).toHaveLength(1);
    });
  });

  describe("age", () => {
    /**
     * Stored age is what someone declared when they applied and is never aged
     * up — the application lives in the legacy site, which has no reason to come
     * back on anyone's birthday. Two thirds of the real roster is stale because
     * of it, always understated.
     */
    it("is derived from the date of birth, not read from the stored column", async () => {
      // Born twenty years ago yesterday: their birthday has passed, so a stored
      // age of 19 is exactly the drift this replaces.
      const born = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
      born.setFullYear(born.getFullYear() - 20);
      await client
        .update(knightHacks.HackerAttendee)
        .set({ ageAtApplication: 19 })
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
      await client
        .update(knightHacks.HackerProfileRevision)
        .set({ dob: born.toISOString().slice(0, 10) })
        .where(eq(knightHacks.HackerProfileRevision.id, PLAIN_HACKER));

      const detail = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });
      expect(detail.age).toBe(20);
      // The declaration is still on the record; it is simply not what "age"
      // means on this screen.
      expect(detail.ageAtApplication).toBe(19);
    });

    it("filters on the derived age, which a lazy repair could not fix", async () => {
      const born = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
      born.setFullYear(born.getFullYear() - 20);
      await client
        .update(knightHacks.HackerAttendee)
        .set({ ageAtApplication: 19 })
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
      await client
        .update(knightHacks.HackerProfileRevision)
        .set({ dob: born.toISOString().slice(0, 10) })
        .where(eq(knightHacks.HackerProfileRevision.id, PLAIN_HACKER));

      // The filter runs in SQL over rows nobody has read, so repairing on read
      // would leave this applicant out of their own age bracket.
      const twenties = await caller.hacker.listForHackathon({
        filter: { ageMin: 20 },
        hackathonId: READY_HACKATHON,
      });
      expect(twenties.hackers.map((row) => row.attendeeId)).toContain(
        PLAIN_ATTENDEE,
      );

      const teens = await caller.hacker.listForHackathon({
        filter: { ageMax: 19 },
        hackathonId: READY_HACKATHON,
      });
      expect(teens.hackers.map((row) => row.attendeeId)).not.toContain(
        PLAIN_ATTENDEE,
      );
    });
  });

  describe("manual point awards", () => {
    // Deltas rather than a new total, because two officers awarding at the same
    // time must add up instead of overwriting each other.
    it("adds and deducts, and never goes negative", async () => {
      const first = await caller.hacker.awardPoints({
        attendeeId: PLAIN_ATTENDEE,
        delta: 25,
        reason: "Won the hardware challenge.",
      });
      expect(first.points).toBe(25);

      const second = await caller.hacker.awardPoints({
        attendeeId: PLAIN_ATTENDEE,
        delta: -10,
        reason: "Correcting a double award.",
      });
      expect(second.points).toBe(15);

      // A deduction bigger than the balance is a typo, and a negative total is
      // not something an officer can reason about.
      const floored = await caller.hacker.awardPoints({
        attendeeId: PLAIN_ATTENDEE,
        delta: -999,
        reason: "Reset.",
      });
      expect(floored.points).toBe(0);
    });

    it("refuses a zero adjustment and an empty reason", async () => {
      await expect(
        caller.hacker.awardPoints({
          attendeeId: PLAIN_ATTENDEE,
          delta: 0,
          reason: "Nothing.",
        }),
      ).rejects.toThrow();
      await expect(
        caller.hacker.awardPoints({
          attendeeId: PLAIN_ATTENDEE,
          delta: 5,
          reason: "   ",
        }),
      ).rejects.toThrow();
    });
  });

  describe("correcting an application", () => {
    it("lets editors toggle VIP for one hackathon and denies read-only callers", async () => {
      const otherAttendee = "60000000-0000-4000-8000-0000000000ff";
      await client.insert(knightHacks.HackerAttendee).values({
        id: otherAttendee,
        profileId: PLAIN_HACKER,
        profileRevisionId: PLAIN_HACKER,
        hackathonId: UNREADY_HACKATHON,
        status: "pending",
      });
      try {
        await client
          .update(auth.Roles)
          .set({ permissions: permissionBitstring("READ_HACKERS") })
          .where(eq(auth.Roles.id, OFFICER_ROLE));
        await expect(
          caller.hacker.updateProfile({
            expectedRevision: 1,
            attendeeId: PLAIN_ATTENDEE,
            isVip: true,
          }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        await client
          .update(auth.Roles)
          .set({ permissions: permissionBitstring("EDIT_HACKERS") })
          .where(eq(auth.Roles.id, OFFICER_ROLE));
        const before = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });
        await caller.hacker.updateProfile({
          expectedRevision: 1,
          attendeeId: PLAIN_ATTENDEE,
          isVip: true,
        });
        await expect(
          caller.hacker.get({ attendeeId: PLAIN_ATTENDEE }),
        ).resolves.toMatchObject({
          isVip: true,
          points: before.points,
          status: before.status,
          email: before.email,
        });
        await expect(
          caller.hacker.get({ attendeeId: otherAttendee }),
        ).resolves.toMatchObject({ isVip: false });
        await caller.hacker.updateProfile({
          expectedRevision: 1,
          attendeeId: PLAIN_ATTENDEE,
          isVip: false,
        });
        await expect(
          caller.hacker.get({ attendeeId: PLAIN_ATTENDEE }),
        ).resolves.toMatchObject({ isVip: false });
      } finally {
        await client
          .delete(knightHacks.HackerAttendee)
          .where(eq(knightHacks.HackerAttendee.id, otherAttendee));
      }
    });

    it("records one officer revision across open applications and preserves frozen snapshots", async () => {
      const cases = [
        { name: "future", status: "accepted", start: 10 },
        { name: "started", status: "confirmed", start: -1 },
        { name: "withdrawn", status: "withdrawn", start: 10 },
        { name: "denied", status: "denied", start: 10 },
      ] as const;
      const applications = [];
      for (const { name, status, start } of cases) {
        const [event] = await client
          .insert(knightHacks.Hackathon)
          .values({
            name,
            displayName: name,
            theme: "Test",
            applicationOpen: since(-10),
            applicationDeadline: since(-5),
            confirmationDeadline: since(-3),
            startDate: since(start),
            endDate: since(15),
          })
          .returning();
        if (!event) throw new Error("Missing Hackathon");
        const [row] = await client
          .insert(knightHacks.HackerAttendee)
          .values({
            hackathonId: event.id,
            profileId: PLAIN_HACKER,
            profileRevisionId: PLAIN_HACKER,
            status,
          })
          .returning();
        if (!row) throw new Error("Missing application");
        applications.push(row);
      }
      try {
        const email = "corrected@example.test";
        const stale = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });
        if (!stale.editableProfile) throw new Error("Expected edit access");
        await caller.hacker.updateProfile({
          expectedRevision: 1,
          attendeeId: PLAIN_ATTENDEE,
          email,
          isVip: true,
        });
        const [profile] = await client
          .select()
          .from(knightHacks.HackerProfile)
          .where(eq(knightHacks.HackerProfile.id, PLAIN_HACKER));
        expect(profile).toMatchObject({ email, revision: 2 });
        await expect(
          caller.hacker.updateProfile({
            attendeeId: PLAIN_ATTENDEE,
            email: "stale@example.test",
            expectedRevision: stale.editableProfile.revision,
            isVip: false,
          }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
          caller.hacker.get({ attendeeId: PLAIN_ATTENDEE }),
        ).resolves.toMatchObject({
          isVip: true,
          editableProfile: { email, revision: 2 },
        });
        const revisions = await client
          .select()
          .from(knightHacks.HackerProfileRevision)
          .where(eq(knightHacks.HackerProfileRevision.profileId, PLAIN_HACKER))
          .orderBy(knightHacks.HackerProfileRevision.revision);
        expect(revisions).toMatchObject([
          { email: "hacker-plain@example.test" },
          { email, createdBy: OFFICER_USER },
        ]);
        for (const row of applications) {
          const detail = await caller.hacker.get({ attendeeId: row.id });
          expect(detail.editableProfile).toMatchObject({ email, revision: 2 });
          expect(detail.email).toBe(
            row.status === "accepted" ? email : "hacker-plain@example.test",
          );
          expect(detail.isVip).toBe(false);
        }
      } finally {
        await client.delete(knightHacks.Hackathon).where(
          inArray(
            knightHacks.Hackathon.id,
            applications.map((row) => row.hackathonId),
          ),
        );
      }
    });

    it("writes only the fields that were sent", async () => {
      const before = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });

      await caller.hacker.updateProfile({
        expectedRevision: 1,
        attendeeId: PLAIN_ATTENDEE,
        phoneNumber: "4075550100",
      });

      const after = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });
      expect(after.phoneNumber).toBe("4075550100");
      // Everything else has to survive untouched — an officer fixing a phone
      // number must not blank the rest of the application.
      expect(after.email).toBe(before.email);
      expect(after.firstName).toBe(before.firstName);
      expect(after.school).toBe(before.school);
    });

    it("clears dietary needs when asked, and reports a no-op", async () => {
      await caller.hacker.updateProfile({
        expectedRevision: 1,
        attendeeId: PLAIN_ATTENDEE,
        foodAllergies: null,
      });
      const cleared = await caller.hacker.get({ attendeeId: PLAIN_ATTENDEE });
      expect(cleared.foodAllergies).toBeNull();

      // Nothing sent is not an error; it is simply nothing to do.
      const nothing = await caller.hacker.updateProfile({
        expectedRevision: 1,
        attendeeId: PLAIN_ATTENDEE,
      });
      expect(nothing.updated).toBe(false);
    });
  });

  describe("the ended-hackathon gate, server side", () => {
    /**
     * The e2e test asserts the buttons render disabled, which is a claim about
     * `selected.hasEnded` in the browser. Deleting every
     * `assertHackathonNotEnded` call left the whole api suite green — so a
     * refactor could drop the guard, the disabled button would still render,
     * and any caller that reaches the procedure directly (a stale tab, a
     * keyboard activation, a script) would mail last year's applicants.
     */
    it("refuses every sending path once the hackathon is over", async () => {
      await client
        .update(knightHacks.Hackathon)
        .set({ endDate: new Date("2020-01-02T00:00:00Z") })
        .where(eq(knightHacks.Hackathon.id, READY_HACKATHON));

      await expect(
        caller.hacker.setStatus({
          attendeeId: PLAIN_ATTENDEE,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      await expect(
        caller.hacker.previewBulk({
          attendeeIds: [PLAIN_ATTENDEE],
          hackathonId: READY_HACKATHON,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      await expect(
        caller.hacker.confirmBulk({
          attendeeIds: [PLAIN_ATTENDEE],
          hackathonId: READY_HACKATHON,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

      // Readable, though — an ended hackathon is still a roster an officer
      // looks things up in.
      const roster = await caller.hacker.listForHackathon({
        filter: {},
        hackathonId: READY_HACKATHON,
        limit: 50,
      });
      expect(roster.hackers.length).toBeGreaterThan(0);
    });
  });

  describe("the has-more signal the cap notice reads", () => {
    /**
     * `nextCursor` must mean "there are more", not "the page came back full".
     *
     * The roster's "capped at 1000; narrow the filter to reach the rest" line is
     * derived from this. Under a fullness check, a hackathon with exactly 1000
     * matches told an officer to go hunting for rows that were all on screen —
     * and, worse, the inverse mistake hides the notice while hundreds of
     * applicants are unreachable behind a header select-all.
     */
    it("is null when the last page is exactly full", async () => {
      const all = await caller.hacker.listForHackathon({
        filter: {},
        hackathonId: READY_HACKATHON,
        limit: 50,
      });
      const exactly = await caller.hacker.listForHackathon({
        filter: {},
        hackathonId: READY_HACKATHON,
        limit: all.hackers.length,
      });

      expect(exactly.hackers).toHaveLength(all.hackers.length);
      expect(exactly.nextCursor).toBeNull();
    });

    it("is set when rows remain beyond the page", async () => {
      const all = await caller.hacker.listForHackathon({
        filter: {},
        hackathonId: READY_HACKATHON,
        limit: 50,
      });
      // Guards the test itself: with fewer than two applicants the assertion
      // below would pass for the wrong reason.
      expect(all.hackers.length).toBeGreaterThan(1);

      const partial = await caller.hacker.listForHackathon({
        filter: {},
        hackathonId: READY_HACKATHON,
        limit: all.hackers.length - 1,
      });

      expect(partial.nextCursor).not.toBeNull();
    });
  });

  describe("two applicants sharing an email, continued", () => {
    async function shareAnAddress() {
      await client
        .update(knightHacks.HackerProfileRevision)
        .set({ email: "hacker-plain@example.test" })
        .where(eq(knightHacks.HackerProfileRevision.id, SECOND_HACKER));
    }

    // The officer is shown the preview and acts on it. If confirm partitions
    // differently, they approved one thing and sent another.
    it("preview reports the same duplicate confirm does", async () => {
      await shareAnAddress();
      const input = {
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted" as const,
      };

      const preview = await caller.hacker.previewBulk(input);
      const confirmed = await caller.hacker.confirmBulk(input);

      expect(preview.sending.map((row) => row.attendeeId)).toEqual([
        PLAIN_ATTENDEE,
      ]);
      expect(preview.skipped).toEqual(confirmed.skipped);
      expect(preview.sending).toHaveLength(confirmed.movedCount);
    });

    /**
     * The skip is only defensible because the officer can finish the job.
     *
     * Re-selecting both and accepting again has to mail the one that was
     * skipped: the first is now `already`, and that branch has to `continue`
     * *before* claiming the address. Order them the other way and the pair
     * never converges — the second person is skipped forever, on every attempt,
     * with no way out from the UI.
     */
    it("mails the skipped applicant when the bulk is repeated", async () => {
      await shareAnAddress();
      const input = {
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted" as const,
      };

      await caller.hacker.confirmBulk(input);
      const second = await caller.hacker.confirmBulk(input);

      expect(second.movedCount).toBe(1);
      expect(second.skipped).toEqual([
        expect.objectContaining({
          attendeeId: PLAIN_ATTENDEE,
          reason: "already",
        }),
      ]);
      const rows = await client
        .select({
          id: knightHacks.HackerAttendee.id,
          status: knightHacks.HackerAttendee.status,
        })
        .from(knightHacks.HackerAttendee)
        .where(
          inArray(knightHacks.HackerAttendee.id, [
            PLAIN_ATTENDEE,
            SECOND_ATTENDEE,
          ]),
        );
      expect(rows.every((row) => row.status === "accepted")).toBe(true);
    });

    // Which of the pair is mailed must not depend on the order the officer
    // happened to click the rows.
    it("picks the earliest applicant whichever order the ids arrive", async () => {
      await shareAnAddress();
      const forwards = await caller.hacker.previewBulk({
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });
      const backwards = await caller.hacker.previewBulk({
        attendeeIds: [SECOND_ATTENDEE, PLAIN_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      expect(backwards.sending.map((row) => row.attendeeId)).toEqual(
        forwards.sending.map((row) => row.attendeeId),
      );
    });

    // The address is the whole explanation — one person who applied twice needs
    // a different remedy from two people on a family address.
    it("names the address on the skip", async () => {
      await shareAnAddress();
      const preview = await caller.hacker.previewBulk({
        attendeeIds: [PLAIN_ATTENDEE, SECOND_ATTENDEE],
        hackathonId: READY_HACKATHON,
        status: "accepted",
      });

      expect(preview.skipped[0]?.email).toBe("hacker-plain@example.test");
    });
  });

  describe("preview refuses everything confirm refuses", () => {
    // A preview that promises "Send 300 emails" and then dies on confirm has
    // failed at its only job. Checking the gates individually was not enough —
    // configuration is counted, but the template still has to exist, be a
    // hackathon template, and have a published revision.
    it("refuses when the configured template is archived", async () => {
      await client
        .update(knightHacks.EmailTemplate)
        .set({ archivedAt: new Date() })
        .where(eq(knightHacks.EmailTemplate.id, TEMPLATE_ID));

      await expect(
        caller.hacker.previewBulk({
          attendeeIds: [PLAIN_ATTENDEE],
          hackathonId: READY_HACKATHON,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    });

    it("refuses when the template has no published revision", async () => {
      await client
        .update(knightHacks.EmailTemplateRevision)
        .set({ state: "draft" })
        .where(eq(knightHacks.EmailTemplateRevision.id, REVISION_ID));

      await expect(
        caller.hacker.previewBulk({
          attendeeIds: [PLAIN_ATTENDEE],
          hackathonId: READY_HACKATHON,
          status: "accepted",
        }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    });

    it("positive control: a healthy template previews", async () => {
      await expect(
        caller.hacker.previewBulk({
          attendeeIds: [PLAIN_ATTENDEE],
          hackathonId: READY_HACKATHON,
          status: "accepted",
        }),
      ).resolves.toMatchObject({ sending: [expect.anything()] });
    });
  });

  describe("TC-005/TC-007: transitions enqueue exactly one send", () => {
    it("a single transition queues one send carrying that applicant", async () => {
      const result = await caller.hacker.setStatus({
        attendeeId: PLAIN_ATTENDEE,
        status: "accepted",
      });

      const [send] = await client
        .select({
          finalRecipientCount: knightHacks.EmailSend.finalRecipientCount,
          status: knightHacks.EmailSend.status,
          subject: knightHacks.EmailSend.subject,
        })
        .from(knightHacks.EmailSend)
        // Non-null under test, where delivery is unrestricted. In development
        // the send is narrowed to the team and can legitimately be absent.
        .where(eq(knightHacks.EmailSend.id, result.sendId ?? ""));

      expect(send?.status).toBe("queued");
      expect(send?.finalRecipientCount).toBe(1);
      // The subject an officer configured, not a default.
      expect(send?.subject).toBe("Your accepted update");

      const recipients = await client
        .select({ email: knightHacks.EmailSendRecipient.email })
        .from(knightHacks.EmailSendRecipient)
        .where(eq(knightHacks.EmailSendRecipient.sendId, result.sendId ?? ""));
      expect(recipients).toHaveLength(1);

      // AC-024: the attendee points at the send, so a failure stays
      // attributable without EmailSendRecipient, which retention deletes.
      const [attendee] = await client
        .select({
          lastStatusSendId: knightHacks.HackerAttendee.lastStatusSendId,
        })
        .from(knightHacks.HackerAttendee)
        .where(eq(knightHacks.HackerAttendee.id, PLAIN_ATTENDEE));
      expect(attendee?.lastStatusSendId).toBe(result.sendId);
    });
  });

  describe("application deletion", () => {
    async function createDeleteFixture(
      sequence: 2 | 3 | 4,
      blacklisted = false,
    ) {
      const suffix = `0000000000f${sequence}`;
      const userId = `10000000-0000-4000-8000-${suffix}`;
      const attendeeId = `60000000-0000-4000-8000-${suffix}`;
      const profileId = `90000000-0000-4000-8000-${suffix}`;
      const profileRevisionId = `91000000-0000-4000-8000-${suffix}`;
      const profileFields = {
        country: "United States of America" as const,
        discordUser: `bulk-delete-${sequence}`,
        dob: "2006-01-01",
        email: `bulk-delete-${sequence}@example.test`,
        firstName: "Bulk",
        foodAllergies: null,
        gender: "Prefer not to answer" as const,
        githubProfileUrl: null,
        gradDate: "2030-05-01",
        lastName: `Delete ${sequence}`,
        levelOfStudy: "Undergraduate University (3+ year)" as const,
        linkedinProfileUrl: null,
        major: "Computer Science" as const,
        phoneNumber: `000000000${sequence}`,
        raceOrEthnicity: "Prefer not to answer" as const,
        school: "University of Central Florida",
        shirtSize: "M" as const,
        websiteUrl: null,
      };

      await client.insert(auth.User).values({
        discordUserId: `discord-bulk-delete-${sequence}`,
        id: userId,
      });
      await client.insert(knightHacks.HackerProfile).values({
        ...profileFields,
        id: profileId,
        resumeUrl: null,
        userId,
      });
      await client.insert(knightHacks.HackerProfileRevision).values({
        ...profileFields,
        id: profileRevisionId,
        profileId,
        resumeUrl: null,
        revision: 1,
      });
      await client.insert(knightHacks.HackerAttendee).values({
        blacklistReason: blacklisted ? "Officer-reviewed deletion." : null,
        blacklistedAt: blacklisted ? new Date() : null,
        blacklistedBy: blacklisted ? OFFICER_USER : null,
        hackathonId: READY_HACKATHON,
        id: attendeeId,
        profileId,
        profileRevisionId,
        status: "pending",
      });
      await client.insert(knightHacks.HackerParticipantCommand).values({
        completedAt: new Date(),
        expiresAt: since(1),
        hackathonId: READY_HACKATHON,
        idempotencyKey: `bulk-delete-${sequence}`,
        operation: "submit_application",
        payloadHash: String(sequence).repeat(64),
        result: { attendeeId },
        state: "completed",
        userId,
      });

      return {
        attendeeId,
        profileId,
        profileRevisionId,
        userId,
      };
    }

    it("previews and permanently deletes a selection without email", async () => {
      const fixtures = await Promise.all([
        createDeleteFixture(2),
        createDeleteFixture(3),
      ]);
      const attendeeIds = fixtures.map((row) => row.attendeeId);

      try {
        await expect(
          caller.hacker.previewBulkDelete({
            attendeeIds,
            hackathonId: READY_HACKATHON,
          }),
        ).resolves.toMatchObject({
          deleting: [expect.anything(), expect.anything()],
          skipped: [],
        });
        await expect(
          caller.hacker.confirmBulkDelete({
            attendeeIds,
            confirmed: true,
            hackathonId: READY_HACKATHON,
            previewedAttendeeIds: attendeeIds,
          }),
        ).resolves.toEqual({ deletedCount: 2, skipped: [] });

        await expect(
          client
            .select({ id: knightHacks.HackerAttendee.id })
            .from(knightHacks.HackerAttendee)
            .where(inArray(knightHacks.HackerAttendee.id, attendeeIds)),
        ).resolves.toEqual([]);
        await expect(
          client
            .select({ id: knightHacks.HackerParticipantCommand.id })
            .from(knightHacks.HackerParticipantCommand)
            .where(
              inArray(
                knightHacks.HackerParticipantCommand.userId,
                fixtures.map((row) => row.userId),
              ),
            ),
        ).resolves.toEqual([]);
        await expect(
          client
            .select({ id: knightHacks.HackerProfile.id })
            .from(knightHacks.HackerProfile)
            .where(
              inArray(
                knightHacks.HackerProfile.id,
                fixtures.map((row) => row.profileId),
              ),
            ),
        ).resolves.toHaveLength(2);
        await expect(
          client
            .select({ id: knightHacks.HackerProfileRevision.id })
            .from(knightHacks.HackerProfileRevision)
            .where(
              inArray(
                knightHacks.HackerProfileRevision.id,
                fixtures.map((row) => row.profileRevisionId),
              ),
            ),
        ).resolves.toHaveLength(2);
        await expect(
          client.select().from(knightHacks.EmailSend),
        ).resolves.toEqual([]);
      } finally {
        await client.delete(auth.User).where(
          inArray(
            auth.User.id,
            fixtures.map((row) => row.userId),
          ),
        );
      }
    });

    it("rejects deletion when the eligible set changes after preview", async () => {
      const deleting = await createDeleteFixture(2);
      const initiallySkipped = await createDeleteFixture(3, true);
      const attendeeIds = [deleting.attendeeId, initiallySkipped.attendeeId];

      try {
        await client
          .update(auth.Roles)
          .set({ permissions: permissionBitstring("EDIT_HACKERS") })
          .where(eq(auth.Roles.id, OFFICER_ROLE));
        const preview = await caller.hacker.previewBulkDelete({
          attendeeIds,
          hackathonId: READY_HACKATHON,
        });
        expect(preview.deleting.map((row) => row.attendeeId)).toEqual([
          deleting.attendeeId,
        ]);

        await client
          .update(knightHacks.HackerAttendee)
          .set({
            blacklistReason: null,
            blacklistedAt: null,
            blacklistedBy: null,
          })
          .where(
            eq(knightHacks.HackerAttendee.id, initiallySkipped.attendeeId),
          );

        await expect(
          caller.hacker.confirmBulkDelete({
            attendeeIds,
            confirmed: true,
            hackathonId: READY_HACKATHON,
            previewedAttendeeIds: preview.deleting.map((row) => row.attendeeId),
          }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        await expect(
          client
            .select({ id: knightHacks.HackerAttendee.id })
            .from(knightHacks.HackerAttendee)
            .where(inArray(knightHacks.HackerAttendee.id, attendeeIds)),
        ).resolves.toHaveLength(2);
      } finally {
        await client
          .delete(auth.User)
          .where(
            inArray(auth.User.id, [deleting.userId, initiallySkipped.userId]),
          );
      }
    });

    it("allows an officer to delete a blacklisted application", async () => {
      const fixture = await createDeleteFixture(4, true);

      try {
        await expect(
          caller.hacker.previewBulkDelete({
            attendeeIds: [fixture.attendeeId],
            hackathonId: READY_HACKATHON,
          }),
        ).resolves.toMatchObject({
          deleting: [
            expect.objectContaining({ attendeeId: fixture.attendeeId }),
          ],
          skipped: [],
        });
        await expect(
          caller.hacker.confirmBulkDelete({
            attendeeIds: [fixture.attendeeId],
            confirmed: true,
            hackathonId: READY_HACKATHON,
            previewedAttendeeIds: [fixture.attendeeId],
          }),
        ).resolves.toEqual({ deletedCount: 1, skipped: [] });
        await expect(
          client
            .select()
            .from(knightHacks.HackerAttendee)
            .where(eq(knightHacks.HackerAttendee.id, fixture.attendeeId)),
        ).resolves.toHaveLength(0);
      } finally {
        await client.delete(auth.User).where(eq(auth.User.id, fixture.userId));
      }
    });

    it("removes the application while preserving the reusable profile", async () => {
      const userId = "10000000-0000-4000-8000-0000000000f1";
      const attendeeId = "60000000-0000-4000-8000-0000000000f1";
      const profileId = "90000000-0000-4000-8000-0000000000f1";
      const profileRevisionId = "91000000-0000-4000-8000-0000000000f1";

      await client.insert(auth.User).values({
        discordUserId: "discord-resettable",
        id: userId,
      });

      try {
        const profileFields = {
          country: "United States of America" as const,
          discordUser: "resettable",
          dob: "2006-01-01",
          email: "resettable@example.test",
          firstName: "Resettable",
          foodAllergies: null,
          gender: "Prefer not to answer" as const,
          githubProfileUrl: null,
          gradDate: "2030-05-01",
          lastName: "Applicant",
          levelOfStudy: "Undergraduate University (3+ year)" as const,
          linkedinProfileUrl: null,
          major: "Computer Science" as const,
          phoneNumber: "0000000001",
          raceOrEthnicity: "Prefer not to answer" as const,
          school: "University of Central Florida",
          shirtSize: "M" as const,
          websiteUrl: null,
        };
        await client.insert(knightHacks.HackerProfile).values({
          ...profileFields,
          id: profileId,
          resumeUrl: null,
          userId,
        });
        await client.insert(knightHacks.HackerProfileRevision).values({
          ...profileFields,
          id: profileRevisionId,
          profileId,
          resumeUrl: null,
          revision: 1,
        });
        await client.insert(knightHacks.HackerAttendee).values({
          hackathonId: READY_HACKATHON,
          id: attendeeId,
          profileId,
          profileRevisionId,
          status: "pending",
        });
        await client.insert(knightHacks.HackerParticipantCommand).values({
          completedAt: new Date(),
          expiresAt: since(1),
          hackathonId: READY_HACKATHON,
          idempotencyKey: "original-submit",
          operation: "submit_application",
          payloadHash: "a".repeat(64),
          result: { attendeeId },
          state: "completed",
          userId,
        });

        const [team] = await client
          .insert(knightHacks.HackerTeam)
          .values({ hackathonId: READY_HACKATHON, name: "Deletion succession" })
          .returning();
        if (!team) throw new Error("Missing team fixture");
        await client.insert(knightHacks.HackerTeamMember).values([
          {
            attendeeId,
            hackathonId: READY_HACKATHON,
            teamId: team.id,
            role: "owner",
          },
          {
            attendeeId: SECOND_ATTENDEE,
            hackathonId: READY_HACKATHON,
            teamId: team.id,
            role: "member",
          },
        ]);
        await expect(
          caller.hacker.deleteApplication({
            attendeeId,
            confirmed: true,
          }),
        ).resolves.toEqual({ deleted: true });
        const remaining = await client
          .select()
          .from(knightHacks.HackerTeamMember)
          .where(eq(knightHacks.HackerTeamMember.teamId, team.id));
        expect(remaining).toMatchObject([
          { attendeeId: SECOND_ATTENDEE, role: "owner" },
        ]);
        await client
          .delete(knightHacks.HackerTeam)
          .where(eq(knightHacks.HackerTeam.id, team.id));

        const [application, profile, revision, command] = await Promise.all([
          client
            .select({ id: knightHacks.HackerAttendee.id })
            .from(knightHacks.HackerAttendee)
            .where(eq(knightHacks.HackerAttendee.id, attendeeId)),
          client
            .select({ id: knightHacks.HackerProfile.id })
            .from(knightHacks.HackerProfile)
            .where(eq(knightHacks.HackerProfile.id, profileId)),
          client
            .select({ id: knightHacks.HackerProfileRevision.id })
            .from(knightHacks.HackerProfileRevision)
            .where(eq(knightHacks.HackerProfileRevision.id, profileRevisionId)),
          client
            .select({ id: knightHacks.HackerParticipantCommand.id })
            .from(knightHacks.HackerParticipantCommand)
            .where(
              and(
                eq(knightHacks.HackerParticipantCommand.userId, userId),
                eq(
                  knightHacks.HackerParticipantCommand.hackathonId,
                  READY_HACKATHON,
                ),
              ),
            ),
        ]);

        expect(application).toHaveLength(0);
        expect(profile).toHaveLength(1);
        expect(revision).toHaveLength(1);
        expect(command).toHaveLength(0);
      } finally {
        await client.delete(auth.User).where(eq(auth.User.id, userId));
      }
    });
  });
});
