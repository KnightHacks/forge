import { expect, test } from "playwright/test";

import { eq, inArray } from "@forge/db";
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
  signInAs,
} from "./member-career-fixture";

const viewerId = "ca655000-0000-4000-8000-000000000001";
const applicantId = "ca655000-0000-4000-8000-000000000002";
const orlandoJobId = "ca655000-0000-4000-8000-000000000003";
const remoteJobId = "ca655000-0000-4000-8000-000000000004";
const otherCompanyJobId = "ca655000-0000-4000-8000-000000000005";
const otherCompany = "Birch Career Fixtures";
const jobIds = [orlandoJobId, remoteJobId, otherCompanyJobId];

async function cleanFixtures() {
  await db.delete(JobApplication).where(inArray(JobApplication.jobId, jobIds));
  await db.delete(Job).where(inArray(Job.id, jobIds));
  await deleteCareerMember(viewerId);
  await deleteCareerMember(applicantId);
}

test.beforeEach(async () => {
  await cleanFixtures();
  await createCareerMember(viewerId, "Riley");
  await createCareerMember(applicantId, "Jordan");
  await createCareerListing(orlandoJobId, "Simulation Intern", "internship");
  await createCareerListing(remoteJobId, "Remote Engineer", "new_grad");
  await createCareerListing(otherCompanyJobId, "Data Intern", "internship");
  await db
    .update(Job)
    .set({ companyKey: "birch career fixtures", companyLabel: otherCompany })
    .where(eq(Job.id, otherCompanyJobId));
  await db
    .update(Job)
    .set({ description: "<p>Build <b>simulators</b></p>" })
    .where(eq(Job.id, orlandoJobId));
  await db.insert(JobLocation).values([
    {
      cityKey: "12-53000",
      jobId: orlandoJobId,
      kind: "city",
      sourceText: "Orlando, FL",
      state: "FL",
    },
    { jobId: remoteJobId, kind: "remote_us", sourceText: "Remote - US" },
  ]);
  await db.insert(JobApplication).values({
    jobId: orlandoJobId,
    memberId: await careerMemberId(applicantId),
    stage: "applied",
  });
});

test.afterAll(cleanFixtures);

test("filters jobs, saves one, and keeps the filters on the way back", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await signInAs(page, viewerId, careerPath);
  await expect(
    page.getByRole("link", { name: "Explore Jobs" }),
  ).toHaveAttribute("aria-current", "page");

  const jobs = page.getByRole("region", { name: "Explore Jobs" });
  const location = jobs.getByLabel("Location");
  async function chooseLocation(search: string, option: string) {
    await location.click();
    await page.getByPlaceholder("City, state, or remote").fill(search);
    await page.getByRole("option", { name: option, exact: true }).click();
    await expect(location).toHaveText(option);
  }

  const companies = jobs.getByLabel("Company", { exact: true });
  await companies.click();
  await page.getByPlaceholder("Search companies").fill("acorn career");
  await page.getByRole("option", { name: company }).click();
  await expect(page.getByText("2 open jobs")).toBeVisible();
  // The list stays open and the search clears, so another can be typed.
  await expect(page.getByPlaceholder("Search companies")).toHaveValue("");
  await page.keyboard.type("birch career");
  await expect(page.getByRole("option", { name: otherCompany })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("3 open jobs")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(companies).toHaveText("2 companies");
  await companies.click();
  await page.getByRole("option", { name: otherCompany }).click();
  await page.keyboard.press("Escape");
  await expect(companies).toContainText(company);
  await chooseLocation("remote", "Remote (U.S.)");
  await expect(jobs.getByRole("listitem")).toHaveText([/Remote Engineer/]);
  await chooseLocation("flor", "Florida");
  await expect(jobs.getByRole("listitem")).toHaveText([/Simulation Intern/]);
  await chooseLocation("Orlando,FL", "Orlando, FL");
  await expect(page).toHaveURL(
    /company=acorn\+career\+fixtures&location=12-53000$/,
  );
  await page.reload();
  await expect(location).toHaveText("Orlando, FL");
  await expect(jobs.getByText("1 open job")).toBeVisible();
  const listUrl = page.url();

  await page.getByRole("link", { name: "Simulation Intern" }).click();
  const job = page.getByRole("region", { name: "Simulation Intern" });
  await expect(job.getByText("Build simulators")).toBeVisible();
  await expect(job.getByText("Jordan Career")).toBeVisible();
  await expect(job.getByRole("link", { name: /^Apply/ })).toHaveAttribute(
    "href",
    `https://example.test/career-fixture/${orlandoJobId}`,
  );
  await job.getByRole("button", { name: "Save", exact: true }).click();
  await expect(job.getByRole("link", { name: "Saved · Edit" })).toBeFocused();

  await job.getByRole("link", { name: company }).click();
  const companyView = page.getByRole("region", { name: company });
  await expect(
    companyView.getByText("2 open jobs · 1 shared application"),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("career-company-mobile.png"),
    style: hideDevIndicator,
  });
  await companyView.getByRole("link", { name: "Back to jobs" }).click();
  await expect(page).toHaveURL(listUrl);

  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(careerPath);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(companies).toHaveText("Any company");
  await expect(location).toHaveText("Any location");

  await page.goto(`${careerPath}?job=not-a-job`);
  await expect(
    page
      .getByRole("region", { name: "Not available" })
      .getByText("This job is no longer available."),
  ).toBeVisible();
});

test("finds a company while typing and returns to the same list", async ({
  page,
}) => {
  await signInAs(page, viewerId, `${careerPath}?tab=companies`);
  const companies = page.getByRole("region", { name: "Explore Companies" });
  await companies.getByLabel("Sort").selectOption("Most open jobs");
  await expect(page).toHaveURL(/sort=open_jobs$/);
  // No Enter: the list follows the typing.
  await companies.getByLabel("Search companies").fill("career fixtures");
  await expect(companies.getByRole("listitem")).toHaveText([
    /Acorn Career Fixtures2 open jobs$/,
    /Birch Career Fixtures1 open job$/,
  ]);
  await expect(page).toHaveURL(/q=career\+fixtures&sort=open_jobs$/);
  const listUrl = page.url();

  await companies.getByRole("link", { name: company }).click();
  const companyView = page.getByRole("region", { name: company });
  await companyView
    .getByRole("link", { name: "Simulation Intern", exact: true })
    .click();
  await page.getByRole("link", { name: "Back to company" }).click();
  await companyView.getByRole("link", { name: "Back to companies" }).click();
  await expect(page).toHaveURL(listUrl);

  await companies.getByLabel("Search companies").fill("no such company");
  await expect(
    companies.getByText("No companies with open jobs match this search."),
  ).toBeVisible();
});
