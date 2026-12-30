import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type {
  APIEmbed,
  APIMessage,
  APIUser,
  RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10";
import { Routes } from "discord-api-types/v10";

import { EVENTS, JOB_BOARD } from "@forge/consts";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  or,
  sql,
} from "@forge/db";
import { db } from "@forge/db/client";
import { DiscordConfig } from "@forge/db/schemas/discord-config";
import {
  Job,
  JobDigest,
  JobLocation,
  JobObservation,
  JobSource,
} from "@forge/db/schemas/job-board";
import { Company } from "@forge/db/schemas/knight-hacks";
import { logger } from "@forge/utils";
import * as discord from "@forge/utils/discord";
import {
  getDiscordConfigId,
  getKnightHacksGuildId,
} from "@forge/utils/discord-config";

import { nodeEnv } from "../../env";
import { findAlertRecipientsForJob } from "./alert-matching";
import { classifySeasons, seasonsDiffer } from "./classify";
import { reconcileDigestRole } from "./digest-subscriptions";

// Delivery contract: .forge/features/career-discord-delivery/srd.md. Discord
// calls happen outside transactions; every write after a claim is fenced on
// the claim token, so a worker that lost its lease can't overwrite a newer one.

const LEASE_MS = 60_000;
// A send still waiting this long into its lease is abandoned before the lease
// runs out. A request Discord already received can still land after another
// worker takes over; the nonce stops that copy only within Discord's window of
// a few minutes.
const SEND_DEADLINE_MS = LEASE_MS - 5_000;
const MAX_ATTEMPTS = 8;
const RETRY_BASE_MS = 30_000;
const RETRY_CAP_MS = 30 * 60_000;
const STALE_MS = 48 * 60 * 60_000;
const DUPLICATE_WINDOW_MS = 30 * 24 * 60 * 60_000;
// Discord allows 100 mentioned users per message; 80 also keeps the text far
// below the 2,000-character limit.
const PINGS_PER_MESSAGE = 80;
// Up to this many pings ride on the post itself (shown above the embed).
const INLINE_PINGS = 9;
// How far back recovery reads before giving up (10 pages of 100 messages).
const HISTORY_PAGES = 10;
const DIGEST_HOUR = 16;
const DIGEST_GRACE_MS = 2 * 60_000;
const DIGEST_VISIBLE_JOBS = 12;
const DESCRIPTION_LIMIT = 4096;
// Long enough for any real title in about two lines; Discord allows 256.
const TITLE_LIMIT = 100;
/** Uploaded with each brief; embed thumbnails need an image file, not an emoji. */
const DIGEST_IMAGE = "digest-thumbnail.png";

/**
 * Loads once and shares the result, but forgets a failure so the next call
 * tries again. Caching a rejected promise would fail every later call until
 * the process restarts.
 */
export function cachedUntilFailure<T>(load: () => Promise<T>) {
  let cached: Promise<T> | undefined;
  return () =>
    (cached ??= load().catch((error: unknown) => {
      cached = undefined;
      throw error;
    }));
}

// Read per brief, two a day: no cache to go stale or hold a failure.
const loadDigestImage = () =>
  readFile(new URL(`./assets/${DIGEST_IMAGE}`, import.meta.url));
const DISCORD_EPOCH = 1_420_070_400_000n;

type Track = JOB_BOARD.JobTrack;
type MessageBody = RESTPostAPIChannelMessageJSONBody;

/** The fields recovery reads from channel history. */
export interface ChannelMessage {
  id: string;
  content: string;
  author: { id: string };
  embeds: {
    url?: string;
    title?: string;
    description?: string;
    footer?: { text: string };
  }[];
}

/** Everything that reaches Discord or the Discord config. Tests swap it. */
export interface JobDeliveryGateway {
  /**
   * `signal` stops a send that hasn't reached Discord yet. A rate-limit wait
   * may ignore it, so the caller also stops waiting at the deadline.
   */
  post: (
    channelId: string,
    body: MessageBody,
    files?: MessageFile[],
    signal?: AbortSignal,
  ) => Promise<{ id: string }>;
  /** Up to 100 messages newer than `afterId`, in any order. */
  listMessagesAfter: (
    channelId: string,
    afterId: string,
  ) => Promise<ChannelMessage[]>;
  /** The bot's own user id; recovery trusts only messages it wrote. */
  botUserId: () => Promise<string>;
  guildId: () => Promise<string>;
  channelId: (track: Track) => Promise<string>;
  /** Syncs the digest role with members' opt-ins; returns the role it checked. */
  syncDigestRole: (
    track: Track,
  ) => Promise<{ roleId: string; revokeFailed: number }>;
  /**
   * The channels this run may post in, or null for any. Outside production a
   * Career channel with no development ID falls back to the real channel, so
   * only channels with a development ID are allowed there.
   */
  sendableChannels: () => Promise<string[] | null>;
  /** The logo officers uploaded for the company in Blade, or null. */
  companyLogo: (companyId: string) => Promise<MessageFile | null>;
}

const loadBotUser = cachedUntilFailure(
  () => discord.api.get(Routes.user()) as Promise<APIUser>,
);

const discordGateway: JobDeliveryGateway = {
  post: (channelId, body, files, signal) =>
    discord.api.post(Routes.channelMessages(channelId), {
      body,
      signal,
      ...(files?.length ? { files } : {}),
    }) as Promise<APIMessage>,
  listMessagesAfter: (channelId, afterId) =>
    discord.api.get(Routes.channelMessages(channelId), {
      query: new URLSearchParams({ after: afterId, limit: "100" }),
    }) as Promise<APIMessage[]>,
  botUserId: () => loadBotUser().then((user) => user.id),
  guildId: getKnightHacksGuildId,
  channelId: (track) =>
    track === "internship"
      ? getDiscordConfigId("career_internship_channel")
      : getDiscordConfigId("career_new_grad_channel"),
  syncDigestRole: (track) => reconcileDigestRole(db, track),
  sendableChannels: async () => {
    if (isProduction()) return null;
    const rows = await db
      .select({ id: DiscordConfig.developmentId })
      .from(DiscordConfig)
      .where(
        inArray(DiscordConfig.key, [
          "career_internship_channel",
          "career_new_grad_channel",
        ]),
      );
    return rows.flatMap((row) => (row.id ? [row.id] : []));
  },
  companyLogo: async (companyId) => {
    const [company] = await db
      .select({ objectName: Company.logoObjectName })
      .from(Company)
      .where(eq(Company.id, companyId));
    if (!company?.objectName) return null;

    // Polling shares this entry point and does not need the MinIO client.
    const { readCompanyImage } = await import("../career/company-image");
    const image = await readCompanyImage(companyId, company.objectName);
    return image
      ? { name: `company-logo.${image.extension}`, data: image.data }
      : null;
  },
};

/** An image uploaded with a message; embeds point at it as `attachment://name`. */
export interface MessageFile {
  name: string;
  data: Buffer;
}

/** One message to send, with the marker recovery looks for in history. */
interface Part {
  key: string;
  body: MessageBody;
  files?: MessageFile[];
}

/** Uploads the image with the message and shows it in the embed's corner. */
function withThumbnail(part: Part, file: MessageFile): Part {
  return {
    ...part,
    body: {
      ...part.body,
      embeds: part.body.embeds?.map((embed) => ({
        ...embed,
        thumbnail: { url: `attachment://${file.name}` },
      })),
    },
    files: [file],
  };
}

type SendOutcome =
  | { status: "sent"; ids: string[]; error: string | null }
  | { status: "rejected"; error: unknown }
  | { status: "ambiguous"; error: unknown }
  | { status: "unconfirmed" }
  | { status: "lost" };

export type JobDeliveryOutcome =
  | "sent"
  | "suppressed"
  | "retrying"
  | "uncertain"
  | "lost";

/** Stable per message, so a resend inside Discord's window is dropped. */
export function deliveryNonce(key: string) {
  // 16 bytes is 22 base64url characters; Discord's nonce limit is 25.
  return createHash("sha256")
    .update(key)
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

const shortHash = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

/** Markers already in the channel: message id, and the members it mentions. */
type Found = Map<string, { id: string; users: string[] }>;

/**
 * A short code that ties a post to the ping messages under it: the post is
 * `ref <code>` and its ping messages are `ref <code>-1`, `-2`, and so on.
 * Only posts with ping messages show it. Recovery still reads it on older
 * messages, and a brief's comes from its key, `digest:<track>:<date>`.
 */
export function deliveryMarker(key: string) {
  const job = /^(job:.+):(\d+)$/.exec(key);
  if (!job?.[1]) return `ref ${shortHash(key)}`;
  const part = Number(job[2]);
  return `ref ${shortHash(job[1])}${part > 0 ? `-${part}` : ""}`;
}

/**
 * Every marker in a message's text. The post's `ref <code>` sits inside its
 * pings' `ref <code>-1`, and `-1` inside `-10`, so a match takes the whole
 * code and never stops short of a digit or a dash.
 */
export const markersIn = (text: string) =>
  [...text.matchAll(/ref [0-9a-f]{12}(?:-\d+)?(?![\w-])/g)].map(
    ([marker]) => marker,
  );

/**
 * How recovery knows a job post with no ref code in its footer: the bot posts
 * one embed per job, titled and linked to it.
 */
const postIdentity = (url: string, title: string) => `post ${url} ${title}`;

/** How recovery knows a brief: its first two lines name the track and day. */
const briefIdentity = (description: string) =>
  `brief ${description.split("\n").slice(0, 2).join("\n")}`;

/** Everything recovery can recognize a message by. */
function identities(message: ChannelMessage) {
  const text = [
    message.content,
    ...message.embeds.map((embed) => embed.footer?.text ?? ""),
  ].join("\n");
  return [
    ...markersIn(text),
    ...message.embeds.flatMap((embed) => [
      ...(embed.url && embed.title
        ? [postIdentity(embed.url, embed.title)]
        : []),
      ...(embed.description ? [briefIdentity(embed.description)] : []),
    ]),
  ];
}

/**
 * The message found under `marker` or any alias. A hit is also stored under
 * `marker`, so later lookups by marker see it.
 */
function locate(found: Found, marker: string, ...aliases: string[]) {
  for (const id of [marker, ...aliases]) {
    const hit = found.get(id);
    if (hit) {
      found.set(marker, hit);
      return hit;
    }
  }
  return undefined;
}

function snowflakeAt(date: Date) {
  return ((BigInt(date.getTime()) - DISCORD_EPOCH) << 22n).toString();
}

/**
 * The cycle's start time plus real elapsed time. Leases and receipts read
 * this instead of the start time, so a cycle slowed by rate limits never
 * hands out a lease that has already expired.
 */
function cycleClock(start: Date) {
  const startedAt = Date.now();
  return () => new Date(start.getTime() + Date.now() - startedAt);
}

function retryAt(attempts: number, now: Date) {
  const delay = Math.min(
    RETRY_CAP_MS,
    RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1),
  );
  return new Date(now.getTime() + delay);
}

/** A 4xx means Discord refused the message, so nothing was posted. */
function isRejection(error: unknown) {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}

function errorText(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

function clip(value: string, limit: number) {
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

/**
 * Plain text for a masked link's label. Discord shows backslash escapes there
 * literally, so markup is replaced instead: brackets would end the label
 * early, and the other characters would format it.
 */
function linkLabel(value: string) {
  return value
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/[*_~|`\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeMarkdown(value: string) {
  return value.replace(/([\\`*_[\]()~|>])/g, "\\$1");
}

const isProduction = () => nodeEnv === "production";

/**
 * Reads the bot's messages since `since` and records every marker in them.
 * `complete` is false when the history is longer than recovery reads, unless
 * `enough` says the markers found so far already answer the question.
 */
async function findMarkers(
  gateway: JobDeliveryGateway,
  channelId: string,
  since: Date,
  enough: (found: Found) => boolean,
) {
  const found: Found = new Map();
  // Another bot could repeat a marker (a quote or mirror bot); only our own
  // messages prove a delivery.
  const botId = await gateway.botUserId();
  let after = snowflakeAt(since);
  for (let page = 0; page < HISTORY_PAGES; page++) {
    const messages = await gateway.listMessagesAfter(channelId, after);
    for (const message of messages) {
      if (message.author.id !== botId) continue;
      for (const marker of identities(message)) {
        if (found.has(marker)) continue;
        found.set(marker, {
          id: message.id,
          users: [...message.content.matchAll(/<@!?(\d+)>/g)].flatMap(
            (match) => (match[1] ? [match[1]] : []),
          ),
        });
      }
    }
    if (messages.length < 100 || enough(found)) {
      return { found, complete: true };
    }
    for (const { id } of messages) {
      if (BigInt(id) > BigInt(after)) after = id;
    }
  }
  return { found, complete: false };
}

/**
 * On recovery, reads which markers already reached the channel. A fresh
 * claim has sent nothing, so it skips the read.
 */
async function sentParts(
  gateway: JobDeliveryGateway,
  channelId: string,
  since: Date,
  recovering: boolean,
  enough: (found: Found) => boolean = () => false,
): Promise<{ found: Found; complete: boolean } | SendOutcome> {
  if (!recovering) return { found: new Map(), complete: true };
  try {
    return await findMarkers(gateway, channelId, since, enough);
  } catch (error) {
    return { status: "ambiguous", error };
  }
}

/** Whether `sentParts` returned history rather than a send outcome. */
const isHistory = (
  result: { found: Found; complete: boolean } | SendOutcome,
): result is { found: Found; complete: boolean } => "found" in result;

/**
 * Sends the parts in order. Parts already in the channel are skipped; the
 * rest go out with the same nonce they had the first time. A refused post
 * stops the send; a refused ping message doesn't stop the ones after it.
 */
async function sendParts({
  channelId,
  gateway,
  parts,
  found,
  renewLease,
}: {
  channelId: string;
  gateway: JobDeliveryGateway;
  parts: Part[];
  found: Found;
  renewLease: () => Promise<boolean>;
}): Promise<SendOutcome> {
  const ids: string[] = [];
  const refused: string[] = [];
  for (const [index, part] of parts.entries()) {
    const existing = found.get(deliveryMarker(part.key));
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    // Read before the renewal, like the lease it writes, so the deadline
    // always ends before the stored lease does.
    const renewedAt = Date.now();
    if (!(await renewLease())) return { status: "lost" };
    const deadline = new AbortController();
    const expired = new Promise<never>((_resolve, reject) =>
      deadline.signal.addEventListener("abort", () =>
        reject(new Error("Send deadline passed.")),
      ),
    );
    const timer = setTimeout(
      () => deadline.abort(),
      renewedAt + SEND_DEADLINE_MS - Date.now(),
    );
    try {
      // The abort keeps a waiting request from reaching Discord; the race
      // stops this worker waiting on a rate limit that ignores it.
      const message = await Promise.race([
        gateway.post(
          channelId,
          {
            ...part.body,
            nonce: deliveryNonce(part.key),
            enforce_nonce: true,
          },
          part.files,
          deadline.signal,
        ),
        expired,
      ]);
      ids.push(message.id);
    } catch (error) {
      if (!isRejection(error)) return { status: "ambiguous", error };
      if (index === 0) return { status: "rejected", error };
      // Discord refused this exact message, so resending it would fail the
      // same way. The other ping messages still go out.
      refused.push(`ping ${deliveryMarker(part.key)}: ${errorText(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    status: "sent",
    ids,
    error: refused.length > 0 ? `Refused ${refused.join("; ")}` : null,
  };
}

function chunk<T>(values: readonly T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

function mentions(userIds: readonly string[]) {
  return `🎯 ${userIds.map((id) => `<@${id}>`).join(" ")}`;
}

type DeliveryJob = typeof Job.$inferSelect;

/** Discord blurple, matching the CS Job Poster embeds members know. */
const EMBED_COLOR = 0x5865f2;

const CATEGORY_EMOJI: Record<JOB_BOARD.JobCategory, string> = {
  analyst: "📊",
  data_ai: "🤖",
  design: "🎨",
  hardware: "🔧",
  it_security: "🔐",
  other: "🧭",
  pm: "📋",
  quant: "📈",
  swe: "💻",
};

/** `2026-12-19` in Eastern time, the old bot's date style. */
const easternDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: EVENTS.CALENDAR_TIME_ZONE,
  }).format(date);

/**
 * The ref code shows only on a post whose pings follow in separate messages,
 * where it ties them together. Recovery knows other posts by their content.
 */
function footer(source: string | null, marker: string | null) {
  return ["Knight Hacks Careers", source ? clip(source, 60) : null, marker]
    .filter(Boolean)
    .join(" · ");
}

function jobEmbed(
  job: DeliveryJob,
  locations: string[],
  marker: string | null,
  { source, seasons }: PostDetails,
) {
  const fields: NonNullable<APIEmbed["fields"]> = [
    { name: "Company", value: clip(job.companyLabel, 1024), inline: true },
    {
      name: "Location",
      value: clip(locations.join(" · ") || "Not listed", 1024),
      inline: true,
    },
    {
      name: "Track",
      value: JOB_BOARD.JOB_TRACK_LABELS[job.track],
      inline: true,
    },
  ];
  // Every internship post has the field; new-grad roles have no season.
  // Inline, so the posted date sits to its right.
  if (job.track === "internship") {
    fields.push({
      name: "Cycle",
      value: clip(seasons.join(", ") || "Not listed", 1024),
      inline: true,
    });
  }
  if (job.postedAt) {
    fields.push({
      name: "Posted",
      value: easternDate(job.postedAt),
      inline: true,
    });
  }
  if (job.category && job.category !== "other") {
    const { label } = JOB_BOARD.JOB_CATEGORY_DEFINITIONS[job.category];
    fields.push({
      name: "Highlights",
      value: `${CATEGORY_EMOJI[job.category]} ${label}`,
    });
  }
  const apply = `[Apply here](${job.applyUrl})`;
  return {
    title: clip(job.title, TITLE_LIMIT),
    url: job.applyUrl,
    // A very long URL would push this past Discord's limit and get the post
    // refused on every retry; the title still links to it.
    ...(apply.length <= DESCRIPTION_LIMIT ? { description: apply } : {}),
    color: EMBED_COLOR,
    fields,
    footer: { text: footer(source, marker) },
  } satisfies APIEmbed;
}

/**
 * A few pings (up to 9) go on the post, above the embed. More than that would
 * push the embed down, so the post is the embed alone and the pings follow in
 * messages under it, 80 per message, each with its own marker. `separate`
 * forces the second layout, and `firstPing` numbers its ping messages;
 * recovery uses both to ping members its earlier messages missed.
 */
/** Where the job came from and when an internship runs, for the embed. */
interface PostDetails {
  source: string | null;
  seasons: string[];
}

export function jobParts(
  job: DeliveryJob,
  locations: string[],
  recipients: readonly string[],
  details: PostDetails = { source: null, seasons: [] },
  separate = false,
  firstPing = 1,
): Part[] {
  const key = (part: number) => `job:${job.id}:${part}`;
  const marked = recipients.length > INLINE_PINGS;
  const embeds = [
    jobEmbed(job, locations, marked ? deliveryMarker(key(0)) : null, details),
  ];
  if (!separate && recipients.length > 0 && recipients.length <= INLINE_PINGS) {
    return [
      {
        key: key(0),
        body: {
          content: mentions(recipients),
          embeds,
          allowed_mentions: { parse: [], users: [...recipients] },
        },
      },
    ];
  }
  return [
    {
      key: key(0),
      body: { embeds, allowed_mentions: { parse: [] } },
    },
    ...chunk(recipients, PINGS_PER_MESSAGE).map((userIds, index) => ({
      key: key(index + firstPing),
      body: {
        content: `${mentions(userIds)}\n-# ${deliveryMarker(key(index + firstPing))}`,
        allowed_mentions: { parse: [], users: userIds },
      },
    })),
  ];
}

const normalizedTitle = (title: unknown) =>
  sql`btrim(regexp_replace(lower(${title}), '[^a-z0-9]+', ' ', 'g'))`;

/** What each source sent for these jobs, first source first. */
async function loadSourceData(jobIds: string[]) {
  const sourceData = new Map<string, (Record<string, unknown> | null)[]>();
  if (jobIds.length === 0) return sourceData;
  const observations = await db
    .select({ jobId: JobObservation.jobId, data: JobObservation.sourceData })
    .from(JobObservation)
    .where(inArray(JobObservation.jobId, jobIds))
    .orderBy(asc(JobObservation.firstSeenAt));
  for (const { jobId, data } of observations) {
    sourceData.set(jobId, [...(sourceData.get(jobId) ?? []), data]);
  }
  return sourceData;
}

async function suppressionReason(
  job: DeliveryJob,
  seasons: string[],
  now: Date,
) {
  // Read now, not from the claim: ingestion can close the job while the
  // post is being built.
  const [current] = await db
    .select({ active: Job.active })
    .from(Job)
    .where(eq(Job.id, job.id));
  if (!current?.active) return "Closed before it was posted.";
  if (now.getTime() - job.firstSeenAt.getTime() > STALE_MS) {
    return "More than 48 hours old when delivery reached it.";
  }
  // A job Forge already lists, announced or from a silent first import, isn't
  // new because another feed links to it differently. Two
  // openings can share a title, so jobs in different states stay apart.
  const windowStart = new Date(now.getTime() - DUPLICATE_WINDOW_MS);
  const states = db
    .select({ state: JobLocation.state })
    .from(JobLocation)
    .where(and(eq(JobLocation.jobId, job.id), isNotNull(JobLocation.state)));
  const knownStates = db
    .select({ state: JobLocation.state })
    .from(JobLocation)
    .where(and(eq(JobLocation.jobId, Job.id), isNotNull(JobLocation.state)));
  const known = and(
    inArray(Job.deliveryState, ["sent", "suppressed"]),
    lt(Job.firstSeenAt, job.firstSeenAt),
    // Rolling feeds never close a job, so one no feed lists anymore is stale.
    gte(Job.lastSeenAt, windowStart),
    or(
      notExists(states),
      notExists(knownStates),
      exists(
        db
          .select({ id: JobLocation.id })
          .from(JobLocation)
          .where(
            and(
              eq(JobLocation.jobId, Job.id),
              inArray(JobLocation.state, states),
            ),
          ),
      ),
    ),
  );
  // ponytail: exact normalized title only; "Intern" vs "Internship" still
  // posts twice. Widen the normalization if the lead wants a looser match.
  const matches = await db
    .select({
      id: Job.id,
      title: Job.title,
      description: Job.description,
      deliveredAt: Job.deliveredAt,
    })
    .from(Job)
    .where(
      and(
        ne(Job.id, job.id),
        eq(Job.companyKey, job.companyKey),
        eq(Job.track, job.track),
        eq(Job.active, true),
        or(
          and(eq(Job.deliveryState, "sent"), gte(Job.deliveredAt, windowStart)),
          known,
        ),
        sql`${normalizedTitle(Job.title)} = ${normalizedTitle(job.title)}`,
      ),
    );
  // Next summer's internship is a new opening while this summer's is still
  // listed, so every match counts, not just the first.
  const sourceData = await loadSourceData(
    seasons.length > 0 ? matches.map((match) => match.id) : [],
  );
  const duplicate = matches.find(
    ({ id, title, description }) =>
      !seasonsDiffer(
        seasons,
        classifySeasons(title, description, sourceData.get(id)),
      ),
  );
  if (!duplicate) return null;
  return duplicate.deliveredAt && duplicate.deliveredAt >= windowStart
    ? `Same company, track and title as job ${duplicate.id}, posted in the last 30 days.`
    : `Same company, track and title as job ${duplicate.id}, which Forge already listed.`;
}

async function claimJob(now: Date, channels: string[] | null) {
  return db.transaction(async (tx) => {
    const [due] = await tx
      .select({ id: Job.id, state: Job.deliveryState })
      .from(Job)
      .where(
        and(
          channels ? inArray(Job.discordChannelId, channels) : undefined,
          or(
            and(
              eq(Job.deliveryState, "pending"),
              or(
                isNull(Job.deliveryNextAttemptAt),
                lte(Job.deliveryNextAttemptAt, now),
              ),
            ),
            and(
              eq(Job.deliveryState, "sending"),
              lte(Job.deliveryLeaseExpiresAt, now),
            ),
          ),
        ),
      )
      .orderBy(asc(Job.firstSeenAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!due) return null;

    const token = randomUUID();
    const [job] = await tx
      .update(Job)
      .set({
        deliveryState: "sending",
        deliveryClaimToken: token,
        deliveryLeaseExpiresAt: new Date(now.getTime() + LEASE_MS),
        deliveryNextAttemptAt: null,
        deliveryAttempts: sql`${Job.deliveryAttempts} + 1`,
      })
      .where(eq(Job.id, due.id))
      .returning();
    return job ? { job, token, recovering: due.state === "sending" } : null;
  });
}

async function updateClaimedJob(
  id: string,
  token: string,
  values: Partial<typeof Job.$inferInsert>,
) {
  const rows = await db
    .update(Job)
    .set(values)
    .where(and(eq(Job.id, id), eq(Job.deliveryClaimToken, token)))
    .returning({ id: Job.id });
  return rows.length > 0;
}

const released = { deliveryClaimToken: null, deliveryLeaseExpiresAt: null };

async function deliverJob(
  claim: NonNullable<Awaited<ReturnType<typeof claimJob>>>,
  gateway: JobDeliveryGateway,
  clock: () => Date,
  mentions: boolean,
  mentionOnly: readonly string[] | undefined,
): Promise<JobDeliveryOutcome> {
  const { job, token, recovering } = claim;
  const finish = async (
    outcome: JobDeliveryOutcome,
    values: Partial<typeof Job.$inferInsert>,
  ) =>
    (await updateClaimedJob(job.id, token, { ...released, ...values }))
      ? outcome
      : "lost";

  const markSent = (ids: string[], error: string | null) =>
    finish("sent", {
      deliveryState: "sent",
      discordMessageId: ids[0],
      deliveredAt: clock(),
      deliveryError: error,
    });
  const channelId = job.discordChannelId;
  if (!channelId) {
    // The destination check makes this unreachable; it narrows the type.
    return finish("uncertain", {
      deliveryState: "uncertain",
      deliveryError: "No channel.",
    });
  }
  const postKey = `job:${job.id}:0`;
  const postMarker = deliveryMarker(postKey);
  const postId = postIdentity(job.applyUrl, clip(job.title, TITLE_LIMIT));
  if (job.deliveryAttempts > MAX_ATTEMPTS) {
    const stopped = `Stopped after ${MAX_ATTEMPTS} attempts. ${job.deliveryError ?? ""}`;
    // The last attempt may have posted and then lost Discord's reply.
    const history = await sentParts(
      gateway,
      channelId,
      job.firstSeenAt,
      recovering,
      (found) => Boolean(locate(found, postMarker, postId)),
    );
    const post = isHistory(history)
      ? locate(history.found, postMarker, postId)
      : undefined;
    return post
      ? markSent([post.id], stopped)
      : finish("uncertain", {
          deliveryState: "uncertain",
          deliveryError: stopped,
        });
  }

  // A fresh claim has posted nothing, so a failure before sending hands the
  // job back as pending and the next claim reruns every check. A recovering
  // claim may already have posted: it waits for its lease to expire and
  // checks history again.
  const release = (error: unknown) => {
    if (recovering) throw error;
    logger.error(`Career delivery could not build job ${job.id}`, error);
    return finish("retrying", {
      deliveryState: "pending",
      deliveryNextAttemptAt: retryAt(job.deliveryAttempts, clock()),
      deliveryError: errorText(error),
    });
  };
  const settleJob = (result: SendOutcome) => {
    const settledAt = clock();
    return settle(result, {
      attempts: job.deliveryAttempts,
      finish,
      now: settledAt,
      keepClaim: (values) =>
        updateClaimedJob(job.id, token, {
          deliveryLeaseExpiresAt: values.retryAt,
          deliveryError: values.error,
        }),
      retryLater: (values) =>
        finish("retrying", {
          deliveryState: "pending",
          deliveryNextAttemptAt: values.retryAt,
          deliveryError: values.error,
        }),
      sent: markSent,
    });
  };

  let recipients: string[];
  let seasons: string[];
  let build: (
    people: string[],
    separate: boolean,
    firstPing?: number,
  ) => Part[];
  try {
    const locations = await db
      .select({ text: JobLocation.sourceText })
      .from(JobLocation)
      .where(eq(JobLocation.jobId, job.id));
    // Mentions come from saved preferences at send time, and never outside
    // production (where the config falls back to the real channels) unless
    // the preview script asks for them.
    const matched = mentions ? await findAlertRecipientsForJob(db, job.id) : [];
    recipients = mentionOnly
      ? matched.filter((id) => mentionOnly.includes(id))
      : matched;
    // Every source that saw the job, first one first: the first names the
    // feed in the footer, and any of them may state the season.
    const observations = await db
      .select({ label: JobSource.label, data: JobObservation.sourceData })
      .from(JobObservation)
      .innerJoin(JobSource, eq(JobSource.id, JobObservation.sourceId))
      .where(eq(JobObservation.jobId, job.id))
      .orderBy(asc(JobObservation.firstSeenAt));
    seasons =
      job.track === "internship"
        ? classifySeasons(
            job.title,
            job.description,
            observations.map((observation) => observation.data),
          )
        : [];
    const details = { source: observations[0]?.label ?? null, seasons };
    build = (people, separate, firstPing) =>
      jobParts(
        job,
        locations.map((location) => location.text),
        people,
        details,
        separate,
        firstPing,
      );
  } catch (error) {
    return release(error);
  }

  // Recovery reads the whole history since the job was first seen: earlier
  // attempts may have sent more ping messages than today's followers need,
  // so their count can't be worked out from the current recipients.
  const history = await sentParts(
    gateway,
    channelId,
    job.firstSeenAt,
    recovering,
  );
  if (!isHistory(history)) return settleJob(history);
  const post = locate(history.found, postMarker, postId);
  if (!post && !history.complete) return settleJob({ status: "unconfirmed" });
  let parts: Part[];
  if (post && !history.complete) {
    // The post is out, but older ping messages may sit past what recovery
    // reads. Pinging again could ping someone twice, so stop here.
    return markSent(
      [post.id],
      "Channel history too long to check its pings; sent no more.",
    );
  }
  if (post) {
    // Recipients are read again on recovery, so they can change between
    // attempts. The messages already out decide: whoever they mention is
    // done, and the rest are pinged in new messages numbered after the last.
    const ours = [...history.found].filter(
      ([marker]) =>
        marker === postMarker || marker.startsWith(`${postMarker}-`),
    );
    const pinged = new Set(ours.flatMap(([, part]) => part.users));
    const last = Math.max(
      ...ours.map(([marker]) => Number(/-(\d+)$/.exec(marker)?.[1] ?? 0)),
    );
    parts = build(
      recipients.filter((id) => !pinged.has(id)),
      true,
      last + 1,
    );
  } else {
    parts = build(recipients, false);
  }
  // The post isn't in the channel yet: a fresh claim, or a worker that died
  // before posting. Either way the closed, stale and repeat checks apply.
  if (!post) {
    try {
      const reason = await suppressionReason(job, seasons, clock());
      if (reason) {
        return finish("suppressed", {
          deliveryState: "suppressed",
          deliveryError: reason,
        });
      }
      // Read only now, so an image never holds up recording a post that
      // already went out. A missing or unreadable company logo falls back to
      // the Knight Hacks logo.
      const companyLogo = job.companyId
        ? await gateway.companyLogo(job.companyId).catch((error: unknown) => {
            logger.warn(`Career logo failed for job ${job.id}`, error);
            return null;
          })
        : null;
      const logo = companyLogo ?? {
        name: DIGEST_IMAGE,
        data: await loadDigestImage(),
      };
      const [first, ...rest] = parts;
      if (first) parts = [withThumbnail(first, logo), ...rest];
    } catch (error) {
      return release(error);
    }
  }

  return settleJob(
    await sendParts({
      channelId,
      gateway,
      parts,
      found: history.found,
      renewLease: () =>
        updateClaimedJob(job.id, token, {
          deliveryLeaseExpiresAt: new Date(clock().getTime() + LEASE_MS),
        }),
    }),
  );
}

/** Turns a send outcome into the row's next state; shared by jobs and digests. */
async function settle(
  result: SendOutcome,
  handlers: {
    attempts: number;
    now: Date;
    finish: (
      outcome: JobDeliveryOutcome,
      values: { deliveryState: "uncertain"; deliveryError: string },
    ) => Promise<JobDeliveryOutcome>;
    keepClaim: (values: { retryAt: Date; error: string }) => Promise<boolean>;
    retryLater: (values: {
      retryAt: Date;
      error: string;
    }) => Promise<JobDeliveryOutcome>;
    sent: (ids: string[], error: string | null) => Promise<JobDeliveryOutcome>;
  },
): Promise<JobDeliveryOutcome> {
  const { attempts, now } = handlers;
  switch (result.status) {
    case "sent":
      return handlers.sent(result.ids, result.error);
    case "lost":
      return "lost";
    case "unconfirmed":
      return handlers.finish("uncertain", {
        deliveryState: "uncertain",
        deliveryError:
          "Couldn't confirm the message in channel history; check the channel before resending.",
      });
    case "ambiguous":
      // Discord may have posted it. Stay claimed; recovery checks history
      // once the extended lease runs out.
      return (await handlers.keepClaim({
        retryAt: retryAt(attempts, now),
        error: errorText(result.error),
      }))
        ? "retrying"
        : "lost";
    case "rejected": {
      const error = errorText(result.error);
      if (attempts >= MAX_ATTEMPTS) {
        return handlers.finish("uncertain", {
          deliveryState: "uncertain",
          deliveryError: error,
        });
      }
      return handlers.retryLater({ retryAt: retryAt(attempts, now), error });
    }
  }
}

/** Posts due jobs one claim at a time. Cron calls this every minute. */
export async function runJobDeliveryCycle({
  now = new Date(),
  limit = 25,
  gateway = discordGateway,
  mentionOnly,
}: {
  now?: Date;
  limit?: number;
  gateway?: JobDeliveryGateway;
  /**
   * Preview only: ping opted-in members outside production too, but only
   * these Discord users.
   */
  mentionOnly?: readonly string[];
} = {}) {
  const counts: Record<JobDeliveryOutcome, number> = {
    sent: 0,
    suppressed: 0,
    retrying: 0,
    uncertain: 0,
    lost: 0,
  };
  const mentions = Boolean(mentionOnly) || isProduction();
  const clock = cycleClock(now);
  const channels = await gateway.sendableChannels();
  for (let index = 0; index < limit; index++) {
    const claim = await claimJob(clock(), channels);
    if (!claim) break;
    try {
      counts[await deliverJob(claim, gateway, clock, mentions, mentionOnly)]++;
    } catch (error) {
      // The lease expires and recovery picks the job up again.
      logger.error(`Career delivery failed for job ${claim.job.id}`, error);
    }
  }
  return counts;
}

// ---- Daily digest ----

function easternParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: EVENTS.CALENDAR_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    wallClock: Date.UTC(
      value("year"),
      value("month") - 1,
      value("day"),
      value("hour"),
      value("minute"),
      value("second"),
    ),
  };
}

/** The instant that is `hour`:00 Eastern on the given Eastern calendar day. */
function easternInstant(year: number, month: number, day: number) {
  const guess = Date.UTC(year, month - 1, day, DIGEST_HOUR);
  const offset = easternParts(new Date(guess)).wallClock - guess;
  return new Date(guess - offset);
}

/** The latest 4 PM Eastern at or before `now`, and the one before it. */
export function digestSchedule(now: Date) {
  const today = easternParts(now);
  let day = new Date(Date.UTC(today.year, today.month - 1, today.day));
  let scheduledAt = easternInstant(
    day.getUTCFullYear(),
    day.getUTCMonth() + 1,
    day.getUTCDate(),
  );
  if (scheduledAt > now) {
    day = new Date(day.getTime() - 86_400_000);
    scheduledAt = easternInstant(
      day.getUTCFullYear(),
      day.getUTCMonth() + 1,
      day.getUTCDate(),
    );
  }
  const before = new Date(day.getTime() - 86_400_000);
  return {
    dateKey: day.toISOString().slice(0, 10),
    scheduledAt,
    windowStart: easternInstant(
      before.getUTCFullYear(),
      before.getUTCMonth() + 1,
      before.getUTCDate(),
    ),
  };
}

async function scheduleDigests(
  now: Date,
  gateway: JobDeliveryGateway,
  channels: string[] | null,
) {
  // Wait out the grace period so a job post still finishing at 4 PM commits
  // its deliveredAt before the brief reads the window. Without it, a job
  // stamped 3:59:59 but saved after the read misses both days' briefs.
  const { scheduledAt, windowStart } = digestSchedule(
    new Date(now.getTime() - DIGEST_GRACE_MS),
  );
  for (const track of JOB_BOARD.JOB_TRACKS) {
    let channelId: string;
    try {
      channelId = await gateway.channelId(track);
    } catch (error) {
      logger.error(`Career digest has no ${track} channel`, error);
      continue;
    }
    if (channels && !channels.includes(channelId)) continue;
    await db
      .insert(JobDigest)
      .values({
        track,
        scheduledAt,
        windowStart,
        windowEnd: scheduledAt,
        discordChannelId: channelId,
      })
      .onConflictDoNothing();
  }
}

async function claimDigest(now: Date, channels: string[] | null) {
  return db.transaction(async (tx) => {
    const [due] = await tx
      .select({ id: JobDigest.id, state: JobDigest.deliveryState })
      .from(JobDigest)
      .where(
        and(
          channels ? inArray(JobDigest.discordChannelId, channels) : undefined,
          or(
            and(
              eq(JobDigest.deliveryState, "pending"),
              or(
                isNull(JobDigest.nextAttemptAt),
                lte(JobDigest.nextAttemptAt, now),
              ),
            ),
            and(
              eq(JobDigest.deliveryState, "sending"),
              lte(JobDigest.leaseExpiresAt, now),
            ),
          ),
        ),
      )
      .orderBy(asc(JobDigest.scheduledAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!due) return null;

    const token = randomUUID();
    const [digest] = await tx
      .update(JobDigest)
      .set({
        deliveryState: "sending",
        claimToken: token,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
        nextAttemptAt: null,
        attempts: sql`${JobDigest.attempts} + 1`,
      })
      .where(eq(JobDigest.id, due.id))
      .returning();
    return digest
      ? { digest, token, recovering: due.state === "sending" }
      : null;
  });
}

async function updateClaimedDigest(
  id: string,
  token: string,
  values: Partial<typeof JobDigest.$inferInsert>,
) {
  const rows = await db
    .update(JobDigest)
    .set(values)
    .where(and(eq(JobDigest.id, id), eq(JobDigest.claimToken, token)))
    .returning({ id: JobDigest.id });
  return rows.length > 0;
}

type DigestJob = Pick<
  DeliveryJob,
  "companyLabel" | "title" | "discordMessageId"
> & {
  /** Shown in small gray text under the row. */
  locations?: string[];
  /** New-grad brief only: rows are grouped under it. */
  category?: JOB_BOARD.JobCategory | null;
  /** Internship brief only: rows are grouped under these. */
  seasons?: string[];
};

/** The internship brief always lists every season, with a note when empty. */
const SEASON_SECTIONS = [
  { season: "Winter", emoji: "❄️", empty: "Nowhere to be seen 👀" },
  { season: "Spring", emoji: "🌸", empty: "Still hibernating... 🐻" },
  { season: "Summer", emoji: "☀️", empty: "Gone fishing 🎣" },
  { season: "Fall", emoji: "🍂", empty: "Just tumbleweeds 🌵" },
] as const;

interface DigestSection {
  heading: string | null;
  empty: string | null;
  jobs: DigestJob[];
}

/**
 * A job that runs in several seasons is listed under each of them, but the
 * brief still counts it once. Jobs with no known season go last, under a
 * heading that only shows when there are some.
 */
function seasonSections(jobs: DigestJob[]): DigestSection[] {
  const sections: DigestSection[] = SEASON_SECTIONS.map(
    ({ season, emoji, empty }) => ({
      heading: `### ${emoji} ${season}`,
      empty: `*${empty}*`,
      jobs: jobs.filter((job) =>
        job.seasons?.some((label) => label.split(" ")[0] === season),
      ),
    }),
  );
  const unknown = jobs.filter((job) => !job.seasons?.length);
  return unknown.length > 0
    ? [
        ...sections,
        { heading: "### ❓ Season not listed", empty: null, jobs: unknown },
      ]
    : sections;
}

/**
 * The new-grad brief groups rows by category, in the usual category order,
 * listing only the categories that have jobs. Uncategorized jobs count as
 * Other.
 */
function categorySections(jobs: DigestJob[]): DigestSection[] {
  return JOB_BOARD.JOB_CATEGORIES.flatMap((category) => {
    const group = jobs.filter((job) => (job.category ?? "other") === category);
    if (group.length === 0) return [];
    const { label } = JOB_BOARD.JOB_CATEGORY_DEFINITIONS[category];
    return [
      {
        heading: `### ${CATEGORY_EMOJI[category]} ${label}`,
        empty: null,
        jobs: group,
      },
    ];
  });
}

/** The brief's title names the track. */
const DIGEST_TRACKS: Record<Track, { emoji: string; label: string }> = {
  internship: { emoji: "💼", label: "Internship" },
  new_grad: { emoji: "🎓", label: "New Grad" },
};

/** A brief's first two lines; recovery also knows the brief by them. */
function briefHeading(track: Track, scheduledAt: Date) {
  const { emoji, label } = DIGEST_TRACKS[track];
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: EVENTS.CALENDAR_TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(scheduledAt);
  return `# Daily Brief - ${emoji} ${label}\n📅 ${day}`;
}

export function digestEmbed({
  channelId,
  guildId,
  jobs,
  scheduledAt,
  track,
}: {
  channelId: string;
  guildId: string;
  jobs: DigestJob[];
  scheduledAt: Date;
  track: Track;
}): APIEmbed {
  const { label } = DIGEST_TRACKS[track];
  const roles = `**${jobs.length}** fresh ${label} role${jobs.length === 1 ? "" : "s"}`;
  const header = `${briefHeading(track, scheduledAt)}\n\n${roles} since the last brief!`;
  const more = (count: number) => `*+ ${count} more in this channel.*`;
  // Escaping can double a location's length, so rows are added only while
  // the description, plus room for the "+N more" line, fits Discord's limit.
  const budget = DESCRIPTION_LIMIT - more(jobs.length).length - 1;
  const sections: DigestSection[] =
    track === "internship" ? seasonSections(jobs) : categorySections(jobs);
  const fixed = sections.flatMap(({ heading, empty, jobs: group }) => [
    ...(heading ? [heading] : []),
    ...(empty && group.length === 0 ? [empty] : []),
  ]);
  // Headings and empty notes always show; rows get what's left.
  let length = fixed.reduce(
    (sum, line) => sum + 1 + line.length,
    header.length,
  );
  const lines: string[] = [];
  const shown = new Set<DigestJob>();
  let rows = 0;
  let full = false;
  for (const { heading, empty, jobs: group } of sections) {
    if (heading) lines.push(heading);
    if (empty && group.length === 0) lines.push(empty);
    for (const job of group) {
      if (full || rows === DIGEST_VISIBLE_JOBS) {
        full = true;
        break;
      }
      const text = linkLabel(
        `${clip(job.companyLabel, 60)} — ${clip(job.title, 110)}`,
      );
      const where = escapeMarkdown(
        clip(
          job.locations?.length
            ? job.locations.join(" · ")
            : "Location not listed",
          100,
        ),
      );
      const line = `**${rows + 1}.** [${text}](https://discord.com/channels/${guildId}/${channelId}/${job.discordMessageId})\n-# ${where}`;
      if (length + 1 + line.length > budget) {
        full = true;
        break;
      }
      lines.push(line);
      length += 1 + line.length;
      rows++;
      shown.add(job);
    }
  }
  const hidden = jobs.length - shown.size;
  if (hidden > 0) lines.push(more(hidden));
  return {
    description: `${header}\n${lines.join("\n")}`,
    color: EMBED_COLOR,
    thumbnail: { url: `attachment://${DIGEST_IMAGE}` },
    footer: { text: footer(null, null) },
  };
}

async function deliverDigest(
  claim: NonNullable<Awaited<ReturnType<typeof claimDigest>>>,
  gateway: JobDeliveryGateway,
  clock: () => Date,
  mentions: boolean,
): Promise<JobDeliveryOutcome> {
  const { digest, token, recovering } = claim;
  const finish = async (
    outcome: JobDeliveryOutcome,
    values: Partial<typeof JobDigest.$inferInsert>,
  ) =>
    (await updateClaimedDigest(digest.id, token, {
      claimToken: null,
      leaseExpiresAt: null,
      ...values,
    }))
      ? outcome
      : "lost";

  const key = `digest:${digest.track}:${digestSchedule(digest.scheduledAt).dateKey}`;
  // Briefs sent before the ref left the footer still carry it.
  const marker = deliveryMarker(key);
  const briefId = briefIdentity(briefHeading(digest.track, digest.scheduledAt));
  if (digest.attempts > MAX_ATTEMPTS) {
    const stopped = `Stopped after ${MAX_ATTEMPTS} attempts. ${digest.lastError ?? ""}`;
    // The last attempt may have posted and then lost Discord's reply.
    const history = await sentParts(
      gateway,
      digest.discordChannelId,
      digest.scheduledAt,
      recovering,
      (found) => Boolean(locate(found, marker, briefId)),
    );
    const posted = isHistory(history)
      ? locate(history.found, marker, briefId)
      : undefined;
    return posted
      ? finish("sent", {
          deliveryState: "sent",
          discordMessageId: posted.id,
          deliveredAt: clock(),
          lastError: stopped,
        })
      : finish("uncertain", { deliveryState: "uncertain", lastError: stopped });
  }
  const buildFailed = (error: unknown) => {
    // Same rule as jobs: only a fresh claim is safe to hand back, because
    // nothing has been posted for it yet.
    if (recovering) throw error;
    logger.error(`Career digest could not build ${digest.id}`, error);
    return finish("retrying", {
      deliveryState: "pending",
      nextAttemptAt: retryAt(digest.attempts, clock()),
      lastError: errorText(error),
    });
  };
  let jobs: DigestJob[];
  try {
    const rows = await db
      .select({
        id: Job.id,
        companyLabel: Job.companyLabel,
        title: Job.title,
        description: Job.description,
        category: Job.category,
        discordMessageId: Job.discordMessageId,
      })
      .from(Job)
      .where(
        and(
          eq(Job.deliveryState, "sent"),
          eq(Job.deliveryTrack, digest.track),
          eq(Job.discordChannelId, digest.discordChannelId),
          gt(Job.deliveredAt, digest.windowStart),
          lte(Job.deliveredAt, digest.windowEnd),
        ),
      )
      .orderBy(asc(Job.deliveredAt));
    const locations = new Map<string, string[]>();
    if (rows.length > 0) {
      const found = await db
        .select({ jobId: JobLocation.jobId, text: JobLocation.sourceText })
        .from(JobLocation)
        .where(
          inArray(
            JobLocation.jobId,
            rows.map((row) => row.id),
          ),
        );
      for (const { jobId, text } of found) {
        locations.set(jobId, [...(locations.get(jobId) ?? []), text]);
      }
    }
    const sourceData = await loadSourceData(
      digest.track === "internship" ? rows.map((row) => row.id) : [],
    );
    jobs = rows.map(({ id, description, ...row }) => ({
      ...row,
      locations: locations.get(id) ?? [],
      seasons:
        digest.track === "internship"
          ? classifySeasons(row.title, description, sourceData.get(id))
          : [],
    }));
  } catch (error) {
    return buildFailed(error);
  }

  const settleDigest = (result: SendOutcome) => {
    const settledAt = clock();
    return settle(result, {
      attempts: digest.attempts,
      now: settledAt,
      finish: (outcome, values) =>
        finish(outcome, {
          deliveryState: values.deliveryState,
          lastError: values.deliveryError,
        }),
      keepClaim: (values) =>
        updateClaimedDigest(digest.id, token, {
          leaseExpiresAt: values.retryAt,
          lastError: values.error,
        }),
      retryLater: (values) =>
        finish("retrying", {
          deliveryState: "pending",
          nextAttemptAt: values.retryAt,
          lastError: values.error,
        }),
      sent: (ids) =>
        finish("sent", {
          deliveryState: "sent",
          discordMessageId: ids[0],
          deliveredAt: settledAt,
          lastError: null,
        }),
    });
  };

  const history = await sentParts(
    gateway,
    digest.discordChannelId,
    digest.scheduledAt,
    recovering,
    (found) => Boolean(locate(found, marker, briefId)),
  );
  if (!isHistory(history)) return settleDigest(history);
  const posted = locate(history.found, marker, briefId);
  if (!posted && !history.complete) {
    return settleDigest({ status: "unconfirmed" });
  }
  // Already in the channel: record it without syncing the role again.
  if (posted) {
    return settleDigest({ status: "sent", ids: [posted.id], error: null });
  }
  // Not posted yet, on a fresh claim or after a worker died before posting.
  if (jobs.length === 0) {
    return finish("suppressed", {
      deliveryState: "suppressed",
      lastError: "No jobs were posted in this window.",
    });
  }
  // Loaded only now, so a file or Discord problem never blocks recording a
  // brief that already went out.
  let image: Buffer;
  let guildId: string;
  try {
    image = await loadDigestImage();
    guildId = await gateway.guildId();
  } catch (error) {
    return buildFailed(error);
  }

  let roleId: string | null = null;
  if (mentions) {
    try {
      const sync = await gateway.syncDigestRole(digest.track);
      if (sync.revokeFailed === 0) {
        roleId = sync.roleId;
      } else {
        // Someone who opted out may still hold the role; don't ping it.
        logger.warn(
          `Career digest skipped the ${digest.track} ping: ${sync.revokeFailed} opt-outs still hold the role.`,
        );
      }
    } catch (error) {
      // The brief still goes out; it just doesn't ping the role.
      logger.error(`Career digest role sync failed for ${digest.track}`, error);
    }
  }
  const part: Part = {
    key,
    files: [{ name: DIGEST_IMAGE, data: image }],
    body: {
      ...(roleId ? { content: `<@&${roleId}>` } : {}),
      embeds: [
        digestEmbed({
          channelId: digest.discordChannelId,
          guildId,
          jobs,
          scheduledAt: digest.scheduledAt,
          track: digest.track,
        }),
      ],
      allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] },
    },
  };

  return settleDigest(
    await sendParts({
      channelId: digest.discordChannelId,
      gateway,
      parts: [part],
      found: history.found,
      renewLease: () =>
        updateClaimedDigest(digest.id, token, {
          leaseExpiresAt: new Date(clock().getTime() + LEASE_MS),
        }),
    }),
  );
}

/** Schedules today's briefs once 4 PM Eastern passes, then sends due ones. */
export async function runJobDigestCycle({
  now = new Date(),
  gateway = discordGateway,
  allowDevMentions = false,
}: {
  now?: Date;
  gateway?: JobDeliveryGateway;
  /** Preview only: ping the digest role outside production too. */
  allowDevMentions?: boolean;
} = {}) {
  // Started before scheduling, so a slow schedule step still counts against
  // the first claim's lease.
  const clock = cycleClock(now);
  const mentions = allowDevMentions || isProduction();
  const channels = await gateway.sendableChannels();
  await scheduleDigests(now, gateway, channels);
  const outcomes: JobDeliveryOutcome[] = [];
  // Two tracks a day; a few extra cover leftover retries.
  for (let index = 0; index < 4; index++) {
    const claim = await claimDigest(clock(), channels);
    if (!claim) break;
    try {
      outcomes.push(await deliverDigest(claim, gateway, clock, mentions));
    } catch (error) {
      logger.error(`Career digest failed for ${claim.digest.id}`, error);
    }
  }
  return outcomes;
}
