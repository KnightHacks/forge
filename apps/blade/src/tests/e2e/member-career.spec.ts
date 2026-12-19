import type { Page } from "playwright/test";
import { expect, test } from "playwright/test";

import { inArray } from "@forge/db";
import { db } from "@forge/db/client";
import { Job, JobApplication, JobLocation } from "@forge/db/schemas/job-board";

import {
  careerMemberId,
  careerPath,
  company,
  createCareerListing,
  createCareerMember,
  deleteCareerMember,
  hideDevIndicator,
  pauseWrite,
  signInAs,
  trackerPath,
} from "./member-career-fixture";

const ownerId = "ca656000-0000-4000-8000-000000000001";
const viewerId = "ca656000-0000-4000-8000-000000000002";
const jobId = "ca656000-0000-4000-8000-000000000003";
const secondJobId = "ca656000-0000-4000-8000-000000000006";
const pagedJobIds = Array.from(
  { length: 11 },
  (_, index) =>
    `ca656000-0000-4000-8000-${String(100 + index).padStart(12, "0")}`,
);
const title = "Platform Engineering Intern";
const note = "Review the private interview prep notes";

async function cleanFixtures() {
  const jobIds = [jobId, secondJobId, ...pagedJobIds];
  await db.delete(JobApplication).where(inArray(JobApplication.jobId, jobIds));
  await db.delete(Job).where(inArray(Job.id, jobIds));
  await deleteCareerMember(ownerId);
  await deleteCareerMember(viewerId);
}

async function saveFixtureListing(page: Page) {
  await page.getByRole("button", { name: "Save a listing" }).click();
  const picker = page.getByRole("dialog", { name: "Save a listing" });
  await expect(
    picker.getByRole("list", { name: "Recent listings" }),
  ).toBeVisible();
  await picker.getByLabel("Company or role").fill(company);
  await picker
    .getByRole("button", { name: `Save ${title} at ${company}` })
    .click();
  await expect(picker).toHaveCount(0);
}

test.beforeEach(async () => {
  await cleanFixtures();
  await createCareerMember(ownerId, "Avery");
  await createCareerMember(viewerId, "Morgan");
  await createCareerListing(jobId, title, "internship");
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
  await page.getByRole("link", { name: "My Applications" }).click();

  await saveFixtureListing(page);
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
  const memberId = await careerMemberId(ownerId);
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
    .values(pagedJobIds.slice(0, 10).map((jobId) => ({ jobId, memberId })));

  await signInAs(page, ownerId, "/member/dashboard");
  const openCareer = page.getByRole("link", { name: "Open Career" });
  await openCareer.click();
  const openTracker = page.getByRole("link", { name: "My Applications" });
  await openTracker.click();
  const openPicker = page.getByRole("button", { name: "Save a listing" });
  await openPicker.click();
  const picker = page.getByRole("dialog", { name: "Save a listing" });
  await picker.getByRole("button", { name: "Close", exact: true }).click();
  await expect(picker).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(careerPath);
  await openTracker.click();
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
  await expect(page).toHaveURL(careerPath);

  // Links from when My Applications was the default tab still open it.
  await page.goto(`${careerPath}?selected=new`);
  await picker.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(trackerPath);
  await expect(openPicker).toBeVisible();
});

test("refreshes the tracker after saving from a deleted application link", async ({
  page,
}) => {
  const deletedId = "ca656000-0000-4000-8000-000000000005";
  await signInAs(page, viewerId, "/member/dashboard");
  await page.goto(`${careerPath}?tab=applications&selected=${deletedId}`);
  // By role, because Next briefly keeps a hidden copy while the page streams in.
  const missing = page
    .getByRole("status")
    .filter({ hasText: "This application is no longer available." });
  await expect(missing).toBeVisible();

  await saveFixtureListing(page);
  await expect(
    page.getByRole("button", { name: `Edit ${title} at ${company}` }),
  ).toBeVisible();
  await expect(missing).toHaveCount(0);
  await expect(page).toHaveURL(`${careerPath}?tab=applications`);
  await page.goBack();
  await expect(page).toHaveURL(/\/member\/dashboard$/);
});

test("locks the submitted privacy choice and notes during an update", async ({
  page,
  browser,
}) => {
  await db
    .insert(JobApplication)
    .values({ jobId, memberId: await careerMemberId(ownerId) });
  await signInAs(page, ownerId, trackerPath);
  await page
    .getByRole("button", { name: `Edit ${title} at ${company}` })
    .click();
  const editor = page.getByRole("dialog", { name: title });
  await editor.getByLabel("Stage").selectOption("interviewing");
  const privacy = editor.getByLabel("Keep this application private");
  await privacy.check();
  await editor.getByLabel("Private notes").fill(note);
  const write = await pauseWrite(page, "updateApplication");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await write.started;
  try {
    for (const field of [
      "Stage",
      "Round",
      "Interview label",
      "Private notes",
      "Keep this application private",
    ]) {
      await expect(editor.getByLabel(field)).toBeDisabled();
    }
    await expect(privacy).toBeChecked();
  } finally {
    write.release();
  }
  await expect(page.getByText("Private", { exact: true })).toBeVisible();
  const viewer = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await signInAs(viewer, viewerId, `${careerPath}?tab=people`);
    await expect(
      viewer.getByRole("region", { name: "People in Process" }),
    ).toBeVisible();
    await expect(viewer.getByText(title)).toHaveCount(0);
  } finally {
    await viewer.close();
  }
  await page
    .getByRole("button", { name: `Edit ${title} at ${company}` })
    .click();
  await expect(editor.getByLabel("Private notes")).toHaveValue(note);
});

test("refreshes after Back during a pending listing save", async ({ page }) => {
  await signInAs(page, ownerId, trackerPath);
  await page.getByRole("button", { name: "Save a listing" }).click();
  const picker = page.getByRole("dialog", { name: "Save a listing" });
  await picker.getByLabel("Company or role").fill(company);
  const button = picker.getByRole("button", {
    name: `Save ${title} at ${company}`,
  });
  await expect(button).toBeVisible();
  const write = await pauseWrite(page, "saveApplication");
  await button.click();
  await write.started;
  await page.goBack();
  await expect(picker).toHaveCount(0);
  write.release();
  await expect(
    page.getByRole("button", { name: `Edit ${title} at ${company}` }),
  ).toBeVisible();
  await expect(page).toHaveURL(trackerPath);
});

for (const secondTitle of ["Hardware Engineer", title]) {
  test(`a late success preserves a newer draft for ${secondTitle}`, async ({
    page,
  }) => {
    if (secondTitle !== title)
      await createCareerListing(secondJobId, secondTitle, "new_grad");
    const memberId = await careerMemberId(ownerId);
    await db
      .insert(JobApplication)
      .values({ jobId, memberId, visibility: "private" });
    if (secondTitle !== title)
      await db.insert(JobApplication).values({ jobId: secondJobId, memberId });
    await signInAs(page, ownerId, trackerPath);
    await page
      .getByRole("button", { name: `Edit ${title} at ${company}` })
      .click();
    const editor = page.getByRole("dialog", { name: title });
    await editor.getByLabel("Stage").selectOption("applied");
    await editor.getByLabel("Keep this application private").uncheck();
    const write = await pauseWrite(page, "updateApplication");
    await editor.getByRole("button", { name: "Save changes" }).click();
    await write.started;
    await page.goBack();
    await expect(editor).toHaveCount(0);
    await page
      .getByRole("button", { name: `Edit ${secondTitle} at ${company}` })
      .click();
    const next = page.getByRole("dialog", { name: secondTitle });
    await next.getByLabel("Private notes").fill(note);
    write.release();
    // Wait until the tracker has received the first edit behind the open dialog.
    await expect(
      page
        .getByRole("listitem", { includeHidden: true })
        .filter({ hasText: title })
        .getByText("Applied", { exact: true }),
    ).toBeVisible();
    await expect(next.getByLabel("Private notes")).toHaveValue(note);
    if (secondTitle === title) {
      await expect(next.getByLabel("Stage")).toHaveValue("applied");
      await expect(
        next.getByLabel("Keep this application private"),
      ).not.toBeChecked();
    }
    await next.getByRole("button", { name: "Save changes" }).click();
    await expect(next).toHaveCount(0);
    await expect(page).toHaveURL(trackerPath);
    await page
      .getByRole("button", { name: `Edit ${secondTitle} at ${company}` })
      .click();
    await expect(next.getByLabel("Private notes")).toHaveValue(note);
    await expect(next.getByLabel("Stage")).toHaveValue(
      secondTitle === title ? "applied" : "saved",
    );
  });
}

test("a late removal leaves a reopened draft available to copy", async ({
  page,
}) => {
  await db
    .insert(JobApplication)
    .values({ jobId, memberId: await careerMemberId(ownerId) });
  await signInAs(page, ownerId, trackerPath);
  const edit = page.getByRole("button", {
    name: `Edit ${title} at ${company}`,
  });
  await edit.click();
  const editor = page.getByRole("dialog", { name: title });
  await editor.getByRole("button", { name: "Remove application" }).click();
  const write = await pauseWrite(page, "removeApplication");
  await editor.getByRole("button", { name: "Confirm removal" }).click();
  await write.started;
  await page.goBack();
  await expect(editor).toHaveCount(0);
  await edit.click();
  await editor.getByLabel("Private notes").fill(note);
  write.release();
  await expect(editor.getByText(/no longer available/)).toBeVisible();
  await expect(editor.getByLabel("Private notes")).toHaveValue(note);
  await editor.getByRole("button", { name: "Close editor" }).click();
  await expect(page.getByText("No saved applications")).toBeVisible();
});

test("a deletion in another tab preserves a failed draft until dismissal and allows saving again", async ({
  page,
  context,
}) => {
  await db
    .insert(JobApplication)
    .values({ jobId, memberId: await careerMemberId(ownerId) });
  await signInAs(page, ownerId, trackerPath);
  await page
    .getByRole("button", { name: `Edit ${title} at ${company}` })
    .click();
  const editor = page.getByRole("dialog", { name: title });
  await editor.getByLabel("Private notes").fill(note);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Remove application" }).click();
  await other.getByRole("button", { name: "Confirm removal" }).click();
  await expect(other.getByText("No saved applications")).toBeVisible();
  await other.close();
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(editor.getByText(/no longer available/)).toBeVisible();
  await expect(editor.getByLabel("Private notes")).toHaveValue(note);
  await page.keyboard.press("Escape");
  await expect(page.getByText("No saved applications")).toBeVisible();
  await saveFixtureListing(page);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("distinguishes listings with the same company and title by track and location", async ({
  page,
}, testInfo) => {
  await createCareerListing(secondJobId, title, "new_grad");
  await db.insert(JobLocation).values({
    jobId: secondJobId,
    kind: "remote_us",
    sourceText: "Remote - US",
  });
  await signInAs(page, ownerId, trackerPath);
  await page.getByRole("button", { name: "Save a listing" }).click();
  const picker = page.getByRole("dialog", { name: "Save a listing" });
  await picker.getByLabel("Company or role").fill(company);
  await expect(
    picker.getByRole("button", {
      name: `Save ${title} at ${company} · Internship`,
    }),
  ).toBeVisible();
  const graduate = picker.getByRole("button", {
    name: `Save ${title} at ${company} · New grad · Remote - US`,
  });
  await expect(graduate).toBeVisible();
  await page.setViewportSize({ width: 320, height: 780 });
  await page.screenshot({
    path: testInfo.outputPath("career-matching-listings-mobile.png"),
    style: hideDevIndicator,
  });
  await graduate.click();
  await expect(page.getByText(`${company} · New grad`)).toBeVisible();
});
