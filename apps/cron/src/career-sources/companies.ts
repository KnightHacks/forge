import type {
  CareerJobSourceSnapshot,
  JobSourceAdapter,
  JobSourceHttp,
  RawCareerJobListing,
} from "./types";
import { locationTexts, makeSnapshot, mapJobListing } from "./mapping";
import { firstString, isRecord } from "./parsers/html";

const IBM_URL = "https://www-api.ibm.com/search/api/v2";
const MICROSOFT_URL = "https://apply.careers.microsoft.com/api/pcsx/search";
const NVIDIA_URL = "https://jobs.nvidia.com/api/pcsx/search";
const MAX_RESULTS = 200;

function requiredList(
  value: unknown,
  message: string,
): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) throw new Error(message);
  return value;
}

function companyListing(
  raw: Record<string, unknown>,
  companyLabel: string,
  sourceUrl: string,
): RawCareerJobListing | undefined {
  const rawUrl = firstString(raw, ["applyUrl", "positionUrl", "url", "jobUrl"]);
  let applyUrl = rawUrl;
  if (rawUrl) {
    try {
      applyUrl = new URL(rawUrl, sourceUrl).href;
    } catch {
      // mapJobListing rejects malformed URLs below.
    }
  }
  const record = {
    ...raw,
    ...(raw.postedTs === undefined
      ? {}
      : { postedTs: timestampMilliseconds(raw.postedTs) }),
    companyLabel,
    title: firstString(raw, ["title", "name", "jobTitle"]),
    applyUrl,
    locations: raw.locations ?? raw.location ?? raw.field_keyword_05,
  };
  const listing = mapJobListing(record, { companyLabel, sourceUrl });
  return listing
    ? { ...listing, sourceData: raw, locationTexts: locationTexts(record) }
    : undefined;
}

function timestampMilliseconds(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return value;
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp)) return value;
  return Math.abs(timestamp) < 1_000_000_000_000
    ? timestamp * 1_000
    : timestamp;
}

function readIBM(payload: unknown) {
  if (
    !isRecord(payload) ||
    !isRecord(payload.hits) ||
    !Array.isArray(payload.hits.hits)
  ) {
    throw new Error("IBM response is missing hits.hits.");
  }
  const hits = requiredList(
    payload.hits.hits,
    "IBM hits must contain objects.",
  );
  const total = payload.hits.total;
  const count =
    typeof total === "number"
      ? total
      : isRecord(total) &&
          total.relation === "eq" &&
          typeof total.value === "number"
        ? total.value
        : undefined;
  if (count === undefined || count < 0)
    throw new Error("IBM response has an invalid total.");
  return { hits, count };
}

const IBM_PAYLOAD = {
  appId: "careers",
  scopes: ["careers2"],
  query: {
    bool: {
      must: [
        {
          terms: {
            field_keyword_08: [
              "Software Engineering",
              "Infrastructure & Technology",
              "Data & Analytics",
              "Cloud",
            ],
          },
        },
        { terms: { field_keyword_18: ["Internship", "Entry Level"] } },
      ],
    },
  },
  size: 60,
  from: 0,
  sort: [{ dcdate: "desc" }, { _score: "desc" }],
  lang: "zz",
  localeSelector: {},
  sm: { query: "", lang: "zz" },
  _source: [
    "_id",
    "title",
    "url",
    "description",
    "field_keyword_05",
    "field_keyword_08",
    "field_keyword_17",
    "field_keyword_18",
    "field_keyword_19",
    "dcdate",
  ],
};

const ibmIdentity = {
  provider: "company_api",
  boardKey: "ibm",
  label: "IBM Careers",
};

const ibmSource: JobSourceAdapter = {
  id: "company-api:ibm",
  source: ibmIdentity,
  async fetch(http) {
    const payload = await http.postJson(IBM_URL, IBM_PAYLOAD, {
      headers: {
        Accept: "application/json, text/plain, */*",
        Origin: "https://www.ibm.com",
        Referer: "https://www.ibm.com/",
      },
    });
    const { hits } = readIBM(payload);
    const listings = hits.flatMap((hit) => {
      const source = isRecord(hit._source)
        ? {
            ...hit._source,
            ...(firstString(hit, ["_id"])
              ? { _id: firstString(hit, ["_id"]) }
              : {}),
          }
        : hit;
      const listing = companyListing(
        source,
        "IBM",
        "https://www.ibm.com/careers",
      );
      if (!listing) {
        throw new Error("IBM returned a hit missing required job fields.");
      }
      return [listing];
    });
    return makeSnapshot(ibmIdentity, listings, "rolling");
  },
};

function microsoftPage(payload: unknown) {
  if (!isRecord(payload) || !isRecord(payload.data)) {
    throw new Error("Microsoft response is missing data.");
  }
  const positions = requiredList(
    payload.data.positions,
    "Microsoft positions must be an array.",
  );
  if (typeof payload.data.count !== "number" || payload.data.count < 0) {
    throw new Error("Microsoft response has an invalid count.");
  }
  return { positions, count: payload.data.count };
}

const microsoftIdentity = {
  provider: "company_api",
  boardKey: "microsoft",
  label: "Microsoft Careers",
};

const microsoftSource: JobSourceAdapter = {
  id: "company-api:microsoft",
  source: microsoftIdentity,
  async fetch(http) {
    const listings: RawCareerJobListing[] = [];
    for (const seniority of ["Intern", "Recent Graduate"]) {
      for (let start = 0; start < MAX_RESULTS; ) {
        const query = new URLSearchParams({
          domain: "microsoft.com",
          query: "",
          location: "United States",
          start: String(start),
          filter_seniority: seniority,
          sort_by: "timestamp",
        });
        const payload = await http.getJson(
          `${MICROSOFT_URL}?${query.toString()}`,
          {
            headers: { Accept: "application/json" },
          },
        );
        const { positions, count } = microsoftPage(payload);
        for (const position of positions) {
          const url = firstString(position, ["positionUrl", "url"]);
          const normalizedUrl = url.startsWith("/")
            ? new URL(url, "https://apply.careers.microsoft.com").href
            : url;
          const listing = companyListing(
            { ...position, positionUrl: normalizedUrl },
            "Microsoft",
            "https://careers.microsoft.com/",
          );
          if (!listing) {
            throw new Error(
              "Microsoft returned a position missing required job fields.",
            );
          }
          listings.push(listing);
        }
        start += positions.length;
        if (start >= count || start >= MAX_RESULTS || positions.length === 0)
          break;
      }
    }
    return makeSnapshot(microsoftIdentity, listings, "rolling");
  },
};

function nvidiaPage(payload: unknown) {
  if (!isRecord(payload) || payload.status !== 200 || !isRecord(payload.data)) {
    throw new Error("NVIDIA response is not a successful search payload.");
  }
  const positions = requiredList(
    payload.data.positions,
    "NVIDIA positions must be an array.",
  );
  if (typeof payload.data.count !== "number" || payload.data.count < 0) {
    throw new Error("NVIDIA response has an invalid count.");
  }
  return { positions, count: payload.data.count };
}

const nvidiaIdentity = {
  provider: "company_api",
  boardKey: "nvidia",
  label: "NVIDIA Careers",
};

const nvidiaSource: JobSourceAdapter = {
  id: "company-api:nvidia",
  source: nvidiaIdentity,
  async fetch(http: JobSourceHttp): Promise<CareerJobSourceSnapshot> {
    const listings: RawCareerJobListing[] = [];
    const seen = new Set<string>();
    let start = 0;
    let previousTimestamp = Number.POSITIVE_INFINITY;
    const yesterdayUtc = new Date();
    yesterdayUtc.setUTCHours(0, 0, 0, 0);
    yesterdayUtc.setUTCDate(yesterdayUtc.getUTCDate() - 1);
    const jobTypes = [
      "intern (fixed term)",
      "new college graduate",
      "academic (fixed term)",
      "regular employee (fixed term)",
    ];
    for (let page = 0; page < 20 && start < MAX_RESULTS; page++) {
      const query = new URLSearchParams({
        domain: "nvidia.com",
        query: "",
        location: "",
        start: String(start),
        sort_by: "timestamp",
      });
      for (const jobType of jobTypes) query.append("filter_job_type", jobType);
      const payload = await http.getJson(`${NVIDIA_URL}?${query.toString()}`, {
        headers: { Accept: "application/json" },
      });
      const { positions, count } = nvidiaPage(payload);
      if (positions.length === 0 && start < count) {
        throw new Error(
          "NVIDIA returned an empty page before its reported count.",
        );
      }
      let freshOnPage = 0;
      let oldestPageTimestamp = Number.POSITIVE_INFINITY;
      for (const position of positions) {
        const id = firstString(position, ["atsJobId", "displayJobId", "id"]);
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        freshOnPage++;
        const timestamp = Number(timestampMilliseconds(position.postedTs));
        if (Number.isFinite(timestamp)) {
          if (timestamp > previousTimestamp) {
            throw new Error("NVIDIA results are not sorted newest first.");
          }
          previousTimestamp = timestamp;
          oldestPageTimestamp = Math.min(oldestPageTimestamp, timestamp);
        }
        const listing = companyListing(
          position,
          "NVIDIA",
          "https://jobs.nvidia.com/careers",
        );
        if (!listing) {
          throw new Error(
            "NVIDIA returned a position missing required job fields.",
          );
        }
        listings.push(listing);
      }
      if (positions.length > 0 && freshOnPage === 0) {
        throw new Error("NVIDIA pagination did not advance.");
      }
      start += positions.length;
      if (start >= count || start >= MAX_RESULTS || positions.length === 0)
        break;
      if (
        Number.isFinite(oldestPageTimestamp) &&
        oldestPageTimestamp < yesterdayUtc.getTime()
      ) {
        break;
      }
    }
    return makeSnapshot(nvidiaIdentity, listings, "rolling");
  },
};

export const COMPANY_JOB_SOURCES: readonly JobSourceAdapter[] = [
  ibmSource,
  microsoftSource,
  nvidiaSource,
];
