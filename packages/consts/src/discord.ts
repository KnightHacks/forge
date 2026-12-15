import { IS_PROD } from "./util";

//
// Discord organizational state — guild, channel, and role IDs — is no longer
// hard-coded here. It lives in the `knight_hacks_discord_config` table and is
// read through `@forge/utils/discord-config`.
//
// A Discord server gets reorganized and an officer team turns over roughly
// every year, so every one of those IDs failed the "would this require a
// developer change next year?" test. What stays in this file is the part that
// genuinely is a code contract: the set of settings the platform knows how to
// look up, and the kinds of Discord object they point at.
//

/**
 * The kind of Discord object a config row points at. Purely descriptive: it
 * tells an officer editing a row whether to paste a server ID, a channel ID, or
 * a role ID. Nothing branches on it.
 */
export const CONFIG_KINDS = ["channel", "guild", "role"] as const;

export type ConfigKind = (typeof CONFIG_KINDS)[number];

/**
 * Every setting the platform supports in `knight_hacks_discord_config`.
 *
 * This is a code contract. A key can be registered before its delivery consumer
 * lands; CONFIG_KEY_CONSUMERS records whether anything reads it yet. The values
 * behind the keys are organizational state and belong to the table.
 *
 * Keys are stable identifiers — renaming one is a breaking change that needs a
 * data migration, exactly like renaming a column.
 */
export const CONFIG_KEYS = [
  "guild",
  "log_channel",
  "recruiting_channel",
  // Career routing (#648); API and cron consumers land in #651, #653, and #654.
  "career_internship_channel",
  "career_new_grad_channel",
  "career_source_health_channel",
  "officer_role",
  "admin_role",
  "volunteer_role",
  "alumni_role",
  "vip_role",
  "outreach_director_role",
  "design_director_role",
  "development_director_role",
  "sponsorship_director_role",
  "workshops_director_role",
  "projects_mentorship_director_role",
  "career_internship_digest_role",
  "career_new_grad_digest_role",
] as const;

export type ConfigKey = (typeof CONFIG_KEYS)[number];

/** Settings that can intentionally have no Discord destination. */
export const OPTIONAL_CONFIG_KEYS = [
  "career_source_health_channel",
] as const satisfies readonly ConfigKey[];

export type OptionalConfigKey = (typeof OPTIONAL_CONFIG_KEYS)[number];

/**
 * What reads each setting, in officer-facing terms. An empty array means the
 * platform does not resolve this key yet.
 *
 * `satisfies Record<ConfigKey, ...>` is the point. Adding a key to
 * {@link CONFIG_KEYS} without answering "what reads it?" is a type error, which
 * is the only moment anyone is in a position to answer honestly.
 *
 * The labels are copy and are not verified against anything. The live/inert
 * split is, by `packages/utils/src/tests/discord-config-consumers.test.ts`,
 * which scans for the call sites this describes.
 */
export const CONFIG_KEY_CONSUMERS = {
  guild: [
    "Discord message archive",
    "Role sync and role linking",
    "Discord event projection",
    "T.K. Discord bot",
    "Role-sync and alumni cron jobs",
  ],
  log_channel: ["Blade admin action log embeds"],
  recruiting_channel: ["Recruiting notifications posted by form callbacks"],
  career_internship_channel: [
    "Required by Career polling to save pending internship destinations",
    "Internship daily digests",
  ],
  career_new_grad_channel: [
    "Required by Career polling to save pending new-grad destinations",
    "New-grad daily digests",
  ],
  career_source_health_channel: [],
  career_internship_digest_role: [
    "Internship digest subscriptions and role repair",
    "Internship daily digest role ping",
  ],
  career_new_grad_digest_role: [
    "New-grad digest subscriptions and role repair",
    "New-grad daily digest role ping",
  ],
  alumni_role: ["Nightly alumni grant/revoke cron"],
  officer_role: [],
  admin_role: [],
  volunteer_role: [],
  vip_role: [],
  outreach_director_role: ["Recruiting notifications posted by form callbacks"],
  design_director_role: ["Recruiting notifications posted by form callbacks"],
  development_director_role: [
    "Recruiting notifications posted by form callbacks",
  ],
  sponsorship_director_role: [
    "Recruiting notifications posted by form callbacks",
  ],
  workshops_director_role: [
    "Recruiting notifications posted by form callbacks",
  ],
  projects_mentorship_director_role: [
    "Recruiting notifications posted by form callbacks",
  ],
} as const satisfies Record<ConfigKey, readonly string[]>;

/** Keys some code resolves. Ordered by {@link CONFIG_KEYS}, not alphabetically. */
export const LIVE_CONFIG_KEYS = CONFIG_KEYS.filter(
  (key) => CONFIG_KEY_CONSUMERS[key].length > 0,
);

/** Keys nothing resolves. Editing one changes no platform behavior. */
export const INERT_CONFIG_KEYS = CONFIG_KEYS.filter(
  (key) => CONFIG_KEY_CONSUMERS[key].length === 0,
);

/**
 * @deprecated Read `"guild"` from `@forge/utils/discord-config` instead.
 *
 * These three survive only because `apps/blade`'s Playwright specs and
 * `@forge/api`'s role-management test fixture still compare against the literal
 * snowflake, and `apps/blade` is out of scope for this change. Delete them once
 * those fixtures resolve the guild from the config table.
 */
export const PROD_KNIGHTHACKS_GUILD = "486628710443778071";
/** @deprecated See {@link PROD_KNIGHTHACKS_GUILD}. */
export const DEV_KNIGHTHACKS_GUILD = "1151877367434850364";
/** @deprecated See {@link PROD_KNIGHTHACKS_GUILD}. */
export const KNIGHTHACKS_GUILD = IS_PROD
  ? PROD_KNIGHTHACKS_GUILD
  : DEV_KNIGHTHACKS_GUILD;
