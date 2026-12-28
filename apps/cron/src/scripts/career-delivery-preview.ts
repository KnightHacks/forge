/**
 * Posts a curated set of Career jobs and both daily briefs into one test
 * channel, so the embeds and pings can be checked by eye.
 *
 *   pnpm --filter @forge/cron career-delivery:preview \
 *     --channel <test channel id> --ping <your discord id>[,<id>...] \
 *     [--role <test role id>] [--overflow] [--bulk] [--briefs-only] \
 *     [--logo <image file>]
 *
 * --logo stands in for a logo uploaded in Blade on the Preview Co posts; the
 * rest show the Knight Hacks logo, as jobs with no company logo do.
 *
 * --briefs-only skips seeding and posting jobs and resends just the two
 * briefs, built from the preview jobs already posted in --channel.
 *
 * Every message goes to --channel, whatever a row says. It refuses to run in
 * production, against a non-local database, or in the Knight Hacks server.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import type { APIChannel, APIGuild, APIUser } from "discord-api-types/v10";
import { Routes } from "discord-api-types/v10";

import type {
  ChannelMessage,
  JobDeliveryGateway,
} from "@forge/api/job-board.server";
import type { JOB_BOARD } from "@forge/consts";
import {
  digestSchedule,
  runJobDeliveryCycle,
  runJobDigestCycle,
} from "@forge/api/job-board.server";
import { and, eq, inArray, like, not } from "@forge/db";
import { db } from "@forge/db/client";
import { env as dbEnv } from "@forge/db/env";
import { User } from "@forge/db/schemas/auth";
import {
  Job,
  JobAlertPreference,
  JobDigest,
  JobLocation,
  JobObservation,
  JobSource,
} from "@forge/db/schemas/job-board";
import { Company, Member } from "@forge/db/schemas/knight-hacks";
import { logger } from "@forge/utils";
import * as discord from "@forge/utils/discord";

import { env } from "../env";

/** The production Knight Hacks server; previews never post there. */
const PRODUCTION_GUILD = "486628710443778071";
const PREFIX = "preview:";
const PING_COMPANY = "preview-co";
/** Only the first job uses this; --overflow's placeholders follow it alone. */
const OVERFLOW_COMPANY = "preview-overflow";

const { values } = parseArgs({
  options: {
    channel: { type: "string" },
    "briefs-only": { type: "boolean", default: false },
    ping: { type: "string", default: "" },
    role: { type: "string" },
    overflow: { type: "boolean", default: false },
    bulk: { type: "boolean", default: false },
    logo: { type: "string" },
  },
});

interface PreviewJob {
  title: string;
  company: string;
  companyKey: string;
  track: JOB_BOARD.JobTrack;
  category: JOB_BOARD.JobCategory;
  locations: string[];
  posted: boolean;
  // Season signals other than the title: a description, or a source's field.
  description?: string;
  sourceData?: Record<string, unknown>;
}

const CURATED: PreviewJob[] = [
  {
    title: "Software Engineer Intern - Summer 2027",
    company: "Preview Co",
    companyKey: OVERFLOW_COMPANY,
    track: "internship",
    category: "swe",
    locations: ["Orlando, FL"],
    posted: true,
  },
  {
    title: "New Grad Software Engineer",
    company: "Preview Co",
    companyKey: PING_COMPANY,
    track: "new_grad",
    category: "swe",
    locations: ["Remote in USA"],
    posted: true,
  },
  {
    title: "Machine Learning Intern",
    company: "Preview Co",
    companyKey: PING_COMPANY,
    track: "internship",
    category: "data_ai",
    locations: ["Seattle, WA", "New York, NY", "Austin, TX", "Remote in USA"],
    posted: true,
    // Like Simplify's off-season list.
    sourceData: { Terms: "Fall 2026, Winter 2027" },
  },
  {
    title: "Product Manager Intern",
    company: "Preview Co",
    companyKey: PING_COMPANY,
    track: "internship",
    category: "pm",
    locations: ["San Francisco, CA"],
    posted: false,
    description: "<p>This internship runs Spring 2027 in our SF office.</p>",
  },
  {
    title: `Hardware Engineering Intern, ${"Silicon Validation and Post-Silicon Bring-Up ".repeat(4).trim()}`,
    company: "Preview Co",
    companyKey: PING_COMPANY,
    track: "internship",
    category: "hardware",
    locations: ["Santa Clara, CA"],
    posted: true,
  },
  {
    title: "C++/C# *Embedded* Engineer_Intern [Robotics] (Summer 2027)",
    company: "Under_Score *Labs* (Preview)",
    companyKey: PING_COMPANY,
    track: "internship",
    category: "swe",
    locations: ["Boston, MA"],
    posted: true,
  },
  {
    title: "Security Analyst Co-op (Winter/Spring 2027)",
    company: "Quiet Corp",
    companyKey: "preview-quiet",
    track: "internship",
    category: "it_security",
    locations: ["Tampa, FL"],
    posted: true,
  },
  {
    title: "Design Generalist, New Grad",
    company: "Quiet Corp",
    companyKey: "preview-quiet",
    track: "new_grad",
    category: "other",
    locations: [],
    posted: true,
  },
  {
    title: "IT Support Analyst, New Grad",
    company: "Quiet Corp",
    companyKey: "preview-quiet",
    track: "new_grad",
    category: "it_security",
    locations: ["Orlando, FL"],
    posted: true,
  },
];

const BULK: PreviewJob[] = Array.from({ length: 8 }, (_, index) => ({
  title: `Software Engineer Intern ${index + 1}`,
  company: `Bulk Co ${index + 1}`,
  companyKey: `preview-bulk-${index + 1}`,
  track: "internship",
  category: "swe",
  locations: ["Orlando, FL"],
  posted: true,
}));

function fail(message: string): never {
  throw new Error(`Preview refused: ${message}`);
}

async function checkSafety(channelId: string) {
  if (env.NODE_ENV === "production") fail("NODE_ENV is production.");
  const host = new URL(dbEnv.DATABASE_URL).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    fail(`DATABASE_URL points at ${host}, not a local database.`);
  }
  const channel = (await discord.api.get(
    Routes.channel(channelId),
  )) as APIChannel;
  const guildId = "guild_id" in channel ? channel.guild_id : undefined;
  if (!guildId) fail("the channel is not in a server.");
  if (guildId === PRODUCTION_GUILD) fail("that is the Knight Hacks server.");
  const guild = (await discord.api.get(Routes.guild(guildId))) as APIGuild;
  logger.info(`Posting to #${channel.name ?? channelId} in "${guild.name}".`);

  // The cycles claim every pending row; anything else would post here too.
  const [stray] = await db
    .select({ id: Job.id })
    .from(Job)
    .where(
      and(
        inArray(Job.deliveryState, ["pending", "sending"]),
        not(like(Job.identityKey, `${PREFIX}%`)),
      ),
    )
    .limit(1);
  if (stray) fail(`job ${stray.id} is pending; preview needs a quiet DB.`);
  return guildId;
}

async function memberFor(discordUserId: string) {
  const [existing] = await db
    .select({ id: Member.id })
    .from(Member)
    .innerJoin(User, eq(User.id, Member.userId))
    .where(eq(User.discordUserId, discordUserId))
    .limit(1);
  if (existing) return existing.id;
  const [user] = await db
    .insert(User)
    .values({ discordUserId })
    .returning({ id: User.id });
  if (!user) throw new Error("Could not create a preview user.");
  const [member] = await db
    .insert(Member)
    .values({
      userId: user.id,
      firstName: "Preview",
      lastName: "Tester",
      discordUser: "preview",
      age: 20,
      email: `${user.id}@preview.test`,
      school: "University of Central Florida",
      levelOfStudy: "Undergraduate University (3+ year)",
      shirtSize: "M",
      dob: "2006-01-01",
      gradDate: "2027-05-01",
    })
    .returning({ id: Member.id });
  if (!member) throw new Error("Could not create a preview member.");
  return member.id;
}

// Placeholder snowflakes: Discord shows them as unknown users and notifies
// nobody.
const overflow = values.overflow
  ? Array.from({ length: 85 }, (_, index) =>
      String(100_000_000_000_000_000n + BigInt(index)),
    )
  : [];

async function seed(channelId: string, pings: string[]) {
  // Clear the last run so the repeat-title check and digest rows start fresh.
  const old = db
    .select({ id: Job.id })
    .from(Job)
    .where(like(Job.identityKey, `${PREFIX}%`));
  await db.delete(JobObservation).where(inArray(JobObservation.jobId, old));
  await db.delete(JobLocation).where(inArray(JobLocation.jobId, old));
  await db.delete(Job).where(like(Job.identityKey, `${PREFIX}%`));
  await db
    .delete(JobAlertPreference)
    .where(like(JobAlertPreference.targetKey, "preview-%"));

  const follow = async (discordUserId: string, companies: string[]) => {
    const memberId = await memberFor(discordUserId);
    await db.insert(JobAlertPreference).values(
      companies.flatMap((targetKey) =>
        (["internship", "new_grad"] as const).map((track) => ({
          memberId,
          track,
          kind: "company" as const,
          targetKey,
        })),
      ),
    );
  };
  // Testers follow both companies, so every Preview Co job pings them.
  for (const id of pings) await follow(id, [PING_COMPANY, OVERFLOW_COMPANY]);
  for (const id of overflow) await follow(id, [OVERFLOW_COMPANY]);

  await db
    .insert(JobSource)
    .values({ provider: "github", boardKey: "preview", label: "Preview Feed" })
    .onConflictDoNothing();
  const [source] = await db
    .select({ id: JobSource.id })
    .from(JobSource)
    .where(
      and(eq(JobSource.provider, "github"), eq(JobSource.boardKey, "preview")),
    );
  if (!source) throw new Error("Could not create the preview source.");

  // Only so the Preview Co posts have a company to take --logo from.
  let companyId: string | null = null;
  if (values.logo) {
    await db
      .insert(Company)
      .values({
        displayName: "Preview Co",
        normalizedDisplayName: "preview co (career preview)",
      })
      .onConflictDoNothing();
    const [company] = await db
      .select({ id: Company.id })
      .from(Company)
      .where(eq(Company.normalizedDisplayName, "preview co (career preview)"));
    companyId = company?.id ?? null;
  }

  const now = new Date();
  const jobs = values.bulk ? [...CURATED, ...BULK] : CURATED;
  for (const [index, preview] of jobs.entries()) {
    const applyUrl = `https://example.com/preview/${index + 1}`;
    const [job] = await db
      .insert(Job)
      .values({
        identityKey: `${PREFIX}${index + 1}`,
        companyLabel: preview.company,
        companyKey: preview.companyKey,
        companyId: preview.company === "Preview Co" ? companyId : null,
        title: preview.title,
        track: preview.track,
        category: preview.category,
        description: preview.description ?? null,
        applyUrl,
        postedAt: preview.posted ? now : null,
        firstSeenAt: now,
        lastSeenAt: now,
        deliveryState: "pending",
        deliveryTrack: preview.track,
        discordChannelId: channelId,
      })
      .returning({ id: Job.id });
    if (!job) throw new Error("Could not create a preview job.");
    if (preview.locations.length) {
      await db.insert(JobLocation).values(
        preview.locations.map((sourceText) => ({
          jobId: job.id,
          sourceText,
          kind: "unknown" as const,
        })),
      );
    }
    await db.insert(JobObservation).values({
      sourceId: source.id,
      jobId: job.id,
      externalId: `${PREFIX}${index + 1}`,
      sourceData: preview.sourceData ?? null,
    });
  }
  return jobs.length;
}

function previewGateway(
  channelId: string,
  guildId: string,
): JobDeliveryGateway {
  let bot: Promise<APIUser> | undefined;
  // A brief's nonce comes from its track and date, so a rerun on the same day
  // repeats it, and Discord returns the earlier message instead of posting.
  // Mixing in a per-run value makes each preview run's messages new.
  const run = randomUUID();
  return {
    // Always the test channel, whatever channel the row was stamped with.
    post: (_ignored, body, files, signal) =>
      discord.api.post(Routes.channelMessages(channelId), {
        body: {
          ...body,
          nonce: createHash("sha256")
            .update(`${run}:${String(body.nonce)}`)
            .digest("base64url")
            .slice(0, 22),
        },
        signal,
        ...(files?.length ? { files } : {}),
      }) as Promise<{ id: string }>,
    listMessagesAfter: (_ignored, afterId) =>
      discord.api.get(Routes.channelMessages(channelId), {
        query: new URLSearchParams({ after: afterId, limit: "100" }),
      }) as Promise<ChannelMessage[]>,
    botUserId: () => {
      bot ??= discord.api.get(Routes.user()) as Promise<APIUser>;
      return bot.then((user) => user.id);
    },
    guildId: () => Promise.resolve(guildId),
    channelId: () => Promise.resolve(channelId),
    // Never touches role membership: it pings the role the tester already holds.
    // Only rows stamped with --channel: a real brief left pending in the
    // local database must not be claimed and posted here.
    sendableChannels: () => Promise.resolve([channelId]),
    companyLogo: async () => {
      const logo = values.logo;
      if (!logo) return null;
      return {
        name: `company-logo${extname(logo)}`,
        data: await readFile(logo),
      };
    },
    syncDigestRole: () =>
      values.role
        ? Promise.resolve({ roleId: values.role, revokeFailed: 0 })
        : Promise.reject(
            new Error("No --role given; brief posts without a ping."),
          ),
  };
}

async function main() {
  const channelId = values.channel;
  if (!channelId || !/^\d{17,20}$/.test(channelId)) {
    fail("pass --channel <test channel id>.");
  }
  const pings = values.ping
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (pings.some((id) => !/^\d{17,20}$/.test(id))) {
    fail("--ping takes Discord user ids separated by commas.");
  }

  const guildId = await checkSafety(channelId);
  const gateway = previewGateway(channelId, guildId);

  if (values["briefs-only"]) {
    const posted = await db
      .select({ id: Job.id })
      .from(Job)
      .where(
        and(
          like(Job.identityKey, `${PREFIX}%`),
          eq(Job.discordChannelId, channelId),
          eq(Job.deliveryState, "sent"),
        ),
      );
    if (posted.length === 0) {
      fail(
        "no preview jobs are posted in --channel yet; run without --briefs-only first.",
      );
    }
  } else {
    const count = await seed(channelId, pings);
    logger.info(`Seeded ${count} preview jobs.`);
    const posts = await runJobDeliveryCycle({
      gateway,
      limit: count,
      // Other members in the local database may follow the same companies;
      // only the testers and placeholders are ever pinged.
      mentionOnly: [...pings, ...overflow],
    });
    logger.info(`Posts: ${JSON.stringify(posts)}`);
  }

  // This run's posts fall in the brief for the first 4 PM Eastern at or after
  // now (a window ends on its 4 PM). A day is 23 to 25 hours, so the latest
  // 4 PM within 26 hours of the one before is the next. The digest runs just
  // past its 2-minute grace.
  const last = digestSchedule(new Date(Date.now() - 1)).scheduledAt;
  const slot = digestSchedule(
    new Date(last.getTime() + 26 * 3_600_000),
  ).scheduledAt;
  const briefNow = new Date(slot.getTime() + 2 * 60_000 + 1_000);
  // One brief per track per 4 PM, whatever the channel: clear only the slot
  // this run uses, which is still in the future, so the real cron never made
  // it and an earlier preview's brief doesn't block this one.
  await db.delete(JobDigest).where(eq(JobDigest.scheduledAt, slot));

  const digests = await runJobDigestCycle({
    gateway,
    now: briefNow,
    allowDevMentions: true,
  });
  logger.info(`Briefs: ${JSON.stringify(digests)}`);
  logger.info(`Done: https://discord.com/channels/${guildId}/${channelId}`);
}

main()
  .catch((error: unknown) => {
    logger.error(error);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
