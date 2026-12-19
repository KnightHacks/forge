import { expect, test } from "playwright/test";

import { PERMISSIONS } from "@forge/consts";
import { eq, inArray } from "@forge/db";
import { db } from "@forge/db/client";
import { Permissions, Roles, User } from "@forge/db/schemas/auth";
import {
  Hackathon,
  HackerAttendee,
  HackerProfile,
} from "@forge/db/schemas/knight-hacks";
import { seedHackerProfiles } from "@forge/db/testing";

const ADMIN_ID = "00000000-0000-4000-8000-000000000901";
const ADMIN_ROLE_ID = "00000000-0000-4000-8000-000000000902";
const HACKATHON_ID = "00000000-0000-4000-8000-000000000903";
const HACKER_ONE = "00000000-0000-4000-8000-000000000904";
const HACKER_TWO = "00000000-0000-4000-8000-000000000905";
const ATTENDEE_ONE = "00000000-0000-4000-8000-000000000906";
const ATTENDEE_TWO = "00000000-0000-4000-8000-000000000907";
const ENDED_HACKATHON = "00000000-0000-4000-8000-000000000908";
/**
 * Fixture dates relative to the run.
 *
 * A hard-coded `endDate` expires silently here: past it, the "live" hackathon
 * becomes an ended one, so AC-006 compares ended against ended and the other
 * two tests exercise a read-only roster believing it is live. A regression that
 * unblocked sending on a live hackathon would be invisible.
 */
const since = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000);
const ENDED_ATTENDEE = "00000000-0000-4000-8000-000000000909";
/**
 * An applicant who exists only in the ended hackathon.
 *
 * Without one, no name is unique to the second hackathon, and the isolation
 * assertion below has nothing real to look for — it named "Other gamma", a
 * fixture that was never created, so it could not fail and had never once
 * tested what it claimed.
 */
const ENDED_HACKER = "00000000-0000-4000-8000-00000000090a";
const APPLICATION_MOTIVATION =
  "I want to learn from other hackers.\n\n" +
  "I enjoy building useful tools and sharing what I learn.\n\n".repeat(16) +
  "This is the final paragraph of my response.";
const APPLICATION_GOALS = "Build a project with a new team and demo it.";

function permissionBitstring(...keys: PERMISSIONS.PermissionKey[]) {
  const maxIndex = Math.max(
    ...Object.values(PERMISSIONS.PERMISSION_DATA).map(({ idx }) => idx),
  );
  const bits = Array.from({ length: maxIndex + 1 }, () => "0");
  for (const key of keys) {
    bits[PERMISSIONS.PERMISSION_DATA[key].idx] = "1";
  }
  return bits.join("");
}

async function cleanupFixtures() {
  await db
    .delete(HackerAttendee)
    .where(
      inArray(HackerAttendee.id, [ATTENDEE_ONE, ATTENDEE_TWO, ENDED_ATTENDEE]),
    );
  await db
    .delete(User)
    .where(inArray(User.id, [HACKER_ONE, HACKER_TWO, ENDED_HACKER]));
  await db
    .delete(Hackathon)
    .where(inArray(Hackathon.id, [HACKATHON_ID, ENDED_HACKATHON]));
  await db.delete(Permissions).where(eq(Permissions.userId, ADMIN_ID));
  await db.delete(Roles).where(eq(Roles.id, ADMIN_ROLE_ID));
  await db.delete(User).where(eq(User.id, ADMIN_ID));
}

/**
 * The roster's critical path: an officer reaches it, sees applicants, and can
 * build a selection.
 *
 * Deliberately does **not** send anything. This hackathon has no status emails
 * configured, so the readiness gate is active — which makes the spec safe to
 * run repeatedly and also proves the gate is visible rather than a server-side
 * secret. Sending is covered by the DB-backed guard tests, where a disposable
 * database means no real address is ever involved.
 */
test.describe("Hacker management critical flow", () => {
  test.beforeAll(async () => {
    await cleanupFixtures();
    await db.insert(User).values({
      discordUserId: "hacker-admin-e2e",
      email: "hacker-admin@example.test",
      id: ADMIN_ID,
      name: "Hacker Admin",
    });
    await db.insert(Roles).values({
      discordRoleId: "990000000000000921",
      id: ADMIN_ROLE_ID,
      name: "Hacker Admins",
      permissions: permissionBitstring("IS_OFFICER"),
    });
    await db
      .insert(Permissions)
      .values({ roleId: ADMIN_ROLE_ID, userId: ADMIN_ID });

    await db.insert(Hackathon).values({
      applicationDeadline: since(29),
      applicationOpen: since(-2),
      confirmationDeadline: since(43),
      displayName: "E2E Hackathon",
      endDate: since(61),
      id: HACKATHON_ID,
      name: "e2e-hackathon",
      startDate: since(59),
      theme: "End to end",
    });
    // A hackathon that is over. Its roster stays readable and its status
    // changes must not be reachable — an officer looking up last year's numbers
    // should not be able to mail those applicants again.
    await db.insert(Hackathon).values({
      applicationDeadline: new Date("2019-09-01T00:00:00Z"),
      applicationOpen: new Date("2019-08-01T00:00:00Z"),
      confirmationDeadline: new Date("2019-09-15T00:00:00Z"),
      displayName: "E2E Past Hackathon",
      endDate: new Date("2019-10-03T00:00:00Z"),
      id: ENDED_HACKATHON,
      name: "e2e-past-hackathon",
      startDate: new Date("2019-10-01T00:00:00Z"),
      theme: "Already over",
    });

    const hacker = (id: string, suffix: string) => ({
      discordUser: `e2e-${suffix}`,
      dob: "2006-01-01",
      email: `e2e-${suffix}@example.test`,
      firstName: "Edge",
      gradDate: "2030-05-01",
      id,
      lastName: suffix,
      levelOfStudy: "Undergraduate University (3+ year)" as const,
      phoneNumber: "0000000000",
      school: "University of Central Florida" as const,
      shirtSize: "M" as const,
      userId: id,
    });
    await db.insert(User).values(
      [HACKER_ONE, HACKER_TWO, ENDED_HACKER].map((id) => ({
        id,
        discordUserId: id,
      })),
    );
    await seedHackerProfiles(db, [
      hacker(HACKER_ONE, "alpha"),
      hacker(HACKER_TWO, "beta"),
      hacker(ENDED_HACKER, "gamma"),
    ]);
    await db
      .update(HackerProfile)
      .set({ school: "School outside the dropdown" })
      .where(eq(HackerProfile.id, HACKER_ONE));
    await db.insert(HackerAttendee).values([
      {
        hackathonId: HACKATHON_ID,
        profileId: HACKER_ONE,
        profileRevisionId: HACKER_ONE,
        id: ATTENDEE_ONE,
        status: "pending",
        survey1: APPLICATION_MOTIVATION,
        survey2: APPLICATION_GOALS,
      },
      {
        hackathonId: HACKATHON_ID,
        profileId: HACKER_TWO,
        profileRevisionId: HACKER_TWO,
        id: ATTENDEE_TWO,
        status: "pending",
      },
      {
        hackathonId: ENDED_HACKATHON,
        profileId: ENDED_HACKER,
        profileRevisionId: ENDED_HACKER,
        id: ENDED_ATTENDEE,
        status: "accepted",
      },
    ]);
  });

  test.beforeEach(async () => {
    await db
      .update(Roles)
      .set({ permissions: permissionBitstring("IS_OFFICER") })
      .where(eq(Roles.id, ADMIN_ROLE_ID));
  });

  test.afterAll(async () => {
    await cleanupFixtures();
  });

  for (const width of [1440, 320]) {
    test(`READ_HACKERS works without officer at ${width}px`, async ({
      page,
    }, testInfo) => {
      await db
        .update(Roles)
        .set({ permissions: permissionBitstring("READ_HACKERS") })
        .where(eq(Roles.id, ADMIN_ROLE_ID));
      await page.setViewportSize({ width, height: 1000 });
      // The legacy link must reach the same permission-aware standalone roster.
      await page.goto(
        `/api/e2e/signin?userId=${ADMIN_ID}&callbackURL=${encodeURIComponent(`/admin/hackathon/${HACKATHON_ID}/hackers`)}`,
      );
      await expect(page).toHaveURL(
        new RegExp(`/admin/hackers\\?hackathon=${HACKATHON_ID}`),
      );
      await expect(page.getByText("Edge alpha")).toBeVisible();
      expect(
        await page.locator('a[href="/admin/hackers"]').count(),
      ).toBeGreaterThan(0);
      await expect(page.locator('a[href="/admin/hackathon"]')).toHaveCount(0);
      await expect(page.getByRole("checkbox", { name: /Select/ })).toHaveCount(
        0,
      );
      await page
        .getByRole("button", { name: /^Accepted/ })
        .first()
        .click();
      await expect(
        page.getByText("No applicants match these filters."),
      ).toBeVisible();
      await page
        .getByRole("button", { name: /^Applied/ })
        .first()
        .click();
      await expect(page.getByText("Edge alpha")).toBeVisible();
      await page
        .getByRole("textbox", { name: "Search applicants" })
        .fill("alpha");
      await expect(page.getByText("Edge beta")).toHaveCount(0);
      await expect(page.getByText("Edge alpha")).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("reader-roster.png"),
        fullPage: true,
      });
      await page.getByText("Edge alpha").click();
      const dialog = page.getByRole("dialog");
      await expect(
        dialog.getByRole("heading", { name: "Edge alpha" }),
      ).toBeVisible();
      await expect(
        dialog.getByText("e2e-alpha@example.test", { exact: true }),
      ).toBeVisible();
      await expect(
        dialog.getByText("No attendance recorded for this hackathon."),
      ).toBeVisible();
      const responses = dialog.getByLabel("Application responses", {
        exact: true,
      });
      await responses.scrollIntoViewIfNeeded();
      await expect(responses.locator("dd").first()).toHaveText(
        APPLICATION_MOTIVATION,
        { useInnerText: false },
      );
      await expect(responses.locator("dd").last()).toHaveText(
        APPLICATION_GOALS,
      );
      expect(
        await responses.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      await responses.focus();
      await expect(responses).toBeFocused();
      await responses.hover();
      await page.mouse.wheel(0, 2000);
      await expect(responses.locator("dd").last()).toBeInViewport();
      await expect(
        dialog.getByRole("button", {
          name: /^(Edit|Adjust points|Accepted|Delete application|Blacklist applicant|Remove blacklist)$/,
        }),
      ).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath("reader-detail.png"),
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    });
  }

  test("EDIT_HACKERS exposes editing without blacklist or configuration controls", async ({
    page,
  }) => {
    await db
      .update(Roles)
      .set({ permissions: permissionBitstring("EDIT_HACKERS") })
      .where(eq(Roles.id, ADMIN_ROLE_ID));
    await page.goto(
      `/api/e2e/signin?userId=${ADMIN_ID}&callbackURL=${encodeURIComponent(`/admin/hackers?hackathon=${HACKATHON_ID}`)}`,
    );
    await expect(
      page.getByRole("checkbox", { name: "Select Edge alpha" }),
    ).toBeVisible();
    await page.getByText("Edge alpha").click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("button", { name: "Edit", exact: true }),
    ).toBeEnabled();
    await expect(
      dialog.getByRole("button", { name: "Adjust points" }),
    ).toBeEnabled();
    await expect(
      dialog.getByRole("button", { name: "Accepted", exact: true }),
    ).toBeEnabled();
    await expect(dialog.getByRole("button", { name: /Blacklist/ })).toHaveCount(
      0,
    );
    await dialog.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(dialog.locator("#hacker-edit-school")).toHaveValue(
      "School outside the dropdown",
    );
    await dialog.locator("#hacker-edit-isVip").click();
    await dialog.getByRole("button", { name: "Save application" }).click();
    await expect(dialog.getByText("VIP", { exact: true })).toBeVisible();
    const [saved] = await db
      .select()
      .from(HackerProfile)
      .where(eq(HackerProfile.id, HACKER_ONE));
    expect(saved).toMatchObject({
      school: "School outside the dropdown",
      revision: 1,
    });
  });

  test("no hacker capability redirects a direct roster link", async ({
    page,
  }) => {
    await db
      .update(Roles)
      .set({ permissions: permissionBitstring() })
      .where(eq(Roles.id, ADMIN_ROLE_ID));
    await page.goto(
      `/api/e2e/signin?userId=${ADMIN_ID}&callbackURL=${encodeURIComponent(`/admin/hackers?hackathon=${HACKATHON_ID}`)}`,
    );
    await expect(page).toHaveURL(/\/form\/member-signup/);
    await expect(page.getByText("Edge alpha")).toHaveCount(0);
  });

  test("TC-001/TC-015 lists applicants and builds an amendable selection", async ({
    page,
  }) => {
    await page.goto(
      `/api/e2e/signin?userId=${ADMIN_ID}&callbackURL=${encodeURIComponent(
        `/admin/hackers?hackathon=${HACKATHON_ID}`,
      )}`,
    );

    await expect(page.getByRole("heading", { name: "Hackers" })).toBeVisible();

    // TC-001: both applicants, and only this hackathon's — the second
    // hackathon's applicant must not appear.
    await expect(page.getByText("Edge alpha")).toBeVisible();
    await expect(page.getByText("Edge beta")).toBeVisible();
    // Genuinely unique to the other hackathon, so this fails if
    // `listForHackathon` ever drops its `hackathonId` predicate.
    await expect(page.getByText("Edge gamma")).toHaveCount(0);

    // TC-015: select one, then amend.
    await page.getByRole("checkbox", { name: "Select Edge alpha" }).click();
    await expect(page.getByText("1 selected")).toBeVisible();

    await page.getByRole("checkbox", { name: "Select Edge beta" }).click();
    await expect(page.getByText("2 selected")).toBeVisible();

    // Deselecting one leaves the other — the amendability that makes a
    // correction possible without starting over.
    await page.getByRole("checkbox", { name: "Select Edge alpha" }).click();
    await expect(page.getByText("1 selected")).toBeVisible();
  });

  // AC-006: the gate is visible AND the actions are actually disabled. A banner
  // on its own still leaves the click-then-error surprise.
  //
  // This replaces an assertion that outlived its UI — it looked for a per-row
  // "Accepted" button that moved into the detail dialog during the redesign, and
  // pointed at a hackathon whose end date is in the future, so it could never
  // have tested the read-only gate it named.
  test("AC-006 keeps an ended hackathon readable but read-only", async ({
    page,
  }) => {
    await page.goto(
      `/api/e2e/signin?userId=${ADMIN_ID}&callbackURL=${encodeURIComponent(
        `/admin/hackers?hackathon=${ENDED_HACKATHON}`,
      )}`,
    );

    // Readable: the applicant is still listed.
    await expect(page.getByText("Edge gamma")).toBeVisible();
    await expect(page.getByText("Ended — read-only.")).toBeVisible();

    // Read-only: selecting still works, but nothing can be sent.
    await page.getByRole("checkbox", { name: "Select Edge gamma" }).click();
    await expect(page.getByText("1 selected")).toBeVisible();
    // `exact`, because the status tab beside it is also called "Waitlisted".
    // The names differ only because the tab renders its count in a span *inside*
    // the button, making its accessible name "Waitlisted 0" — move that count
    // out or hide it and both collapse, which surfaces as a Playwright
    // strict-mode violation rather than a silent pass.
    //
    // The tab stays live (filtering an ended hackathon is fine); the action does
    // not, and that is the distinction this test exists to hold.
    await expect(
      page.getByRole("button", { exact: true, name: "Waitlisted" }),
    ).toBeDisabled();

    // And the same gate holds inside the detail dialog, which is where the
    // per-applicant actions live now.
    await page.getByText("Edge gamma").click();
    await expect(
      page
        .getByRole("button", { name: "Remove blacklist" })
        .or(page.getByRole("button", { name: "Blacklist applicant" })),
    ).toBeDisabled();
  });

  test("TC-002 filters the roster by status", async ({ page }) => {
    await page.goto(
      `/api/e2e/signin?userId=${ADMIN_ID}&callbackURL=${encodeURIComponent(
        `/admin/hackers?hackathon=${HACKATHON_ID}`,
      )}`,
    );

    await expect(page.getByText("Edge alpha")).toBeVisible();

    // Filtering to a status nobody holds empties the table rather than
    // silently ignoring the filter.
    await page
      .getByRole("button", { name: /^Accepted/ })
      .first()
      .click();
    await expect(
      page.getByText("No applicants match these filters."),
    ).toBeVisible();
  });
});
