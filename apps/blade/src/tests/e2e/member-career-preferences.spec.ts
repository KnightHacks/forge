import { expect, test } from "playwright/test";

import { eq } from "@forge/db";
import { db } from "@forge/db/client";
import { JobAlertPreference } from "@forge/db/schemas/job-board";
import { Company, Member } from "@forge/db/schemas/knight-hacks";

import {
  careerMemberId,
  careerPath,
  company,
  createCareerMember,
  deleteCareerMember,
  hideDevIndicator,
  pauseWrite,
  signInAs,
} from "./member-career-fixture";

const ownerId = "ca656000-0000-4000-8000-000000000007";
const companyId = "ca656000-0000-4000-8000-000000000004";

async function cleanFixtures() {
  await db.delete(Company).where(eq(Company.id, companyId));
  await deleteCareerMember(ownerId);
}
test.beforeEach(async () => {
  await cleanFixtures();
  await createCareerMember(ownerId, "Robin");
  await db.insert(Company).values({
    id: companyId,
    displayName: company,
    normalizedDisplayName: "acorn career fixtures",
    reviewState: "approved",
  });
});
test.afterAll(cleanFixtures);

test("manages ping targets and digests across reloads", async ({
  page,
}, testInfo) => {
  await signInAs(page, ownerId, careerPath);
  const openPreferences = page.getByRole("button", {
    name: "Ping preferences",
    exact: true,
  });
  const preferences = page.getByRole("dialog", { name: "Ping preferences" });
  const addAlert = preferences.getByRole("button", {
    name: "Add alert",
    exact: true,
  });
  const saveAlert = preferences.getByRole("button", {
    name: "Save alert",
    exact: true,
  });
  const ruleList = preferences.getByRole("list", { name: "Saved alert rules" });
  await openPreferences.click();
  await addAlert.click();
  await preferences.getByLabel("Search companies").fill(company);
  const choices = preferences.getByRole("list", {
    name: "Alert target choices",
  });
  await choices.getByRole("button", { name: company, exact: true }).waitFor();
  await expect(choices.getByRole("button").last()).toHaveText(
    `Other: “${company}”`,
  );
  await choices.getByRole("button", { name: company, exact: true }).click();
  await saveAlert.click();
  await expect(ruleList.getByText(company, { exact: true })).toBeVisible();

  await addAlert.click();
  await preferences.getByLabel("Alert type").selectOption("location");
  await preferences.getByLabel("Job track").selectOption("new_grad");
  await preferences.getByLabel("Search locations").fill("Orlando");
  await choices
    .getByRole("button", { name: "Orlando, FL", exact: true })
    .click();
  await saveAlert.click();
  await expect(
    ruleList.getByText("Orlando, FL", { exact: true }),
  ).toBeVisible();

  await page.reload();
  await openPreferences.click();
  await expect(ruleList.getByText(company, { exact: true })).toBeVisible();
  await expect(
    ruleList.getByText("Orlando, FL", { exact: true }),
  ).toBeVisible();

  const customCompany = "Independent Game Studio";
  const customLocation = "Greater Space Coast";
  await ruleList
    .getByRole("button", { name: `Edit ${company} Internship alert` })
    .click();
  await preferences
    .getByRole("button", { name: "Change", exact: true })
    .click();
  await preferences.getByLabel("Search companies").fill(customCompany);
  await choices
    .getByRole("button", { name: `Other: “${customCompany}”`, exact: true })
    .click();
  await saveAlert.click();
  await expect(
    ruleList.getByText(customCompany, { exact: true }),
  ).toBeVisible();

  await ruleList
    .getByRole("button", { name: "Edit Orlando, FL New grad alert" })
    .click();
  await preferences
    .getByRole("button", { name: "Change", exact: true })
    .click();
  await preferences.getByLabel("Search locations").fill(customLocation);
  await choices
    .getByRole("button", { name: `Other: “${customLocation}”`, exact: true })
    .click();
  await saveAlert.click();
  await expect(
    ruleList.getByText(customLocation, { exact: true }),
  ).toBeVisible();

  const internshipDigest = preferences.getByRole("switch", {
    name: "Internship digest",
  });
  const newGradDigest = preferences.getByRole("switch", {
    name: "New grad digest",
  });
  await internshipDigest.click();
  await expect(internshipDigest).toBeChecked();
  await expect(newGradDigest).not.toBeChecked();
  await expect(
    preferences.getByText(
      "Preference saved. Discord role sync is unavailable.",
    ),
  ).toBeVisible();
  await newGradDigest.click();
  await expect(newGradDigest).toBeChecked();
  await internshipDigest.click();
  await expect(internshipDigest).not.toBeChecked();

  await page.reload();
  await openPreferences.click();
  await expect(
    ruleList.getByText(customCompany, { exact: true }),
  ).toBeVisible();
  await expect(
    ruleList.getByText(customLocation, { exact: true }),
  ).toBeVisible();
  await expect(internshipDigest).not.toBeChecked();
  await expect(newGradDigest).toBeChecked();
  await page.screenshot({
    animations: "disabled",
    style: hideDevIndicator,
    path: testInfo.outputPath("career-ping-preferences-desktop.png"),
  });
  await page.setViewportSize({ width: 320, height: 780 });
  await expect(preferences).toBeVisible();
  expect(
    (await preferences.boundingBox())?.width ?? Infinity,
  ).toBeLessThanOrEqual(320);
  await page.screenshot({
    animations: "disabled",
    style: hideDevIndicator,
    path: testInfo.outputPath("career-ping-preferences-mobile.png"),
  });

  for (const label of [customCompany, customLocation]) {
    const row = ruleList.getByRole("listitem").filter({ hasText: label });
    await row.getByRole("button", { name: /^Remove / }).click();
    await preferences
      .getByRole("button", { name: "Remove alert", exact: true })
      .click();
    await expect(row).toHaveCount(0);
  }
  await expect(
    preferences.getByText("Add a company or location to get pinged"),
  ).toBeVisible();
});

test("saves a built-in remote alert when searching its full label", async ({
  page,
}) => {
  await signInAs(page, ownerId, careerPath);
  await page.getByRole("button", { name: "Ping preferences" }).click();
  const preferences = page.getByRole("dialog", { name: "Ping preferences" });
  await preferences.getByRole("button", { name: "Add alert" }).click();
  await preferences.getByLabel("Alert type").selectOption("location");

  const label = "Remote (U.S.)";
  const search = preferences.getByLabel("Search locations");
  const remote = preferences.getByRole("button", { name: label, exact: true });
  await search.fill("Remote - EU");
  await expect(remote).toHaveCount(0);
  await search.fill("Remote - US");
  await expect(remote).toBeVisible();
  await search.fill(label);
  await expect(remote).toBeVisible();
  await expect(
    preferences.getByRole("button", { name: `Other: “${label}”`, exact: true }),
  ).toBeVisible();
  await remote.click();
  await preferences.getByRole("button", { name: "Save alert" }).click();
  const ruleList = preferences.getByRole("list", { name: "Saved alert rules" });
  await expect(ruleList.getByText(label, { exact: true })).toBeVisible();

  // A custom alert can display the same label but only matches source text.
  const rules = await db
    .select({
      targetKey: JobAlertPreference.targetKey,
      customValue: JobAlertPreference.customValue,
    })
    .from(JobAlertPreference)
    .innerJoin(Member, eq(Member.id, JobAlertPreference.memberId))
    .where(eq(Member.userId, ownerId));
  expect(rules).toEqual([{ targetKey: "remote_us", customValue: null }]);

  await preferences.getByRole("button", { name: "Add alert" }).click();
  await preferences.getByLabel("Alert type").selectOption("location");
  await search.fill(label);
  await preferences.getByRole("button", { name: `Other: “${label}”` }).click();
  await expect(
    preferences.getByText("Location · Custom text", { exact: true }),
  ).toBeVisible();
  await preferences.getByRole("button", { name: "Save alert" }).click();
  const custom = ruleList
    .getByRole("listitem")
    .filter({ hasText: "Custom text" });
  await expect(custom).toHaveCount(1);
  await custom.getByRole("button", { name: /^Edit .*Custom text/ }).click();
  await expect(
    preferences.getByText("Location · Custom text", { exact: true }),
  ).toBeVisible();
  await preferences.getByRole("button", { name: "Cancel" }).click();
  await custom.getByRole("button", { name: /^Remove .*Custom text/ }).click();
  await expect(preferences.getByText(/Custom text/)).toBeVisible();
  await preferences
    .getByRole("button", { name: "Remove alert", exact: true })
    .click();
  await expect(
    ruleList.getByRole("button", {
      name: `Edit ${label} Internship alert`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(custom).toHaveCount(0);
});

test("replaces duplicate city choices and saves an exact city and state", async ({
  page,
}) => {
  await signInAs(page, ownerId, careerPath);
  await page.getByRole("button", { name: "Ping preferences" }).click();
  const dialog = page.getByRole("dialog", { name: "Ping preferences" });
  await dialog.getByRole("button", { name: "Add alert" }).click();
  await dialog.getByLabel("Alert type").selectOption("location");
  const search = dialog.getByLabel("Search locations");
  const choices = dialog.getByRole("list", { name: "Alert target choices" });
  await search.fill("Burbank, CA");
  await expect(
    choices.getByRole("button", { name: /^Burbank, CA/ }),
  ).toHaveCount(2);
  await expect(choices.getByText(/06-08954/)).toBeVisible();
  await expect(choices.getByText(/06-08968/)).toBeVisible();
  await search.fill("Orlando, FL");
  await expect(
    choices.getByRole("button", { name: "Orlando, FL", exact: true }),
  ).toBeVisible();
  await expect(choices.getByText(/Burbank/)).toHaveCount(0);
  await search.fill("Burbank, CA · Census 06-08954");
  await expect(
    choices.getByRole("button", { name: /^Burbank, CA/ }),
  ).toHaveCount(1);
  await expect(
    choices.getByRole("button", {
      name: "Burbank, CA · Census 06-08954",
      exact: true,
    }),
  ).toBeVisible();
  await search.fill("東京");
  await expect(
    dialog.getByText(/Include a letter from A to Z or a number/),
  ).toBeVisible();
  await expect(choices.getByRole("button", { name: /^Other/ })).toHaveCount(0);
  await search.fill("Portland, OR");
  await choices
    .getByRole("button", { name: "Portland, OR", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Save alert" }).click();
  await expect(
    dialog
      .getByRole("list", { name: "Saved alert rules" })
      .getByText("Portland, OR"),
  ).toBeVisible();
  const rules = await db
    .select({
      key: JobAlertPreference.targetKey,
      custom: JobAlertPreference.customValue,
    })
    .from(JobAlertPreference)
    .where(eq(JobAlertPreference.memberId, await careerMemberId(ownerId)));
  expect(rules).toEqual([{ key: "41-59000", custom: null }]);
});

test("reports a failed role sync even if preferences closed during the request", async ({
  page,
}) => {
  await signInAs(page, ownerId, careerPath);
  const open = page.getByRole("button", { name: "Ping preferences" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Ping preferences" });
  const toggle = dialog.getByRole("switch", { name: "Internship digest" });
  await expect(toggle).not.toBeChecked();
  const write = await pauseWrite(page, "setDigestSubscription");
  await toggle.click();
  await write.started;
  await page.keyboard.press("Escape");
  write.release();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText(/Internship digest saved. Discord role sync is unavailable/),
  ).toBeVisible();
  await open.click();
  await expect(toggle).toBeChecked();
  await expect(
    dialog.getByText("Preference saved. Discord role sync is unavailable."),
  ).toBeVisible();
});
