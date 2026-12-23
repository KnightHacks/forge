import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Session } from "@forge/auth/server";
import type { DisposableDatabase } from "@forge/db/testing";
import { eq } from "@forge/db";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
} from "@forge/db/testing";

type DatabaseClient = typeof import("@forge/db/client").db;
type JobBoardSchemas = typeof import("@forge/db/schemas/job-board");

const ALEX = {
  memberId: "20000000-0000-4000-8000-0000000000a1",
  userId: "10000000-0000-4000-8000-0000000000a1",
};
const BLAKE = {
  memberId: "20000000-0000-4000-8000-0000000000b1",
  userId: "10000000-0000-4000-8000-0000000000b1",
};
const NO_PROFILE_USER = "10000000-0000-4000-8000-0000000000c1";

/**
 * The rules here are privacy and ownership filters written in SQL, plus a
 * two-table write that must be one transaction. A mocked `db` verifies none of
 * it. Skips without a loopback `DATABASE_URL`, like the other integration files.
 */
describe.runIf(canRunDatabaseTests())("job board router", () => {
  let disposable: DisposableDatabase | undefined;
  let client: DatabaseClient;
  let jobBoard: JobBoardSchemas;
  let alex: Awaited<ReturnType<typeof callerFor>>;
  let blake: Awaited<ReturnType<typeof callerFor>>;
  let openJobId: string;

  async function callerFor(userId: string | null) {
    const trpc = await import("../../trpc");
    const { jobBoardRouter } = await import("../../routers/job-board");
    const router = trpc.createTRPCRouter({ jobBoard: jobBoardRouter });

    return trpc.createCallerFactory(router)({
      headers: new Headers(),
      session: userId
        ? ({ user: { id: userId, name: "Member" } } as Session)
        : null,
      source: "job-board-integration",
    }).jobBoard;
  }

  function memberRow(actor: typeof ALEX, name: string) {
    return {
      age: 21,
      discordUser: name.toLowerCase(),
      dob: "2003-01-01",
      email: `${name}@knighthacks.org`,
      firstName: name,
      gradDate: "2027-05-01",
      id: actor.memberId,
      lastName: "Member",
      levelOfStudy: "Undergraduate University (3+ year)" as const,
      school: "University of Central Florida" as const,
      shirtSize: "M" as const,
      userId: actor.userId,
    };
  }

  async function insertJob(
    title: string,
    active: boolean,
    company = { companyKey: "acme", companyLabel: "Acme" },
  ) {
    const [job] = await client
      .insert(jobBoard.Job)
      .values({
        active,
        applyUrl: "https://example.test/apply",
        ...company,
        identityKey: `test:${title}`,
        inactiveAt: active ? null : new Date(),
        title,
        track: "internship",
      })
      .returning({ id: jobBoard.Job.id });
    if (!job) throw new Error("Job fixture was not inserted");
    return job.id;
  }

  // Search params are typed as raw URL values, so every key is required and
  // `unknown`. Tests name only the filters they exercise.
  const NO_FILTERS = {
    category: undefined,
    cityKey: undefined,
    company: undefined,
    includeInactive: undefined,
    limit: undefined,
    page: undefined,
    postedWithin: undefined,
    query: undefined,
    remoteUs: undefined,
    sort: undefined,
    state: undefined,
    track: undefined,
  };

  function search(
    caller: typeof alex,
    filters: Partial<Record<keyof typeof NO_FILTERS, unknown>> = {},
  ) {
    return caller.searchJobs({ ...NO_FILTERS, ...filters });
  }

  beforeAll(async () => {
    disposable = await provisionDisposableDatabase("forge_api");
    // eslint-disable-next-line no-restricted-properties
    process.env.DATABASE_URL = disposable.url;

    ({ db: client } = await import("@forge/db/client"));
    jobBoard = await import("@forge/db/schemas/job-board");
    const auth = await import("@forge/db/schemas/auth");
    const knightHacks = await import("@forge/db/schemas/knight-hacks");

    await client.insert(auth.User).values([
      { discordUserId: "discord-alex", id: ALEX.userId, name: "Alex" },
      { discordUserId: "discord-blake", id: BLAKE.userId, name: "Blake" },
      { discordUserId: "discord-none", id: NO_PROFILE_USER, name: "None" },
    ]);
    await client
      .insert(knightHacks.Member)
      .values([memberRow(ALEX, "Alex"), memberRow(BLAKE, "Blake")]);

    openJobId = await insertJob("SWE Intern", true);
    await insertJob("Data Intern", false);
    alex = await callerFor(ALEX.userId);
    blake = await callerFor(BLAKE.userId);
  }, 120_000);

  afterAll(async () => {
    await client.$client.end().catch(() => undefined);
    await disposable?.drop();
  }, 30_000);

  it("rejects a signed-in user who has no member profile", async () => {
    const outsider = await callerFor(NO_PROFILE_USER);
    await expect(search(outsider)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      outsider.saveApplication({ jobId: openJobId }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it.each([
    [null, "UNAUTHORIZED"],
    [NO_PROFILE_USER, "FORBIDDEN"],
  ] as const)("guards all alert settings for %s", async (userId, code) => {
    const caller = await callerFor(userId);
    const preference = {
      kind: "location",
      target: { kind: "remote_us" },
      track: "internship",
    } as const;
    const preferenceId = ALEX.memberId;
    for (const call of [
      () => caller.listAlertPreferences(),
      () => caller.addAlertPreference(preference),
      () => caller.updateAlertPreference({ preferenceId, preference }),
      () => caller.removeAlertPreference({ preferenceId }),
      () => caller.listDigestSubscriptions(),
      () =>
        caller.setDigestSubscription({ track: "internship", enabled: true }),
    ]) {
      await expect(call()).rejects.toMatchObject({ code });
    }
  });

  it("manages only the caller's alert preferences", async () => {
    const saved = await alex.addAlertPreference({
      track: "internship",
      kind: "company",
      target: { kind: "option", value: "google" },
    });
    const preferenceId = saved.id;
    const preference = {
      track: "new_grad",
      kind: "location",
      target: { kind: "remote_us" },
    } as const;
    await expect(blake.listAlertPreferences()).resolves.toEqual([]);
    await expect(
      blake.updateAlertPreference({ preferenceId, preference }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      blake.removeAlertPreference({ preferenceId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await alex.updateAlertPreference({ preferenceId, preference });
    await expect(alex.listAlertPreferences()).resolves.toMatchObject([
      { id: preferenceId, track: "new_grad", targetKey: "remote_us" },
    ]);
    await alex.removeAlertPreference({ preferenceId });
    await expect(alex.listAlertPreferences()).resolves.toEqual([]);
  });

  it("saves each digest independently when the member has no usable Discord ID", async () => {
    await expect(
      alex.setDigestSubscription({ track: "internship", enabled: true }),
    ).resolves.toEqual({ enabled: true, roleSynced: false });
    await alex.setDigestSubscription({ track: "new_grad", enabled: true });
    await alex.setDigestSubscription({ track: "internship", enabled: false });
    await expect(alex.listDigestSubscriptions()).resolves.toEqual({
      internship: false,
      new_grad: true,
    });
    await expect(blake.listDigestSubscriptions()).resolves.toEqual({
      internship: false,
      new_grad: false,
    });
  });

  it("hides inactive jobs from search unless asked, and filters by company", async () => {
    const byDefault = await search(alex, { company: "acme" });
    expect(byDefault.jobs.map((job) => job.id)).toEqual([openJobId]);
    expect(byDefault.total).toBe(1);

    const withInactive = await search(alex, { includeInactive: true });
    expect(withInactive.total).toBe(2);
    expect((await search(alex, { company: "globex" })).total).toBe(0);
    expect((await search(alex, { track: "new_grad" })).total).toBe(0);
    const several = await search(alex, { company: ["globex", "acme"] });
    expect(several.total).toBe(1);
    expect(several.companies).toEqual([
      { companyKey: "globex", companyLabel: "globex" },
      { companyKey: "acme", companyLabel: "Acme" },
    ]);
    // A typed % is text, not a wildcard.
    const acme = { companyKey: "acme", companyLabel: "Acme" };
    for (const [query, companies] of [
      ["", [acme]],
      ["CM", [acme]],
      ["%", []],
    ] as const) {
      expect(await alex.searchCompanies({ query })).toEqual({
        companies,
        nextCursor: null,
      });
    }

    await client.insert(jobBoard.JobLocation).values({
      jobId: openJobId,
      kind: "remote_us",
      sourceText: "Remote - United States",
    });
    const remote = await search(alex, { query: "swe", remoteUs: true });
    expect(remote.jobs).toMatchObject([
      { id: openJobId, locations: [{ kind: "remote_us" }] },
    ]);
    expect((await search(alex, { state: "WA" })).total).toBe(0);
    expect(remote.cityLabel).toBeNull();
    expect((await search(alex, { cityKey: "12-53000" })).cityLabel).toBe(
      "Orlando, FL",
    );
  });

  it("writes a dated history entry for each progress change and none for a notes edit", async () => {
    const saved = await alex.saveApplication({
      jobId: openJobId,
      occurredAt: new Date("2026-10-22T12:00:00Z"),
      privateNotes: "Referred by Sam",
      stage: "applied",
    });
    await expect(
      alex.saveApplication({ jobId: openJobId }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    await alex.updateApplication({
      applicationId: saved.id,
      interviewLabel: "Behavioral",
      occurredAt: new Date("2026-11-01T12:00:00Z"),
      round: 1,
      stage: "interviewing",
    });
    const noted = await alex.updateApplication({
      applicationId: saved.id,
      privateNotes: "Onsite next",
    });

    expect(
      noted.history.map(({ changedAt, interviewLabel, round, stage }) => ({
        changedAt: changedAt.toISOString(),
        interviewLabel,
        round,
        stage,
      })),
    ).toEqual([
      {
        changedAt: "2026-10-22T12:00:00.000Z",
        interviewLabel: null,
        round: null,
        stage: "applied",
      },
      {
        changedAt: "2026-11-01T12:00:00.000Z",
        interviewLabel: "Behavioral",
        round: 1,
        stage: "interviewing",
      },
    ]);

    // Moving on from interviewing clears the round and label with it.
    const offered = await alex.updateApplication({
      applicationId: saved.id,
      stage: "offer",
    });
    expect(offered).toMatchObject({ interviewLabel: null, round: null });
    expect(offered.history).toHaveLength(3);
    await expect(
      alex.updateApplication({ applicationId: saved.id, round: 2 }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("shows community applications without notes and keeps saved and private ones out of every view", async () => {
    // A bookmark is community-visible by default but is not yet an application.
    const bookmarked = await blake.saveApplication({
      jobId: openJobId,
      privateNotes: "Do not share",
    });
    const beforeApplying = await alex.listPeopleInProcess({});
    expect(beforeApplying.people.map((person) => person.memberId)).toEqual([
      ALEX.memberId,
    ]);
    expect(beforeApplying.total).toBe(1);

    const hidden = await blake.updateApplication({
      applicationId: bookmarked.id,
      stage: "applied",
      visibility: "private",
    });

    const views = [
      (await blake.getJob({ jobId: openJobId })).peopleInProcess,
      (await blake.getCompany({ company: "acme" })).listings.flatMap(
        (listing) => listing.peopleInProcess,
      ),
      (await blake.listPeopleInProcess({})).people,
    ];
    for (const people of views) {
      expect(people.map((person) => person.memberId)).toEqual([ALEX.memberId]);
      expect(people[0]).toMatchObject({
        discordUser: "alex",
        firstName: "Alex",
        stage: "offer",
      });
      expect(JSON.stringify(people)).not.toMatch(/Onsite next|privateNotes/);
    }
    for (const companyQuery of ["CME", "%", "_"]) {
      const result = await blake.listPeopleInProcess({ companyQuery });
      expect(result.total).toBe(companyQuery === "CME" ? 1 : 0);
      expect(result.people).toHaveLength(result.total);
    }
    expect((await blake.listPeopleInProcess({ company: "cme" })).total).toBe(0);

    const mine = await blake.listMyApplications();
    expect(mine).toMatchObject([
      { id: hidden.id, privateNotes: "Do not share", visibility: "private" },
    ]);
    expect(
      (await blake.getJob({ jobId: openJobId })).myApplication,
    ).toMatchObject({ id: hidden.id, privateNotes: "Do not share" });
  });

  it("lets only the owner update or remove an application, and audits the removal without naming the job", async () => {
    const [mine] = await alex.listMyApplications();
    if (!mine) throw new Error("Alex's application is missing");

    await expect(
      blake.updateApplication({ applicationId: mine.id, stage: "rejected" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      blake.removeApplication({ applicationId: mine.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await alex.removeApplication({ applicationId: mine.id });
    expect(await alex.listMyApplications()).toEqual([]);
    const history = await client
      .select({ id: jobBoard.JobApplicationHistory.id })
      .from(jobBoard.JobApplicationHistory)
      .where(eq(jobBoard.JobApplicationHistory.applicationId, mine.id));
    expect(history).toEqual([]);

    const audit = await import("@forge/db/schemas/audit");
    const events = await client
      .select({
        actorUserId: audit.AdminAuditEvent.actorUserId,
        metadata: audit.AdminAuditEvent.metadata,
      })
      .from(audit.AdminAuditEvent)
      .where(
        eq(audit.AdminAuditEvent.actionKey, "job_board.application.removed"),
      );
    expect(events).toEqual([{ actorUserId: ALEX.userId, metadata: {} }]);
  });

  it("lists companies with open jobs and counts each member who interviewed once", async () => {
    const globex = { companyKey: "globex", companyLabel: "Globex" };
    const initech = { companyKey: "initech", companyLabel: "Initech" };
    const closed = { companyKey: "closed co", companyLabel: "Closed Co" };
    const olderName = { ...globex, companyLabel: "Globex Corp" };
    const second = await insertJob("Older name", true, olderName);
    const first = await insertJob("Globex open", true, globex);
    const ended = await insertJob("Globex closed", false, globex);
    const other = await insertJob("Initech open", true, initech);
    await insertJob("Nothing open", false, closed);

    function list(filters: { limit?: number; page?: number; query?: string }) {
      return alex.listCompanies({
        limit: undefined,
        page: undefined,
        query: undefined,
        sort: "interviewed",
        ...filters,
      });
    }
    async function interviewedAt(companyKey: string) {
      const { companies } = await list({});
      return companies.find((company) => company.companyKey === companyKey)
        ?.membersInterviewed;
    }

    await alex.saveApplication({ jobId: first, stage: "interviewing" });
    await alex.saveApplication({ jobId: second, stage: "final_round" });
    // Acme and Initech tie, so they fall back to A to Z.
    const all = await list({});
    expect(all.total).toBe(3);
    expect(all.companies).toEqual([
      { ...globex, membersInterviewed: 1, openJobs: 2 },
      {
        companyKey: "acme",
        companyLabel: "Acme",
        membersInterviewed: 0,
        openJobs: 1,
      },
      { ...initech, membersInterviewed: 0, openJobs: 1 },
    ]);

    // Matching one spelling still counts the jobs listed under the other.
    const [match] = (await list({ query: "corp" })).companies;
    expect(match).toMatchObject({ companyLabel: "Globex", openJobs: 2 });
    expect(await list({ limit: 2, page: 9 })).toMatchObject({
      companies: [],
      total: 3,
    });

    // An assessment is not an interview, and neither is a rejection after one.
    const { id } = await alex.saveApplication({
      jobId: other,
      stage: "online_assessment",
    });
    expect(await interviewedAt("initech")).toBe(0);
    await alex.updateApplication({ applicationId: id, stage: "rejected" });
    expect(await interviewedAt("initech")).toBe(0);

    // A stage picked by mistake stays undone, even after a rejection.
    const move = (
      stage: "applied" | "online_assessment" | "recruiter_screen",
    ) => alex.updateApplication({ applicationId: id, stage });
    await move("recruiter_screen");
    await move("applied");
    await alex.updateApplication({ applicationId: id, stage: "rejected" });
    expect(await interviewedAt("initech")).toBe(0);
    // Some companies send an assessment after the first call.
    await move("recruiter_screen");
    await move("online_assessment");
    expect(await interviewedAt("initech")).toBe(1);

    // A rejection after an interview counts, even for a job that has closed.
    const blakes = await blake.saveApplication({
      jobId: ended,
      stage: "recruiter_screen",
    });
    await blake.updateApplication({
      applicationId: blakes.id,
      stage: "rejected",
    });
    expect(await interviewedAt("globex")).toBe(2);
    await blake.updateApplication({
      applicationId: blakes.id,
      visibility: "private",
    });
    expect(await interviewedAt("globex")).toBe(1);
  });
});
