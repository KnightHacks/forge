import { createHash } from "node:crypto";

import type { CareerRowSkipCounts } from "@forge/validators";
import { logger } from "@forge/utils";

import type {
  CareerJobSourceSnapshot,
  JobSourceAdapter,
  JobSourceHttp,
  RawCareerJobListing,
} from "./types";
import { makeSnapshot, mapJobListing } from "./mapping";
import { firstString, isRecord, parseHtmlLinks } from "./parsers/html";
import {
  parseEnglishPostedDate,
  parsePostedDate,
  parseRelativePostedDate,
  validPostedDate,
} from "./posted-date";

export const DIRECT_ATS_PROVIDERS = [
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "workday",
  "oracle",
  "optiver",
  "bytedance",
  "rippling",
  "amazon",
] as const;

export type DirectAtsProvider = (typeof DIRECT_ATS_PROVIDERS)[number];

export interface DirectAtsBoard {
  provider: DirectAtsProvider;
  token: string;
  companyLabel: string;
  careersUrl: string;
}

export interface DirectAtsSeedRow {
  company: string;
  careersUrl: string;
  tier?: string;
  active?: string | boolean;
}

const SMARTRECRUITERS_DETAIL_BATCH_SIZE = 5;

/**
 * Oracle and Amazon boards list thousands of jobs, so their newest page rarely
 * holds a student role. Search for student roles instead. Matches rank by
 * relevance and include unrelated jobs ("internal"), which ingestion rejects.
 */
interface StudentSearch {
  pageSize: number;
  queries: readonly string[];
  url: (token: string, query: string, limit: number, offset: number) => string;
  /** How many jobs match, when the payload says. */
  total: (payload: unknown) => unknown;
}
const STUDENT_SEARCHES: Partial<Record<DirectAtsProvider, StudentSearch>> = {
  oracle: {
    url(token, query, limit, offset) {
      const { host, site } = JSON.parse(token) as {
        host: string;
        site: string;
      };
      return `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=${encodeURIComponent(site)},${query},limit=${limit},offset=${offset}`;
    },
    total(payload) {
      const items = isRecord(payload) ? payload.items : undefined;
      return Array.isArray(items) && isRecord(items[0])
        ? items[0].TotalJobsCount
        : undefined;
    },
    pageSize: 200,
    queries: [
      "intern",
      "internship",
      "co-op",
      "graduate",
      "entry level",
      "early career",
    ].map((keyword) => `keyword=${encodeURIComponent(keyword)}`),
  },
  amazon: {
    url: (_token, query, limit, offset) =>
      `https://www.amazon.jobs/en/search.json?${query}&offset=${offset}&result_limit=${limit}`,
    total: (payload) => (isRecord(payload) ? payload.hits : undefined),
    pageSize: 100,
    queries: [
      "is_intern%5B%5D=1",
      "base_query=intern",
      "base_query=graduate",
      "base_query=early%20career",
    ].map((query) => `${query}&normalized_country_code%5B%5D=USA&sort=recent`),
  },
};
/** A guard for a vague search on a huge board; later matches are noise. */
const MAX_SEARCH_PAGES = 3;

const CURATED_BOARDS: readonly DirectAtsBoard[] = [
  {
    companyLabel: "Anduril",
    provider: "greenhouse",
    token: "andurilindustries",
    careersUrl: "https://job-boards.greenhouse.io/andurilindustries",
  },
  {
    companyLabel: "Astranis",
    provider: "greenhouse",
    token: "astranis",
    careersUrl: "https://job-boards.greenhouse.io/astranis",
  },
  {
    companyLabel: "Appian",
    provider: "greenhouse",
    token: "appian",
    careersUrl: "https://job-boards.greenhouse.io/appian",
  },
  {
    companyLabel: "Figma",
    provider: "greenhouse",
    token: "figma",
    careersUrl: "https://job-boards.greenhouse.io/figma",
  },
  {
    companyLabel: "Nuro",
    provider: "greenhouse",
    token: "nuro",
    careersUrl: "https://job-boards.greenhouse.io/nuro",
  },
  {
    companyLabel: "Jump Trading",
    provider: "greenhouse",
    token: "jumptrading",
    careersUrl: "https://job-boards.greenhouse.io/jumptrading",
  },
  {
    companyLabel: "IMC Trading",
    provider: "greenhouse",
    token: "imc",
    careersUrl: "https://job-boards.greenhouse.io/imc",
  },
  {
    companyLabel: "Abridge",
    provider: "ashby",
    token: "abridge",
    careersUrl: "https://jobs.ashbyhq.com/abridge",
  },
  {
    companyLabel: "Exa",
    provider: "ashby",
    token: "exa",
    careersUrl: "https://jobs.ashbyhq.com/exa",
  },
  {
    companyLabel: "Neptune.io",
    provider: "ashby",
    token: "neptune",
    careersUrl: "https://jobs.ashbyhq.com/neptune",
  },
  {
    companyLabel: "Creatify AI",
    provider: "ashby",
    token: "creatify",
    careersUrl: "https://jobs.ashbyhq.com/creatify",
  },
  {
    companyLabel: "Optiver",
    provider: "optiver",
    token:
      "https://www.optiver.com/join-us/jobs/?level=internship&numberposts=100",
    careersUrl:
      "https://www.optiver.com/join-us/jobs/?level=internship&numberposts=100",
  },
  {
    companyLabel: "Rippling",
    provider: "rippling",
    token: "rippling",
    careersUrl: "https://www.rippling.com/careers/open-roles",
  },
  {
    companyLabel: "Amazon",
    provider: "amazon",
    token: "amazon",
    careersUrl: "https://www.amazon.jobs/en/",
  },
];

function tierRank(value: string | undefined) {
  const match = /^t?(\d+)$/i.exec(value?.trim() ?? "");
  return match ? Number(match[1]) : 3;
}

function targetFromUrl(
  value: string,
): { provider: DirectAtsProvider; token: string } | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  const first = parts[0];
  if (
    host.endsWith("greenhouse.io") &&
    (host.startsWith("job-boards.") || host.startsWith("boards.")) &&
    first
  ) {
    return { provider: "greenhouse", token: first };
  }
  if (host === "jobs.lever.co" && first)
    return { provider: "lever", token: first };
  if (host === "jobs.ashbyhq.com" && first) {
    try {
      return { provider: "ashby", token: decodeURIComponent(first) };
    } catch {
      return undefined;
    }
  }
  if (host === "jobs.smartrecruiters.com" && first)
    return { provider: "smartrecruiters", token: first };
  if (host.includes("myworkdayjobs.com") && parts.length >= 1) {
    const hasLocale = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0] ?? "");
    const site = parts[hasLocale ? 1 : 0];
    const tenant = host.split(".")[0];
    if (!site || !tenant || (hasLocale && parts.length < 2)) return undefined;
    return {
      provider: "workday",
      token: JSON.stringify({ host, tenant, site }),
    };
  }
  if (host.endsWith("oraclecloud.com") && parts.includes("sites")) {
    const index = parts.indexOf("sites");
    const site = parts[index + 1];
    if (site)
      return { provider: "oracle", token: JSON.stringify({ host, site }) };
  }
  return undefined;
}

function active(value: DirectAtsSeedRow["active"]) {
  if (typeof value === "boolean") return value;
  return !["0", "false", "no", "off"].includes(
    (value ?? "true").trim().toLowerCase(),
  );
}

/** Derive supported ATS boards from the reviewed company seed plus curated records. */
export function buildDirectAtsBoards(
  seedRows: readonly DirectAtsSeedRow[],
): DirectAtsBoard[] {
  const selected = new Map<
    string,
    { board: DirectAtsBoard; tier: number; companySort: string }
  >();
  for (const row of seedRows) {
    if (!active(row.active) || !row.company.trim()) continue;
    const target = targetFromUrl(row.careersUrl.trim());
    if (!target) continue;
    const key = `${target.provider}:${target.token.toLocaleLowerCase("en-US")}`;
    const candidate = {
      board: {
        ...target,
        // The watchlist marks priority employers with an emoji in the name.
        companyLabel: row.company
          .replace(/\p{Emoji_Presentation}\uFE0F?/gu, "")
          .trim(),
        careersUrl: row.careersUrl.trim(),
      },
      tier: tierRank(row.tier),
      companySort: row.company.trim().toLocaleLowerCase("en-US"),
    };
    const existing = selected.get(key);
    if (
      !existing ||
      candidate.tier < existing.tier ||
      (candidate.tier === existing.tier &&
        candidate.companySort < existing.companySort)
    ) {
      selected.set(key, candidate);
    }
  }
  for (const board of CURATED_BOARDS) {
    const key = `${board.provider}:${board.token.toLocaleLowerCase("en-US")}`;
    if (!selected.has(key)) {
      selected.set(key, {
        board,
        tier: 1,
        companySort: board.companyLabel.toLocaleLowerCase("en-US"),
      });
    }
  }
  return [...selected.values()]
    .map(({ board }) => board)
    .sort((left, right) => sourceId(left).localeCompare(sourceId(right)));
}

export function sourceId(board: DirectAtsBoard) {
  const digest = createHash("sha256")
    .update(`${board.provider}:${board.token.toLocaleLowerCase("en-US")}`)
    .digest("hex")
    .slice(0, 16);
  return `direct-${board.provider}-${digest}`;
}

/**
 * A searched board has its own key, so its wider first import is silent. The
 * key it had when Cron read only the newest page is retired in `registry.ts`.
 */
function boardKey(board: DirectAtsBoard) {
  return STUDENT_SEARCHES[board.provider]
    ? `student-search:${board.token}`
    : board.token;
}

/** Keys from before student searches, for the retirement list. */
export function unsearchedBoardSources(boards: readonly DirectAtsBoard[]) {
  return boards
    .filter((board) => STUDENT_SEARCHES[board.provider])
    .map((board) => ({
      provider: board.provider,
      boardKey: board.token,
      label: `${board.companyLabel} careers`,
      replacedBy: boardKey(board),
    }));
}

function requestUrl(board: DirectAtsBoard) {
  const token = encodeURIComponent(board.token);
  switch (board.provider) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`;
    case "lever":
      return `https://api.lever.co/v0/postings/${token}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${token}`;
    case "smartrecruiters":
      return `https://api.smartrecruiters.com/v1/companies/${token}/postings?limit=100&offset=0`;
    case "workday": {
      const data = JSON.parse(board.token) as {
        host: string;
        tenant: string;
        site: string;
      };
      return `https://${data.host}/wday/cxs/${data.tenant}/${data.site}/jobs`;
    }
    case "oracle":
    case "amazon":
      throw new Error(`${board.provider} uses its student searches.`);
    case "optiver":
      return board.token;
    case "bytedance":
      return "https://jobs.bytedance.com/api/v1/public/supplier/search/job/posts";
    case "rippling":
      return "https://api.rippling.com/platform/api/ats/v1/board/rippling/jobs";
  }
}

function rowsForProvider(
  payload: unknown,
  provider: DirectAtsProvider,
): unknown[] {
  if (provider === "lever") {
    if (!Array.isArray(payload))
      throw new Error("Lever payload must be an array.");
    return payload;
  }
  if (provider === "rippling") {
    if (!Array.isArray(payload)) {
      throw new Error("Rippling payload must be an array.");
    }
    return payload;
  }
  if (provider === "optiver") throw new Error("Optiver uses its HTML parser.");
  if (!isRecord(payload))
    throw new Error(`${provider} payload must be an object.`);
  let rows: unknown;
  switch (provider) {
    case "greenhouse":
    case "ashby":
      rows = payload.jobs;
      break;
    case "smartrecruiters":
      rows = payload.content;
      break;
    case "workday":
      rows = payload.jobPostings;
      break;
    case "oracle": {
      const items = payload.items;
      rows =
        Array.isArray(items) && isRecord(items[0])
          ? items[0].requisitionList
          : undefined;
      break;
    }
    case "bytedance":
      rows = isRecord(payload.data) ? payload.data.job_post_list : undefined;
      break;
    case "amazon":
      rows = payload.jobs;
      break;
  }
  if (!Array.isArray(rows)) {
    throw new Error(`${provider} payload has no supported job list.`);
  }
  return rows;
}

/** Amazon sends each place as a JSON string with a readable name inside. */
function amazonLocations(item: Record<string, unknown>) {
  const places = Array.isArray(item.locations) ? item.locations : [];
  const names = places.flatMap((place) => {
    if (typeof place !== "string") return [];
    try {
      const parsed: unknown = JSON.parse(place);
      const name = isRecord(parsed)
        ? firstString(parsed, ["normalizedLocation", "location"])
        : "";
      return name ? [name] : [];
    } catch {
      return [];
    }
  });
  if (names.length > 0) return [...new Set(names)];
  const name = firstString(item, ["normalized_location", "location"]);
  return name ? [name] : [];
}

function normalizeAtsItem(
  item: Record<string, unknown>,
  board: DirectAtsBoard,
  fetchedAt: Date,
  postedDateOverride?: Date,
): RawCareerJobListing | undefined {
  const location =
    item.location ??
    item.city_info ??
    item.locations ??
    item.PrimaryLocation ??
    item.locationsText ??
    item.locationText ??
    (isRecord(item.categories)
      ? (item.categories.allLocations ?? item.categories.location)
      : undefined) ??
    item.workLocation;
  let applicationUrl = firstString(item, [
    "absolute_url",
    "hostedUrl",
    "jobUrl",
    "applyUrl",
    "jobAdUrl",
    "postingUrl",
    "url",
    "externalUrl",
  ]);
  if (board.provider === "bytedance") {
    const id = firstString(item, ["id"]);
    if (id)
      applicationUrl = `https://joinbytedance.com/search/${encodeURIComponent(id)}`;
  } else if (board.provider === "amazon") {
    const path = firstString(item, ["job_path", "path"]);
    if (path) applicationUrl = new URL(path, "https://www.amazon.jobs").href;
  } else if (board.provider === "workday") {
    const path = firstString(item, ["externalPath"]);
    if (path) {
      const { host, site } = JSON.parse(board.token) as {
        host: string;
        site: string;
      };
      const pathWithLeadingSlash = path.startsWith("/") ? path : `/${path}`;
      const sitePrefix = `/${site}`;
      const publicPath =
        pathWithLeadingSlash === sitePrefix ||
        pathWithLeadingSlash.startsWith(`${sitePrefix}/`)
          ? pathWithLeadingSlash
          : `${sitePrefix}${pathWithLeadingSlash}`;
      applicationUrl = new URL(publicPath, `https://${host}`).href;
    }
  } else if (board.provider === "oracle") {
    const link = firstString(item, ["ExternalUrl", "externalUrl"]);
    const { host, site } = JSON.parse(board.token) as {
      host: string;
      site: string;
    };
    const id = firstString(item, [
      "Id",
      "id",
      "RequisitionId",
      "requisitionId",
    ]);
    if (link) applicationUrl = new URL(link, board.careersUrl).href;
    else if (id) {
      applicationUrl =
        `https://${host}/hcmUI/CandidateExperience/en/sites/` +
        `${encodeURIComponent(site)}/job/${encodeURIComponent(id)}`;
    }
  }
  let postedAt = postedDateOverride;
  switch (board.provider) {
    case "greenhouse":
      postedAt = parsePostedDate(item.first_published);
      break;
    case "ashby":
      postedAt = parsePostedDate(item.publishedAt);
      break;
    case "lever":
      if (
        typeof item.createdAt === "number" &&
        Number.isSafeInteger(item.createdAt)
      )
        postedAt = validPostedDate(new Date(item.createdAt));
      break;
    case "oracle":
      postedAt = parsePostedDate(item.PostedDate);
      break;
    case "smartrecruiters":
      postedAt ??= parsePostedDate(item.releasedDate);
      break;
    case "workday":
      postedAt = parseRelativePostedDate(item.postedOn, fetchedAt, "workday");
      break;
    case "amazon":
      postedAt = parseEnglishPostedDate(item.posted_date);
      break;
  }
  const rawRecord = {
    ...item,
    ...(postedAt ? { postedAt } : {}),
    companyLabel: board.companyLabel,
    title: firstString(item, ["title", "Title", "text", "name"]),
    applyUrl: applicationUrl,
    location,
    ...(board.provider === "amazon"
      ? { locationTexts: amazonLocations(item) }
      : {}),
    ...(board.provider === "ashby"
      ? {
          locationTexts: [
            location,
            ...(Array.isArray(item.secondaryLocations)
              ? item.secondaryLocations
                  .filter(isRecord)
                  .map((secondaryLocation) => secondaryLocation.location)
              : []),
          ].filter((value) => value !== undefined && value !== null),
        }
      : {}),
    externalId: firstString(item, [
      "id",
      "uuid",
      "jobId",
      "objectID",
      "externalId",
      "ExternalJobId",
      "requisitionId",
    ]),
    description: firstString(item, [
      "content",
      "descriptionPlain",
      "description",
      "jobAd",
      "ShortDescriptionStr",
    ]),
  };
  const listing = mapJobListing(rawRecord, {
    companyLabel: board.companyLabel,
    sourceUrl: board.careersUrl,
  });
  if (!listing) return undefined;
  return { ...listing, sourceData: item };
}

/** Every distinct row the board's student searches return. */
async function searchedRows(
  board: DirectAtsBoard,
  { pageSize, queries, total, url }: StudentSearch,
  http: JobSourceHttp,
): Promise<unknown[]> {
  const rows = new Map<string, unknown>();
  for (const query of queries) {
    for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
      const payload = await http.getJson(
        url(board.token, query, pageSize, page * pageSize),
        { headers: { Accept: "application/json" } },
      );
      const found = rowsForProvider(payload, board.provider);
      for (const row of found) {
        const id = isRecord(row) ? firstString(row, ["Id", "id"]) : "";
        rows.set(id || JSON.stringify(row), row);
      }
      // Oracle drops repeats after cutting a page, so a short page isn't
      // always the last one. Trust the count when there is one.
      const matches = total(payload);
      const last =
        typeof matches === "number"
          ? (page + 1) * pageSize >= matches
          : found.length < pageSize;
      if (last) break;
    }
  }
  return [...rows.values()];
}

async function smartRecruitersListings(
  rows: Record<string, unknown>[],
  board: DirectAtsBoard,
  http: JobSourceHttp,
  fetchedAt: Date,
  skippedRows: CareerRowSkipCounts,
): Promise<RawCareerJobListing[]> {
  const listings: RawCareerJobListing[] = [];
  for (
    let offset = 0;
    offset < rows.length;
    offset += SMARTRECRUITERS_DETAIL_BATCH_SIZE
  ) {
    const batch = rows.slice(
      offset,
      offset + SMARTRECRUITERS_DETAIL_BATCH_SIZE,
    );
    const resolvedRows = await Promise.allSettled(
      batch.map(async (row) => {
        if (
          firstString(row, ["applyUrl", "postingUrl", "url", "externalUrl"])
        ) {
          return row;
        }
        const ref = firstString(row, ["ref"]);
        if (!ref) return row;
        const details: unknown = await http.getJson(ref, {
          headers: { Accept: "application/json" },
        });
        if (!isRecord(details)) {
          throw new Error("SmartRecruiters posting details must be an object.");
        }
        return { ...row, ...details };
      }),
    );

    for (const [index, result] of resolvedRows.entries()) {
      // Keep a single failed posting detail request from discarding valid rows
      // returned by the board. The batch size bounds concurrent requests.
      if (result.status === "rejected") {
        skippedRows.detail_failed = (skippedRows.detail_failed ?? 0) + 1;
        const row = batch[index];
        if (!row) continue;
        const postingRef = firstString(row, ["ref", "id", "uuid"]);
        const reason =
          result.reason instanceof Error
            ? `${result.reason.name}: ${result.reason.message}`
            : String(result.reason);
        logger.warn(
          `SmartRecruiters detail request failed for ${board.companyLabel} (${postingRef || "unknown posting"}): ${reason}`,
        );
        continue;
      }
      const listing = normalizeAtsItem(
        result.value,
        board,
        fetchedAt,
        parsePostedDate(result.value.releasedDate) ??
          parsePostedDate(batch[index]?.releasedDate),
      );
      if (!listing) {
        skippedRows.invalid_listing = (skippedRows.invalid_listing ?? 0) + 1;
        continue;
      }
      listings.push(listing);
    }
  }
  return listings;
}

function parseOptiver(
  html: string,
  board: DirectAtsBoard,
  skippedRows: CareerRowSkipCounts,
) {
  const unique = new Map<string, RawCareerJobListing>();
  for (const link of parseHtmlLinks(html)) {
    if (!link.href.includes("/join-us/jobs/")) continue;
    const parsed = URL.parse(link.href, board.careersUrl);
    if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
      skippedRows.invalid_listing = (skippedRows.invalid_listing ?? 0) + 1;
      continue;
    }
    const url = parsed.href;
    const path = parsed.pathname.replace(/\/+$/, "");
    if (!path.startsWith("/join-us/jobs/") && path !== "/join-us/jobs")
      continue;
    if (path === "/join-us/jobs") continue;
    const title = link.text.replace(/\s+/g, " ").trim();
    if (unique.has(url)) continue;
    const location = link.paragraphs[0] ?? "";
    const listing = mapJobListing(
      {
        id: url,
        companyLabel: board.companyLabel,
        title,
        applyUrl: url,
        location,
        cardText: link.context,
      },
      { companyLabel: board.companyLabel, sourceUrl: board.careersUrl },
    );
    if (listing) unique.set(url, listing);
    else skippedRows.invalid_listing = (skippedRows.invalid_listing ?? 0) + 1;
  }
  if (unique.size === 0)
    throw new Error(
      `Optiver page contains no supported job links: ${JSON.stringify(skippedRows)}.`,
    );
  return [...unique.values()];
}

export function createDirectAtsSource(board: DirectAtsBoard): JobSourceAdapter {
  const source = {
    provider: board.provider,
    boardKey: boardKey(board),
    label: `${board.companyLabel} careers`,
  };
  const studentSearch = STUDENT_SEARCHES[board.provider];
  return {
    id: sourceId(board),
    source,
    async fetch(http: JobSourceHttp): Promise<CareerJobSourceSnapshot> {
      let entries: unknown[];
      const skippedRows: CareerRowSkipCounts = {};
      if (board.provider === "optiver") {
        const html = await http.getText(requestUrl(board));
        const fetchedAt = new Date();
        return makeSnapshot(
          source,
          parseOptiver(html, board, skippedRows),
          "rolling",
          fetchedAt,
          skippedRows,
        );
      }
      if (board.provider === "workday") {
        const payload = await http.postJson(requestUrl(board), {
          appliedFacets: {},
          limit: 20,
          offset: 0,
          searchText: "",
        });
        entries = rowsForProvider(payload, board.provider);
      } else if (board.provider === "bytedance") {
        const payload = await http.postJson(requestUrl(board), {
          limit: 20,
          offset: 0,
          job_category_id_list: [],
        });
        entries = rowsForProvider(payload, board.provider);
      } else if (studentSearch) {
        entries = await searchedRows(board, studentSearch, http);
      } else {
        const payload = await http.getJson(requestUrl(board), {
          headers: { Accept: "application/json" },
        });
        entries = rowsForProvider(payload, board.provider);
      }
      const fetchedAt = new Date();
      let rows = entries.filter((entry): entry is Record<string, unknown> => {
        if (isRecord(entry)) return true;
        skippedRows.non_object = (skippedRows.non_object ?? 0) + 1;
        return false;
      });
      if (board.provider === "rippling") {
        const grouped = new Map<string, Record<string, unknown>>();
        for (const row of rows) {
          if (!normalizeAtsItem(row, board, fetchedAt)) {
            skippedRows.invalid_listing =
              (skippedRows.invalid_listing ?? 0) + 1;
            continue;
          }
          const id = firstString(row, ["uuid", "id", "objectID"]);
          const key = id || JSON.stringify(row);
          const existing = grouped.get(key);
          const location = row.workLocation ?? row.location;
          if (!existing) {
            grouped.set(key, { ...row, locations: location ? [location] : [] });
          } else if (location) {
            const locations: unknown[] = Array.isArray(existing.locations)
              ? existing.locations
              : [];
            if (
              !locations.some(
                (candidate) =>
                  JSON.stringify(candidate) === JSON.stringify(location),
              )
            ) {
              existing.locations = [...locations, location];
            }
          }
        }
        rows = [...grouped.values()];
      }
      const listings =
        board.provider === "smartrecruiters"
          ? await smartRecruitersListings(
              rows,
              board,
              http,
              fetchedAt,
              skippedRows,
            )
          : rows.flatMap((row) => {
              const listing = normalizeAtsItem(row, board, fetchedAt);
              if (!listing) {
                skippedRows.invalid_listing =
                  (skippedRows.invalid_listing ?? 0) + 1;
                return [];
              }
              return listing;
            });
      if (entries.length > 0 && listings.length === 0) {
        throw new Error(
          `${board.provider} returned no usable postings: ${JSON.stringify(skippedRows)}.`,
        );
      }
      const inventory = ["greenhouse", "lever", "ashby"].includes(
        board.provider,
      )
        ? "full"
        : "rolling";
      return makeSnapshot(source, listings, inventory, fetchedAt, skippedRows);
    },
  };
}

export function createDirectAtsSources(
  seedRows: readonly DirectAtsSeedRow[] = [],
) {
  return buildDirectAtsBoards(seedRows).map(createDirectAtsSource);
}
