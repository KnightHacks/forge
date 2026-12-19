import { eq } from "drizzle-orm";

import { db } from "../src/client";
import { inspectHackerSdkIntegrity } from "../src/hacker-sdk/preflight";
import { User } from "../src/schemas/auth";
import { HackerAttendee, HackerProfile } from "../src/schemas/knight-hacks";

const [hackerRows, attendees] = await Promise.all([
  db
    .select({
      hackerId: HackerProfile.id,
      resolvedUserId: User.id,
      userId: HackerProfile.userId,
    })
    .from(HackerProfile)
    .leftJoin(User, eq(User.id, HackerProfile.userId)),
  db
    .select({
      attendeeId: HackerAttendee.id,
      hackerId: HackerAttendee.profileId,
      hackathonId: HackerAttendee.hackathonId,
    })
    .from(HackerAttendee),
]);

const report = inspectHackerSdkIntegrity(
  hackerRows.map((hacker) => ({
    hackerId: hacker.hackerId,
    userExists: hacker.resolvedUserId !== null,
    userId: hacker.userId,
  })),
  attendees,
);

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.canMigrate) process.exitCode = 1;
