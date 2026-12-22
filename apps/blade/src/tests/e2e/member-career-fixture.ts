import type { Page } from "playwright/test";

import { eq } from "@forge/db";
import { db } from "@forge/db/client";
import { User } from "@forge/db/schemas/auth";
import { Job } from "@forge/db/schemas/job-board";
import { Member } from "@forge/db/schemas/knight-hacks";

export const careerPath = "/member/career";
export const trackerPath = `${careerPath}?tab=applications`;
export const company = "Acorn Career Fixtures";
export const hideDevIndicator = "nextjs-portal { display: none !important; }";

export async function createCareerListing(
  id: string,
  title: string,
  track: "internship" | "new_grad",
) {
  await db.insert(Job).values({
    id,
    title,
    track,
    companyLabel: company,
    companyKey: "acorn career fixtures",
    applyUrl: `https://example.test/career-fixture/${id}`,
    identityKey: `fixture:blade-career:656:${id}`,
  });
}

export async function createCareerMember(userId: string, firstName: string) {
  const handle = firstName.toLowerCase();
  await db.insert(User).values({
    id: userId,
    name: firstName + " Career",
    discordUserId: `career-test-${handle}`,
  });
  await db.insert(Member).values({
    age: 21,
    discordUser: `${handle}_career_fixture`,
    dob: "2003-01-01",
    email: `${handle}-career-fixture@example.test`,
    firstName,
    gradDate: "2027-05-01",
    lastName: "Career",
    levelOfStudy: "Undergraduate University (3+ year)",
    school: "University of Central Florida",
    shirtSize: "M",
    userId,
  });
}

export async function deleteCareerMember(userId: string) {
  await db.delete(Member).where(eq(Member.userId, userId));
  await db.delete(User).where(eq(User.id, userId));
}

export async function signInAs(page: Page, id: string, callbackURL: string) {
  const params = new URLSearchParams({ userId: id, callbackURL });
  await page.goto(`/api/e2e/signin?${params}`);
}

export async function careerMemberId(ownerId: string) {
  const [member] = await db
    .select({ id: Member.id })
    .from(Member)
    .where(eq(Member.userId, ownerId));
  if (!member) throw new Error("Missing application owner fixture");
  return member.id;
}

// Hold only the next write. The real API and database still handle the request.
export async function pauseWrite(
  page: Page,
  mutation:
    | "saveApplication"
    | "updateApplication"
    | "removeApplication"
    | "setDigestSubscription",
) {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const url = `**/jobBoard.${mutation}*`;
  await page.route(
    url,
    async (route) => {
      await pending;
      await route.continue();
    },
    { times: 1 },
  );
  return { started: page.waitForRequest(url), release };
}
