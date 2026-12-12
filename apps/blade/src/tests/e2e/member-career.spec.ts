import type { Page } from "playwright/test";
import { expect, test } from "playwright/test";

import { eq, inArray } from "@forge/db";
import { db } from "@forge/db/client";
import { User } from "@forge/db/schemas/auth";
import { Job, JobApplication } from "@forge/db/schemas/job-board";
import { Company, Member } from "@forge/db/schemas/knight-hacks";

const ownerId = "ca656000-0000-4000-8000-000000000001";
const viewerId = "ca656000-0000-4000-8000-000000000002";
const jobId = "ca656000-0000-4000-8000-000000000003";
const companyId = "ca656000-0000-4000-8000-000000000004";
const pagedJobIds = Array.from(
  { length: 11 },
  (_, index) =>
    `ca656000-0000-4000-8000-${String(100 + index).padStart(12, "0")}`,
);
const userIds = [ownerId, viewerId];
const title = "Platform Engineering Intern";
const company = "Acorn Career Fixtures";
const note = "Review the private interview prep notes";
const careerPath = "/member/career";
const hideDevIndicator = "nextjs-portal { display: none !important; }";

async function cleanFixtures() {
  const jobIds = [jobId, ...pagedJobIds];
  await db.delete(JobApplication).where(inArray(JobApplication.jobId, jobIds));
  await db.delete(Job).where(inArray(Job.id, jobIds));
  await db.delete(Company).where(eq(Company.id, companyId));
  await db.delete(Member).where(inArray(Member.userId, userIds));
  await db.delete(User).where(inArray(User.id, userIds));
}

async function signInAs(page: Page, id: string, callbackURL: string) {
  const params = new URLSearchParams({ userId: id, callbackURL });
  await page.goto(`/api/e2e/signin?${params}`);
}

test.beforeAll(async () => {
  await cleanFixtures();
  await db.insert(User).values([
    { id: ownerId, name: "Avery Career", discordUserId: "career-test-avery" },
    {
      id: viewerId,
      name: "Morgan Career",
      discordUserId: "career-test-morgan",
    },
  ]);
  await db.insert(Member).values(
    [
      { userId: ownerId, firstName: "Avery" },
      { userId: viewerId, firstName: "Morgan" },
    ].map(({ userId, firstName }) => ({
      age: 21,
      discordUser: `${firstName.toLowerCase()}_career_fixture`,
      dob: "2003-01-01",
      email: `${firstName.toLowerCase()}-career-fixture@example.test`,
      firstName,
      gradDate: "2027-05-01",
      lastName: "Career",
      levelOfStudy: "Undergraduate University (3+ year)" as const,
      school: "University of Central Florida" as const,
      shirtSize: "M" as const,
      userId,
    })),
  );
  await db.insert(Company).values({
    id: companyId,
    displayName: company,
    normalizedDisplayName: "acorn career fixtures",
    reviewState: "approved",
  });
  await db.insert(Job).values({
    id: jobId,
    title,
    track: "internship",
    companyLabel: company,
    companyKey: "acorn career fixtures",
    applyUrl: "https://example.test/career-fixture",
    identityKey: "fixture:blade-career:656",
  });
});

test.afterAll(cleanFixtures);

test("tracks an application and respects visibility for another member", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);

  await signInAs(page, ownerId, "/member/dashboard");
  await page.getByRole("link", { name: "Open Career" }).click();
  await expect(
    page.getByRole("heading", { name: "Career", exact: true }),
  ).toBeVisible();

  const saveListing = page.getByRole("button", { name: "Save a listing" });
  await saveListing.click();
  const picker = page.getByRole("dialog", { name: "Save a listing" });
  await expect(
    picker.getByRole("list", { name: "Recent listings" }),
  ).toBeVisible();
  await picker.getByLabel("Company or role").fill(company);
  await picker
    .getByRole("button", { name: `Save ${title} at ${company}` })
    .click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  const viewer = await browser.newPage({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 390, height: 844 },
  });
  const sharedApplication = viewer
    .getByRole("listitem")
    .filter({ hasText: title })
    .filter({ hasText: company });
  try {
    await signInAs(viewer, viewerId, `${careerPath}?tab=people`);
    await expect(
      viewer.getByRole("link", { name: "People in Process" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(sharedApplication).toHaveCount(0);

    const editorButton = page.getByRole("button", {
      name: `Edit ${title} at ${company}`,
    });
    await editorButton.click();
    const editor = page.getByRole("dialog", { name: title });
    await expect(editor).toBeVisible();
    await expect(page).toHaveURL(/selected=/);
    await page.reload();
    await expect(editor).toBeVisible();

    await editor.getByLabel("Stage").selectOption("interviewing");
    await editor.getByLabel("Round").fill("2");
    await editor.getByLabel("Private notes").fill(note);
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByText("Interviewing", { exact: true })).toBeVisible();
    await expect(page.getByText("Round 2", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Application updated.", { exact: true }),
    ).toHaveCount(0);
    await page.screenshot({
      animations: "disabled",
      style: hideDevIndicator,
      path: testInfo.outputPath("career-applications-desktop.png"),
    });

    const filtersToggle = viewer.getByRole("button", {
      name: "Filters",
      exact: true,
    });
    await expect(filtersToggle).toHaveAttribute("aria-expanded", "false");
    await filtersToggle.click();
    await viewer.getByLabel("Company", { exact: true }).fill("Acorn");
    await viewer.getByLabel("Role", { exact: true }).fill("Platform");
    await viewer
      .getByLabel("Stage", { exact: true })
      .selectOption("interviewing");
    await viewer
      .getByRole("button", { name: "Apply filters", exact: true })
      .click();
    await expect(viewer).toHaveURL(/stage=interviewing/);
    await expect(
      viewer.getByRole("button", { name: "Filters (3)", exact: true }),
    ).toHaveAttribute("aria-expanded", "false");
    await expect(
      viewer.getByText("Avery Career", { exact: true }),
    ).toBeVisible();
    await expect(sharedApplication).toBeVisible();
    await expect(viewer.getByText(note)).toHaveCount(0);
    await viewer.reload();
    await expect(sharedApplication).toBeVisible();
    await viewer.screenshot({
      animations: "disabled",
      style: hideDevIndicator,
      path: testInfo.outputPath("career-people-mobile.png"),
    });
    await viewer.setViewportSize({ width: 1440, height: 1000 });
    await viewer.screenshot({
      animations: "disabled",
      style: hideDevIndicator,
      path: testInfo.outputPath("career-people-desktop.png"),
    });

    await page.setViewportSize({ width: 320, height: 780 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await page.screenshot({
      animations: "disabled",
      style: hideDevIndicator,
      path: testInfo.outputPath("career-applications-mobile.png"),
    });
    await editorButton.click();
    await expect(editor).toBeVisible();
    await page.goBack();
    await expect(editor).toHaveCount(0);
    await page.goForward();
    await expect(editor).toBeVisible();
    await expect(editor.getByLabel("Private notes")).toHaveValue(note);
    const otherTab = await page.context().newPage();
    await otherTab.goto(page.url());
    const otherEditor = otherTab.getByRole("dialog", { name: title });
    await expect(otherEditor.getByLabel("Round")).toHaveValue("2");
    await editor.getByLabel("Round").fill("3");
    await editor.getByLabel("Keep this application private").check();
    const bounds = await editor.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(0);
    expect((bounds?.x ?? 0) + (bounds?.width ?? Infinity)).toBeLessThanOrEqual(
      320,
    );
    await page.screenshot({
      animations: "disabled",
      style: hideDevIndicator,
      path: testInfo.outputPath("career-editor-mobile.png"),
    });
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Private", { exact: true })).toBeVisible();
    const editedNote = "Added from the other tab";
    await otherEditor.getByLabel("Private notes").fill(editedNote);
    await otherEditor.getByRole("button", { name: "Save changes" }).click();
    await expect(otherEditor).toHaveCount(0);
    await expect(otherTab.getByText("Round 3", { exact: true })).toBeVisible();
    await expect(otherTab.getByText("Private", { exact: true })).toBeVisible();
    await otherTab.close();
    await viewer.reload();
    await expect(sharedApplication).toHaveCount(0);

    await page.reload();
    await editorButton.click();
    await editor.getByRole("button", { name: "Remove application" }).click();
    await editor.getByRole("button", { name: "Keep application" }).click();
    await expect(editor.getByLabel("Private notes")).toHaveValue(editedNote);
    await editor.getByRole("button", { name: "Remove application" }).click();
    await editor.getByRole("button", { name: "Confirm removal" }).click();
    await expect(page.getByText("No saved applications")).toBeVisible();
  } finally {
    await viewer.close();
  }
});

test("can save the eleventh listing and close the picker without trapping Back", async ({
  page,
}, testInfo) => {
  const companyLabel = "Career Pagination Fixture";
  const [member] = await db
    .select({ id: Member.id })
    .from(Member)
    .where(eq(Member.userId, ownerId));
  if (!member) throw new Error("Missing application owner fixture");
  await db.insert(Job).values(
    pagedJobIds.map((id, index) => ({
      id,
      title: `Internship ${index + 1}`,
      track: "internship" as const,
      companyLabel,
      companyKey: "career pagination fixture",
      applyUrl: `https://example.test/${id}`,
      identityKey: `fixture:${id}`,
      firstSeenAt: new Date(Date.UTC(2026, 0, 20 - index)),
    })),
  );
  await db
    .insert(JobApplication)
    .values(
      pagedJobIds.slice(0, 10).map((jobId) => ({ jobId, memberId: member.id })),
    );

  await signInAs(page, ownerId, "/member/dashboard");
  const openCareer = page.getByRole("link", { name: "Open Career" });
  await openCareer.click();
  const openPicker = page.getByRole("button", { name: "Save a listing" });
  await openPicker.click();
  const picker = page.getByRole("dialog", { name: "Save a listing" });
  await picker.getByRole("button", { name: "Close", exact: true }).click();
  await expect(picker).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/member\/dashboard$/);
  await openCareer.click();
  await openPicker.click();
  await picker.getByLabel("Company or role").fill(companyLabel);
  await expect(picker.getByText("Saved", { exact: true })).toHaveCount(10);
  await picker.getByRole("button", { name: "Next", exact: true }).click();
  await expect(picker.getByText("Page 2")).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    style: hideDevIndicator,
    path: testInfo.outputPath("career-listing-picker-desktop.png"),
  });
  await page.setViewportSize({ width: 320, height: 780 });
  const pager = picker.getByRole("navigation", {
    name: "Listing search pages",
  });
  await expect(
    pager.getByRole("button", { name: "Previous" }),
  ).toBeInViewport();
  await expect(pager.getByRole("button", { name: "Next" })).toBeInViewport();
  await page.screenshot({
    animations: "disabled",
    style: hideDevIndicator,
    path: testInfo.outputPath("career-listing-picker-mobile.png"),
  });
  await picker.getByLabel("Company or role").fill("Internship 11");
  const lastListing = picker.getByRole("button", {
    name: `Save Internship 11 at ${companyLabel}`,
  });
  await expect(lastListing).toBeVisible();
  await picker.getByLabel("Company or role").fill(companyLabel);
  await expect(picker.getByText("Page 1")).toBeVisible();
  await picker.getByRole("button", { name: "Next", exact: true }).click();
  await lastListing.click();
  await expect(picker).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `Edit Internship 11 at ${companyLabel}` }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/member\/dashboard$/);

  await page.goto(`${careerPath}?selected=new`);
  await picker.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(careerPath + "$"));
  await expect(openPicker).toBeVisible();
});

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
