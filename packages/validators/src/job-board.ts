import { z } from "zod";

import { JOB_BOARD } from "@forge/consts";

import { normalizeCompanyName, usCityKeySchema } from "./career";

export const jobTrackSchema = z.enum(JOB_BOARD.JOB_TRACKS);
export const jobCategorySchema = z.enum(JOB_BOARD.JOB_CATEGORIES);
export const applicationStageSchema = z.enum(JOB_BOARD.APPLICATION_STAGES);
export const applicationVisibilitySchema = z.enum(
  JOB_BOARD.APPLICATION_VISIBILITIES,
);

const ROUND_STAGES: readonly JOB_BOARD.ApplicationStage[] =
  JOB_BOARD.APPLICATION_ROUND_STAGES;

/** Whether a numbered interview round can be recorded for this stage. */
export function stageAllowsRound(stage: JOB_BOARD.ApplicationStage) {
  return ROUND_STAGES.includes(stage);
}

/**
 * Grouping key for a company label, shared by jobs and custom alert targets.
 * A custom company name becomes a key, so both share one length limit.
 */
export const companyKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(JOB_BOARD.MAX_ALERT_CUSTOM_VALUE_LENGTH)
  .refine(
    (value) => value === normalizeCompanyName(value),
    "Use a normalized company key.",
  );

const customValueSchema = z
  .string()
  .trim()
  .max(
    JOB_BOARD.MAX_ALERT_CUSTOM_VALUE_LENGTH,
    `Use ${JOB_BOARD.MAX_ALERT_CUSTOM_VALUE_LENGTH} characters or fewer.`,
  )
  .refine(
    (text) => normalizeCompanyName(text).length > 0,
    "Include a letter from A to Z or a number.",
  )
  .refine(
    (text) =>
      normalizeCompanyName(text).length <=
      JOB_BOARD.MAX_ALERT_CUSTOM_VALUE_LENGTH,
    "Use a shorter alert target.",
  );

/**
 * A company chosen from search, or a custom name entered through Other. Uses
 * the same `{ kind: "option" | "other" }` shape as the forms platform.
 */
export const companyTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("option"), value: companyKeySchema }).strict(),
  z
    .object({
      kind: z.literal("other"),
      text: customValueSchema.refine(
        (text) => normalizeCompanyName(text).length >= 2,
        "Enter a company name.",
      ),
    })
    .strict(),
]);

/** A U.S. city chosen from search, U.S. remote, or a custom value from Other. */
export const locationTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("option"), value: usCityKeySchema }).strict(),
  z
    .object({
      kind: z.literal("remote_us" satisfies JOB_BOARD.JobLocationKind),
    })
    .strict(),
  z
    .object({
      kind: z.literal("other"),
      text: customValueSchema.refine(
        (text) => text.length >= 2,
        "Enter a location.",
      ),
    })
    .strict(),
]);

const pageSchema = z.coerce.number().int().min(1).default(1);
const limitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(JOB_BOARD.JOB_SEARCH_MAX_LIMIT)
  .default(JOB_BOARD.JOB_SEARCH_DEFAULT_LIMIT);

/** Treats a cleared search param (`?company=`) the same as a missing one. */
function searchParam<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    schema,
  );
}

// PostgreSQL text cannot contain a null byte, including one decoded from %00.
const searchTextSchema = z
  .string()
  .trim()
  .max(JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH)
  .refine((value) => !value.includes("\0"), "Invalid search text.");

/**
 * Explore filters. Blade keeps these in the URL, so every field accepts the
 * string form a search param arrives in. Unknown params are dropped instead of
 * rejected, because the URL can carry params this schema doesn't own.
 */
export const jobSearchInputSchema = z.object({
  category: searchParam(jobCategorySchema.optional()),
  cityKey: searchParam(usCityKeySchema.optional()),
  /** One key, or several from a repeated `company` param. Matches any of them. */
  company: searchParam(
    z.preprocess(
      (value) => (typeof value === "string" ? [value] : value),
      z
        .array(companyKeySchema)
        .max(JOB_BOARD.JOB_SEARCH_MAX_COMPANIES)
        .optional(),
    ),
  ),
  includeInactive: searchParam(z.stringbool().or(z.boolean()).default(false)),
  limit: searchParam(limitSchema),
  page: searchParam(pageSchema),
  postedWithin: searchParam(z.enum(JOB_BOARD.JOB_POSTED_WITHIN).optional()),
  query: searchParam(searchTextSchema.optional()),
  remoteUs: searchParam(z.stringbool().or(z.boolean()).default(false)),
  sort: searchParam(z.enum(JOB_BOARD.JOB_SORTS).default("newest")),
  state: searchParam(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use a two-letter state code.")
      .optional(),
  ),
  track: searchParam(jobTrackSchema.optional()),
});

/** Explore Companies filters, kept in the URL like the job filters. */
export const companyListInputSchema = z.object({
  limit: searchParam(limitSchema.default(JOB_BOARD.COMPANY_LIST_PAGE_SIZE)),
  page: searchParam(pageSchema),
  query: searchParam(searchTextSchema.optional()),
  sort: searchParam(z.enum(JOB_BOARD.COMPANY_SORTS).default("name")),
});

export const jobCompanySearchInputSchema = z
  .object({
    /** How many companies to skip. */
    cursor: z.number().int().min(0).default(0),
    /** tRPC adds this to every infinite query. */
    direction: z.literal("forward").optional(),
    query: searchTextSchema.default(""),
  })
  .strict();

export const jobIdInputSchema = z.object({ jobId: z.string().uuid() }).strict();

export const companyViewInputSchema = z
  .object({ company: companyKeySchema, track: jobTrackSchema.optional() })
  .strict();

const applicationRoundSchema = z
  .number()
  .int()
  .min(1)
  .max(JOB_BOARD.MAX_APPLICATION_ROUND);

const applicationNotesSchema = z
  .string()
  .max(
    JOB_BOARD.MAX_APPLICATION_NOTES_LENGTH,
    `Notes must be ${JOB_BOARD.MAX_APPLICATION_NOTES_LENGTH} characters or fewer.`,
  )
  .transform((value) => (value.trim().length > 0 ? value : null));

const applicationInterviewLabelSchema = z
  .string()
  .trim()
  .max(
    JOB_BOARD.MAX_APPLICATION_INTERVIEW_LABEL_LENGTH,
    `Use ${JOB_BOARD.MAX_APPLICATION_INTERVIEW_LABEL_LENGTH} characters or fewer.`,
  )
  .transform((value) => (value.length > 0 ? value : null));

/**
 * When the stage change actually happened, for progress logged after the fact.
 * Omit it to use the time of saving.
 */
const applicationOccurredAtSchema = z.coerce
  .date()
  .refine(
    (value) => value.getTime() <= Date.now(),
    "Use a date that is not in the future.",
  );

const INTERVIEW_ONLY_FIELDS = [
  ["round", "Rounds apply only while interviewing."],
  ["interviewLabel", "Interview labels apply only while interviewing."],
] as const;

/** Rejects a round or interview label on a stage that is known not to allow one. */
function checkInterviewOnlyFields(
  input: {
    interviewLabel?: string | null;
    round?: number | null;
    stage?: JOB_BOARD.ApplicationStage;
  },
  context: z.RefinementCtx,
) {
  if (input.stage === undefined || stageAllowsRound(input.stage)) return;
  for (const [field, message] of INTERVIEW_ONLY_FIELDS) {
    if (input[field] != null) {
      context.addIssue({ code: "custom", message, path: [field] });
    }
  }
}

export const applicationSaveInputSchema = z
  .object({
    interviewLabel: applicationInterviewLabelSchema.nullable().optional(),
    jobId: z.string().uuid(),
    occurredAt: applicationOccurredAtSchema.optional(),
    privateNotes: applicationNotesSchema.nullable().optional(),
    round: applicationRoundSchema.nullable().optional(),
    stage: applicationStageSchema.default("saved"),
    visibility: applicationVisibilitySchema.default(
      JOB_BOARD.DEFAULT_APPLICATION_VISIBILITY,
    ),
  })
  .strict()
  .superRefine(checkInterviewOnlyFields)
  .transform((input) => ({
    ...input,
    interviewLabel: input.interviewLabel ?? null,
    privateNotes: input.privateNotes ?? null,
    round: input.round ?? null,
  }));

/**
 * Partial update. When `stage` is omitted the API checks `round` and
 * `interviewLabel` against the stored stage, so this schema can only reject
 * combinations it can see.
 */
export const applicationUpdateInputSchema = z
  .object({
    applicationId: z.string().uuid(),
    interviewLabel: applicationInterviewLabelSchema.nullable().optional(),
    occurredAt: applicationOccurredAtSchema.optional(),
    privateNotes: applicationNotesSchema.nullable().optional(),
    round: applicationRoundSchema.nullable().optional(),
    stage: applicationStageSchema.optional(),
    visibility: applicationVisibilitySchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    const changesSomething =
      input.interviewLabel !== undefined ||
      input.privateNotes !== undefined ||
      input.round !== undefined ||
      input.stage !== undefined ||
      input.visibility !== undefined;
    if (!changesSomething) {
      context.addIssue({
        code: "custom",
        message: "Change at least one field.",
        path: [],
      });
    }
    checkInterviewOnlyFields(input, context);
  });

export const applicationIdInputSchema = z
  .object({ applicationId: z.string().uuid() })
  .strict();

export const peopleInProcessInputSchema = z
  .object({
    company: companyKeySchema.optional(),
    companyQuery: searchTextSchema.optional(),
    limit: limitSchema,
    page: pageSchema,
    role: searchTextSchema
      .transform((value) => (value.length > 0 ? value : undefined))
      .optional(),
    stage: applicationStageSchema.optional(),
    track: jobTrackSchema.optional(),
  })
  .strict();

// Keyed by ALERT_TARGET_KINDS so renaming or adding a kind in consts fails
// typecheck here instead of drifting from the database enum.
const ALERT_TARGET_SCHEMAS = {
  company: companyTargetSchema,
  location: locationTargetSchema,
} satisfies Record<JOB_BOARD.AlertTargetKind, z.ZodType>;

function alertPreferenceOption<K extends JOB_BOARD.AlertTargetKind>(kind: K) {
  return z
    .object({
      kind: z.literal(kind),
      target: ALERT_TARGET_SCHEMAS[kind],
      track: jobTrackSchema,
    })
    .strict();
}

const alertPreferenceFields = z.discriminatedUnion("kind", [
  alertPreferenceOption("company"),
  alertPreferenceOption("location"),
]);

export const alertPreferenceCreateInputSchema = alertPreferenceFields;

export const alertPreferenceUpdateInputSchema = z
  .object({
    preference: alertPreferenceFields,
    preferenceId: z.string().uuid(),
  })
  .strict();

export const alertPreferenceIdInputSchema = z
  .object({ preferenceId: z.string().uuid() })
  .strict();

export const digestOptInInputSchema = z
  .object({ enabled: z.boolean(), track: jobTrackSchema })
  .strict();

export type CompanyTarget = z.infer<typeof companyTargetSchema>;
export type LocationTarget = z.infer<typeof locationTargetSchema>;
export type JobSearchInput = z.infer<typeof jobSearchInputSchema>;
export type CompanyListInput = z.infer<typeof companyListInputSchema>;
export type ApplicationSaveInput = z.infer<typeof applicationSaveInputSchema>;
export type ApplicationUpdateInput = z.infer<
  typeof applicationUpdateInputSchema
>;
export type PeopleInProcessInput = z.infer<typeof peopleInProcessInputSchema>;
export type AlertPreferenceInput = z.infer<
  typeof alertPreferenceCreateInputSchema
>;
export type DigestOptInInput = z.infer<typeof digestOptInInputSchema>;

// PostgreSQL text and jsonb can't store NUL, and a lone UTF-16 surrogate (an
// emoji cut in half) is stored as U+FFFD, so the stored text no longer equals
// the listing's. A listing carrying either is rejected on its own instead of
// failing the database write, or a later identity check, for the board.
const STORABLE_MESSAGE =
  "Text can't contain NUL or unpaired surrogate characters.";
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const storable = (value: string) =>
  !value.includes("\0") && !LONE_SURROGATE.test(value);
const text = () => z.string().refine(storable, STORABLE_MESSAGE);
const nonBlankText = (max: number) => text().trim().min(1).max(max);
// A JS Date can be far outside what timestamptz stores, and a misparsed feed
// date (wrong unit or century) would fail the insert for the whole board.
const feedDate = () =>
  z.date().min(new Date("2000-01-01Z")).max(new Date("2100-01-01Z"));

/**
 * Whether a value can be stored as jsonb: JSON-serializable, and no key or
 * string holds NUL or a lone surrogate (jsonb rejects both). Each string is
 * checked as JSON.stringify visits it, so escaped text such as the six
 * characters `\u0000` is still allowed.
 */
function isStorableJson(value: unknown) {
  let ok = true;
  try {
    JSON.stringify(value, (key, item: unknown) => {
      if (!storable(key) || (typeof item === "string" && !storable(item))) {
        ok = false;
      }
      return item;
    });
  } catch {
    return false;
  }
  return ok;
}

/**
 * One parsed listing as a cron source adapter hands it to ingestion. `track` is
 * set only when the source itself is scoped to one track (e.g. a GitHub
 * internship list); otherwise the API classifies it from the title.
 */
export const careerJobListingSchema = z
  .object({
    externalId: nonBlankText(2_048),
    track: jobTrackSchema.optional(),
    companyLabel: nonBlankText(200),
    title: nonBlankText(500),
    applyUrl: z.url({ protocol: /^https?$/ }).max(4_096),
    postedAt: feedDate().optional(),
    // Truncated, not rejected: long HTML job bodies are common on ATS boards.
    description: text()
      .transform((value) => {
        const cut = value.slice(0, 20_000);
        // The cut can split a surrogate pair; drop the orphaned high half.
        return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
      })
      .optional(),
    compensation: text().trim().max(200).optional(),
    locationTexts: z.array(nonBlankText(500)).max(100),
    // Stored as given (unlike applyUrl, which is re-encoded), so check it here.
    sourceUrl: z
      .url({ protocol: /^https?$/ })
      .max(4_096)
      .refine(storable, STORABLE_MESSAGE),
    sourceData: z
      .record(z.string(), z.unknown())
      .refine(isStorableJson, "Source data must be storable JSON."),
  })
  .strict();

const lossyRowSkipReasons = [
  "malformed_width",
  "missing_company_context",
  "invalid_listing",
  "non_object",
  "detail_failed",
  "page_failed",
] as const;

const careerRowSkipReasonSchema = z.enum([
  ...lossyRowSkipReasons,
  "editorial_note",
  "closed",
]);

export type CareerRowSkipCounts = z.infer<typeof careerRowSkipCountsSchema>;
const careerRowSkipCountsSchema = z.partialRecord(
  careerRowSkipReasonSchema,
  z.number().int().positive(),
);

export function hasLossyCareerRowSkips(counts?: CareerRowSkipCounts): boolean {
  return lossyRowSkipReasons.some((reason) => Boolean(counts?.[reason]));
}

/** A complete response is usable. Lossy skips make it unsafe to infer absence. */
export const careerJobSourceSnapshotSchema = z
  .object({
    source: z
      .object({
        provider: z
          .string()
          .max(64)
          .regex(/^[a-z][a-z0-9_]*$/),
        boardKey: nonBlankText(2_048),
        label: nonBlankText(200),
      })
      .strict(),
    fetchedAt: feedDate(),
    complete: z.boolean(),
    inventory: z.enum(JOB_BOARD.JOB_SOURCE_INVENTORIES),
    listings: z.array(careerJobListingSchema),
    skippedRows: careerRowSkipCountsSchema.optional(),
  })
  .strict();

export type CareerJobListing = z.infer<typeof careerJobListingSchema>;
export type CareerJobSourceSnapshot = z.infer<
  typeof careerJobSourceSnapshotSchema
>;
