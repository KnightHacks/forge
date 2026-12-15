import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { DisposableDatabase } from "@forge/db/testing";
import {
  canRunDatabaseTests,
  provisionDisposableDatabase,
} from "@forge/db/testing";

import type { PlatformFormActor } from "../../utils/forms/actor";
import { createEmptyPermissionMap } from "../../utils/permissions";

const SECTION_ID = "00000000-0000-4000-8000-000000000001";
const FORM_ID = "00000000-0000-4000-8000-000000000002";

const OLDEST = "30000000-0000-4000-8000-000000000003";
const TIED_LOW = "30000000-0000-4000-8000-000000000001";
const TIED_MIDDLE = "30000000-0000-4000-8000-000000000002";
const TIED_HIGH = "30000000-0000-4000-8000-000000000004";
const NEWEST = "30000000-0000-4000-8000-000000000000";

const NEWEST_FIRST = [NEWEST, TIED_HIGH, TIED_MIDDLE, TIED_LOW, OLDEST];

// Inserted in an order that matches neither the expected order nor its reverse,
// so a query with no `ORDER BY` cannot pass by returning insertion order. That
// also holds among the three tied rows, so dropping the ID tie-breaker fails
// whichever way Postgres reads them. The oldest response is also the most
// recently edited: order follows submission.
const RESPONSES = [
  { createdAt: "2026-02-01T00:00:00.000Z", id: TIED_MIDDLE },
  { createdAt: "2026-03-01T00:00:00.000Z", id: NEWEST },
  {
    createdAt: "2026-01-01T00:00:00.000Z",
    editedAt: "2026-04-01T00:00:00.000Z",
    id: OLDEST,
  },
  { createdAt: "2026-02-01T00:00:00.000Z", id: TIED_HIGH },
  { createdAt: "2026-02-01T00:00:00.000Z", id: TIED_LOW },
].map((response, index) => ({
  createdAt: new Date(response.createdAt),
  editedAt: new Date(response.editedAt ?? response.createdAt),
  id: response.id,
  memberId: `20000000-0000-4000-8000-00000000000${index}`,
  name: `member${index}`,
  userId: `10000000-0000-4000-8000-00000000000${index}`,
}));

/**
 * Ordering lives in SQL, so only a real database can prove it. Skips without a
 * loopback `DATABASE_URL`; start one with `docker compose up -d`.
 */
describe.runIf(canRunDatabaseTests())("form response ordering", () => {
  let disposable: DisposableDatabase | undefined;
  let client: typeof import("@forge/db/client").db | undefined;
  let responses: typeof import("../../utils/forms/database-responses");

  const actor: PlatformFormActor = {
    name: "Officer",
    permissions: { ...createEmptyPermissionMap(), IS_OFFICER: true },
    roleIds: [],
    userId: "10000000-0000-4000-8000-000000000000",
  };

  beforeAll(async () => {
    disposable = await provisionDisposableDatabase("forge_api");
    // `@forge/db/client` builds its pool from DATABASE_URL at module load, so
    // it can only be imported once the variable points at the new database.
    // eslint-disable-next-line no-restricted-properties
    process.env.DATABASE_URL = disposable.url;

    const { db } = await import("@forge/db/client");
    client = db;
    const auth = await import("@forge/db/schemas/auth");
    const knightHacks = await import("@forge/db/schemas/knight-hacks");
    responses = await import("../../utils/forms/database-responses");

    await db.insert(auth.User).values(
      RESPONSES.map(({ name, userId }) => ({
        discordUserId: `discord-${name}`,
        id: userId,
      })),
    );
    await db.insert(knightHacks.Member).values(
      RESPONSES.map(({ memberId, name, userId }) => ({
        age: 21,
        discordUser: name,
        dob: "2003-01-01",
        email: `${name}@knighthacks.org`,
        firstName: name,
        gradDate: "2027-05-01",
        id: memberId,
        lastName: "Member",
        levelOfStudy: "Undergraduate University (3+ year)" as const,
        school: "University of Central Florida" as const,
        shirtSize: "M" as const,
        userId,
      })),
    );
    await db
      .insert(knightHacks.FormSections)
      .values({ id: SECTION_ID, name: "General" });
    await db.insert(knightHacks.FormsSchemas).values({
      formData: {
        description: "",
        instructions: [],
        questions: [],
        title: "Workshop Team Application",
      },
      formValidatorJson: {},
      id: FORM_ID,
      name: "Workshop Team Application",
      sectionId: SECTION_ID,
      slugName: "workshop-team-application",
      state: "published",
    });
    await db.insert(knightHacks.FormResponse).values(
      RESPONSES.map(({ createdAt, editedAt, id, userId }) => ({
        createdAt,
        editedAt,
        form: FORM_ID,
        id,
        responseData: {},
        userId,
      })),
    );
  }, 120_000);

  afterAll(async () => {
    // `client` is unset if its import failed; the database must still be dropped.
    await client?.$client.end().catch(() => undefined);
    await disposable?.drop();
  }, 30_000);

  it("lists responses newest submission first", async () => {
    const result = await responses.listPlatformResponses(actor, FORM_ID);

    expect(result.responses.map(({ responseId }) => responseId)).toEqual(
      NEWEST_FIRST,
    );
  });

  it("exports the CSV in the same order as the list", async () => {
    const csv = await responses.exportPlatformResponses(actor, FORM_ID);

    expect(csv.match(/30000000-[0-9a-f-]{27}/g)).toEqual(NEWEST_FIRST);
  });
});
