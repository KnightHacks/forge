import type { CareerJobSourceSnapshot, RawCareerJobListing } from "./types";
import { firstString, isRecord } from "./parsers/html";
import { parsePostedDate, validPostedDate } from "./posted-date";

export function asRecordList(value: unknown, context: string) {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`${context} must be an array of job objects.`);
  }
  return value;
}

export function findArray(
  value: unknown,
  keys: readonly string[],
  context: string,
): Record<string, unknown>[] {
  if (Array.isArray(value)) return asRecordList(value, context);
  if (!isRecord(value)) throw new Error(`${context} must be a JSON object.`);
  for (const key of keys) {
    const nested = value[key];
    if (Array.isArray(nested)) return asRecordList(nested, context);
  }
  throw new Error(`${context} is missing the jobs array.`);
}

export function textValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  if (Array.isArray(value)) {
    return value.map(textValue).filter(Boolean).join(", ");
  }
  if (isRecord(value)) {
    const fullLocation = firstString(value, [
      "fullLocation",
      "displayName",
      "name",
      "label",
      "location",
    ]);
    if (fullLocation) return fullLocation;
    return ["city", "region", "state", "country"]
      .map((key) => firstString(value, [key]))
      .filter(Boolean)
      .join(", ");
  }
  return "";
}

export function locationTexts(record: Record<string, unknown>) {
  const raw =
    record.locationTexts ??
    record.locations ??
    record.jobLocations ??
    record.location ??
    record.jobLocation ??
    record.workLocation ??
    record.city;
  const values = Array.isArray(raw) ? raw : [raw];
  return values.map(textValue).filter(Boolean);
}

export function mapJobListing(
  record: Record<string, unknown>,
  defaults: {
    companyLabel?: string;
    sourceUrl: string;
    track?: RawCareerJobListing["track"];
  },
): RawCareerJobListing | undefined {
  const nestedCompany = isRecord(record.companyResult)
    ? record.companyResult
    : isRecord(record.company)
      ? record.company
      : undefined;
  const companyLabel =
    [
      firstString(record, [
        "companyLabel",
        "companyName",
        "company_name",
        "employer",
        "organization",
      ]),
      nestedCompany
        ? firstString(nestedCompany, ["companyName", "name", "displayName"])
        : "",
      defaults.companyLabel ?? "",
    ].find((label) => label.length > 0) ?? "";
  const title = firstString(record, [
    "title",
    "jobTitle",
    "name",
    "position",
    "job_title",
  ]);
  const applyUrl = firstString(record, [
    "listingUrl",
    "applyUrl",
    "apply_url",
    "applyLink",
    "applicationUrl",
    "application_url",
    "positionUrl",
    "jobUrl",
    "url",
    "link",
  ]);
  if (!companyLabel || !title || !isHttpUrl(applyUrl)) return undefined;
  const externalId =
    firstString(record, [
      "externalId",
      "external_id",
      "jobId",
      "job_id",
      "displayJobId",
      "atsJobId",
      "id",
      "_id",
    ]) || applyUrl;
  const description = firstString(record, [
    "description",
    "jobSummary",
    "summary",
  ]);
  const compensation = firstString(record, [
    "compensation",
    "salaryDesc",
    "salary",
    "salaryRange",
  ]);
  const postedAt = [
    record.postedAt,
    record.postedAtDate,
    record.postedTs,
    record.posted_date,
    record.datePosted,
    record.dcdate,
  ]
    .map((value) =>
      value instanceof Date
        ? validPostedDate(value)
        : typeof value === "number" ||
            (typeof value === "string" && /^\d{13}$/.test(value))
          ? validPostedDate(new Date(Number(value)))
          : parsePostedDate(value),
    )
    .find((date) => date !== undefined);
  return {
    externalId,
    ...(defaults.track ? { track: defaults.track } : {}),
    companyLabel,
    title,
    applyUrl,
    ...(postedAt ? { postedAt } : {}),
    ...(description ? { description } : {}),
    ...(compensation ? { compensation } : {}),
    locationTexts: locationTexts(record),
    sourceUrl:
      firstString(record, ["sourceUrl", "source_url"]) || defaults.sourceUrl,
    sourceData: record,
  };
}

export function makeSnapshot(
  source: CareerJobSourceSnapshot["source"],
  listings: RawCareerJobListing[],
  inventory: CareerJobSourceSnapshot["inventory"],
  fetchedAt = new Date(),
  skippedRows?: CareerJobSourceSnapshot["skippedRows"],
): CareerJobSourceSnapshot {
  return {
    source,
    fetchedAt,
    complete: true,
    inventory,
    listings,
    ...(skippedRows && Object.keys(skippedRows).length > 0
      ? { skippedRows }
      : {}),
  };
}

export function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
