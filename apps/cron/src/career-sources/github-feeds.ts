import { JOB_BOARD } from "@forge/consts";

import type { CareerJobSourceSnapshot, RawCareerJobListing } from "./types";
import { makeSnapshot } from "./mapping";
import { parseMarkdownTables } from "./parsers/html";
import { parsePostedDate, parseRelativePostedDate } from "./posted-date";

export type { CareerJobSourceSnapshot, RawCareerJobListing } from "./types";

type GitHubFeedFormat = "markdown" | "json";

export interface GitHubJobFeed {
  boardKey: string;
  label: string;
  repository: string;
  branch: string;
  path: string;
  track: JOB_BOARD.JobTrack;
  format: GitHubFeedFormat;
}

export const GITHUB_JOB_FEEDS = [
  {
    boardKey: "simplify_internships",
    label: "Simplify internships",
    repository: "SimplifyJobs/Summer2027-Internships",
    branch: "dev",
    path: "README.md",
    track: "internship",
    format: "markdown",
  },
  {
    boardKey: "simplify_new_grad",
    label: "Simplify new grad",
    repository: "SimplifyJobs/New-Grad-Positions",
    branch: "dev",
    path: "README.md",
    track: "new_grad",
    format: "markdown",
  },
  {
    boardKey: "simplify_offseason_internships",
    label: "Simplify off-season internships",
    repository: "SimplifyJobs/Summer2027-Internships",
    branch: "dev",
    path: "README-Off-Season.md",
    track: "internship",
    format: "markdown",
  },
  {
    boardKey: "speedy_internships",
    label: "SpeedyApply internships",
    repository: "speedyapply/2027-SWE-College-Jobs",
    branch: "main",
    path: "README.md",
    track: "internship",
    format: "markdown",
  },
  {
    boardKey: "speedy_new_grad",
    label: "SpeedyApply new grad",
    repository: "speedyapply/2027-SWE-College-Jobs",
    branch: "main",
    path: "NEW_GRAD_USA.md",
    track: "new_grad",
    format: "markdown",
  },
  {
    boardKey: "sndsh_internships",
    label: "Summer 2027 list",
    repository: "sndsh404/summer-2027-internships",
    branch: "main",
    path: "README.md",
    track: "internship",
    format: "markdown",
  },
  {
    boardKey: "intern_engine",
    label: "Internship Engine JSON",
    repository:
      "zshah101/Automated-List-Of-Summer-2027-and-Fall-2026-Tech-Internships",
    branch: "main",
    path: "docs/api/jobs.json",
    track: "internship",
    format: "json",
  },
  {
    boardKey: "intern_engine_readme",
    label: "Internship Engine README",
    repository:
      "zshah101/Automated-List-Of-Summer-2027-and-Fall-2026-Tech-Internships",
    branch: "main",
    path: "README.md",
    track: "internship",
    format: "markdown",
  },
  {
    boardKey: "applyguy_internships",
    label: "ApplyGuy internships",
    repository: "ApplyGuy/2027-Internships",
    branch: "main",
    path: "data/internships.json",
    track: "internship",
    format: "json",
  },
  {
    boardKey: "applyguy_new_grad",
    label: "ApplyGuy new grad",
    repository: "ApplyGuy/2027-New-Grad-Jobs",
    branch: "main",
    path: "data/new-grad-jobs.json",
    track: "new_grad",
    format: "json",
  },
] as const satisfies readonly GitHubJobFeed[];

const FETCH_TIMEOUT_MS = 15_000;

const COLUMN_ALIASES = {
  company: ["company", "company_name", "employer"],
  title: ["role", "title", "position", "job_title"],
  applyUrl: [
    "application",
    "apply",
    "apply_link",
    "apply_url",
    "application_link",
    "application_url",
    "posting",
    "url",
    "link",
  ],
  postedDate: [
    "date_posted",
    "posted_date",
    "posted",
    "date",
    "date_added",
    "added",
  ],
  location: ["location", "locations", "office"],
  externalId: ["id", "job_id", "posting_id", "external_id"],
} as const;

const JSON_FIELD_ALIASES = {
  company: ["company", "company_name", "employer", "organization"],
  title: ["title", "role", "position", "job_title", "name"],
  applyUrl: [
    "apply_url",
    "listing_url",
    "listingUrl",
    "application_url",
    "application_link",
    "job_url",
    "url",
    "link",
  ],
  postedDate: [
    "posted_date",
    "date_posted",
    "posted_at",
    "posted",
    "date",
    "created_at",
  ],
  location: ["location", "locations", "work_location"],
  externalId: ["external_id", "job_id", "posting_id", "id"],
} as const;

export async function fetchAndParseGitHubJobFeed(
  feed: GitHubJobFeed,
  fetcher: typeof fetch = fetch,
): Promise<CareerJobSourceSnapshot> {
  const rawUrl = `https://raw.githubusercontent.com/${feed.repository}/${feed.branch}/${feed.path}`;
  const response = await fetcher(rawUrl, {
    headers: {
      Accept: "text/markdown, application/json;q=0.9, */*;q=0.8",
      "User-Agent":
        "KnightHacksForgeCron/1.0 (+https://github.com/KnightHacks/forge)",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `GitHub feed ${feed.boardKey} returned HTTP ${response.status}.`,
    );
  }

  return parseGitHubSnapshot(feed, await response.text());
}

export function parseGitHubJobFeed(
  feed: GitHubJobFeed,
  payload: string,
  fetchedAt = new Date(),
): RawCareerJobListing[] {
  return parseGitHubSnapshot(feed, payload, fetchedAt).listings;
}

export function parseGitHubSnapshot(
  feed: GitHubJobFeed,
  payload: string,
  fetchedAt = new Date(),
) {
  if (!JOB_BOARD.JOB_TRACKS.includes(feed.track)) {
    throw new Error(`GitHub feed ${feed.boardKey} has an unsupported track.`);
  }

  const sourceUrl = `https://github.com/${feed.repository}/blob/${feed.branch}/${feed.path}`;

  const listings =
    feed.format === "json"
      ? parseJsonFeed(feed, payload, sourceUrl)
      : parseMarkdownFeed(feed, payload, sourceUrl, fetchedAt);
  return makeSnapshot(
    { provider: "github", boardKey: feed.boardKey, label: feed.label },
    listings,
    "full",
    fetchedAt,
  );
}

function parseMarkdownFeed(
  feed: GitHubJobFeed,
  markdown: string,
  sourceUrl: string,
  fetchedAt: Date,
): RawCareerJobListing[] {
  const listings: RawCareerJobListing[] = [];
  let hasSupportedTable = false;
  let skippedClosedRows = 0;
  for (const table of parseMarkdownTables(markdown)) {
    const headers = table.headers.map(normalizeFieldName);
    if (
      findHeader(headers, COLUMN_ALIASES.company) === undefined ||
      findHeader(headers, COLUMN_ALIASES.title) === undefined
    ) {
      continue;
    }
    hasSupportedTable = true;

    let previousCompany = "";
    for (const cells of table.rows) {
      if (cells.length !== headers.length) {
        throw new Error(
          `GitHub feed ${feed.boardKey} contains a malformed table row.`,
        );
      }
      const companyIndex = findHeader(headers, COLUMN_ALIASES.company);
      if (companyIndex === undefined) {
        throw new Error(
          `GitHub feed ${feed.boardKey} is missing a required company column.`,
        );
      }
      const rawCompany = cells[companyIndex] ?? "";
      if (!cleanMarkdownText(rawCompany) || rawCompany.includes("↳")) {
        if (!previousCompany) {
          throw new Error(
            `GitHub feed ${feed.boardKey} has a company continuation without a preceding company.`,
          );
        }
        cells[companyIndex] = previousCompany;
      } else {
        previousCompany = cleanMarkdownText(rawCompany)
          .replace(/[🔥⭐✓🆁]/gu, "")
          .trim();
        cells[companyIndex] = previousCompany;
      }

      const rawFields = Object.fromEntries(
        table.headers.map((header, cellIndex) => [
          header,
          cells[cellIndex] ?? "",
        ]),
      );
      const listing = listingFromMarkdownRow(
        feed,
        headers,
        cells,
        rawFields,
        sourceUrl,
        fetchedAt,
      );
      if (listing) listings.push(listing);
      else skippedClosedRows += 1;
    }
  }

  if (!hasSupportedTable) {
    throw new Error(`GitHub feed ${feed.boardKey} has no supported job table.`);
  }
  if (listings.length === 0 && skippedClosedRows === 0) {
    throw new Error(`GitHub feed ${feed.boardKey} has no ingestible job rows.`);
  }

  return listings;
}

function listingFromMarkdownRow(
  feed: GitHubJobFeed,
  headers: string[],
  cells: string[],
  sourceData: Record<string, unknown>,
  sourceUrl: string,
  fetchedAt: Date,
): RawCareerJobListing | undefined {
  const rawCompany = findCell(headers, cells, COLUMN_ALIASES.company);
  const rawTitle = findCell(headers, cells, COLUMN_ALIASES.title);
  const rawApplyUrl = findCell(headers, cells, COLUMN_ALIASES.applyUrl);
  const rawLocation = findCell(headers, cells, COLUMN_ALIASES.location);
  const locationIndex = headers.findIndex((header) =>
    (COLUMN_ALIASES.location as readonly string[]).includes(header),
  );
  const linksAfterLocation = (
    locationIndex < 0 ? [] : cells.slice(locationIndex + 1)
  )
    .map(linkUrl)
    .filter((url): url is string => Boolean(url));
  const rawExternalId = findCell(headers, cells, COLUMN_ALIASES.externalId);

  const companyLabel = cleanMarkdownText(rawCompany);
  const title = cleanMarkdownText(rawTitle);
  const postedAt =
    COLUMN_ALIASES.postedDate
      .map((field) =>
        parsePostedDate(cleanMarkdownText(findCell(headers, cells, [field]))),
      )
      .find((date) => date !== undefined) ??
    parseRelativePostedDate(
      cleanMarkdownText(findCell(headers, cells, ["age"])),
      fetchedAt,
      "github",
    );
  const applyUrl = safeHttpUrl(
    linkUrl(rawApplyUrl) ??
      linksAfterLocation[0] ??
      linkUrl(rawTitle) ??
      cleanMarkdownText(rawApplyUrl),
  );
  if (!companyLabel) {
    throw new Error(`GitHub feed ${feed.boardKey} row is missing company.`);
  }
  if (!title) {
    throw new Error(`GitHub feed ${feed.boardKey} row is missing title.`);
  }
  // Simplify keeps closed rows in the feed with a lock icon in place of the
  // application link. They are not ingestible listings, so skip them.
  if (!applyUrl && /🔒|🔐/u.test(rawApplyUrl)) return undefined;
  if (!applyUrl) {
    throw new Error(
      `GitHub feed ${feed.boardKey} row is missing an application URL.`,
    );
  }

  return {
    externalId: cleanMarkdownText(rawExternalId) || applyUrl,
    track: feed.track,
    companyLabel,
    title,
    applyUrl,
    sourceUrl,
    ...(postedAt ? { postedAt } : {}),
    locationTexts: rawLocation
      .split(/\r?\n/)
      .map((location) => location.trim())
      .filter(Boolean),
    sourceData,
  };
}

function parseJsonFeed(
  feed: GitHubJobFeed,
  text: string,
  sourceUrl: string,
): RawCareerJobListing[] {
  const payload: unknown = JSON.parse(text);
  const records = findJsonRecords(payload);
  if (records.length === 0) {
    throw new Error(`GitHub feed ${feed.boardKey} has no job records.`);
  }

  return records.map((record) => {
    const companyLabel = firstString(record, JSON_FIELD_ALIASES.company);
    const title = firstString(record, JSON_FIELD_ALIASES.title);
    const applyUrl = safeHttpUrl(
      firstString(record, JSON_FIELD_ALIASES.applyUrl),
    );
    if (!companyLabel) {
      throw new Error(
        `GitHub feed ${feed.boardKey} record is missing company.`,
      );
    }
    if (!title) {
      throw new Error(`GitHub feed ${feed.boardKey} record is missing title.`);
    }
    if (!applyUrl) {
      throw new Error(
        `GitHub feed ${feed.boardKey} record is missing an application URL.`,
      );
    }

    const postedAt = JSON_FIELD_ALIASES.postedDate
      .map((field) => parsePostedDate(record[field]))
      .find((date) => date !== undefined);
    const locationTexts = rawLocationTexts(
      firstValue(record, JSON_FIELD_ALIASES.location),
    );

    return {
      externalId:
        firstString(record, JSON_FIELD_ALIASES.externalId) || applyUrl,
      track: feed.track,
      companyLabel,
      title,
      applyUrl,
      ...(postedAt ? { postedAt } : {}),
      locationTexts,
      sourceUrl,
      sourceData: record,
    };
  });
}

function findJsonRecords(value: unknown): Record<string, unknown>[] {
  const records = findJsonRecordsWithin(value);
  if (records === undefined) {
    throw new Error("GitHub JSON feed contains no supported job records.");
  }
  return records;
}

function findJsonRecordsWithin(
  value: unknown,
): Record<string, unknown>[] | undefined {
  if (Array.isArray(value)) {
    if (!value.every(isRecord)) {
      throw new Error("GitHub JSON feed contains a non-object job record.");
    }
    return value;
  }

  if (!isRecord(value)) return undefined;

  for (const key of ["jobs", "data", "results", "positions", "internships"]) {
    const nested = value[key];
    if (Array.isArray(nested)) return findJsonRecords(nested);
    if (isRecord(nested)) {
      const records = findJsonRecordsWithin(nested);
      if (records !== undefined) return records;
    }
  }

  return undefined;
}

function normalizeFieldName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function findHeader(
  headers: string[],
  aliases: readonly string[],
): number | undefined {
  const index = headers.findIndex((header) => aliases.includes(header));
  return index < 0 ? undefined : index;
}

function findCell(
  headers: string[],
  cells: string[],
  aliases: readonly string[],
): string {
  const index = findHeader(headers, aliases);
  return index === undefined ? "" : (cells[index] ?? "");
}

function cleanMarkdownText(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/[`*_~]/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
}

function linkUrl(value: string): string | undefined {
  const markdownLink = /\[[^\]]*\]\((https?:\/\/[^)\s]+)[^)]*\)/i.exec(value);
  const angleLink = /<(https?:\/\/[^>]+)>/i.exec(value);
  return markdownLink?.[1] ?? angleLink?.[1];
}

function safeHttpUrl(value: string): string | undefined {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function firstValue(
  record: Record<string, unknown>,
  aliases: readonly string[],
): unknown {
  for (const key of aliases) {
    const value = record[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function firstString(
  record: Record<string, unknown>,
  aliases: readonly string[],
): string {
  const value = firstValue(record, aliases);
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
}

function rawLocationTexts(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((location) => {
    if (typeof location === "string" && location.trim())
      return [location.trim()];
    if (isRecord(location)) return [JSON.stringify(location)];
    return [];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
