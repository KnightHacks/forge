import { createHash } from "node:crypto";

import { normalizeCompanyName } from "@forge/validators";

// Ported from CS Job Poster `utils/normalization.py` and
// `utils/feed_normalization.py` (#633). Identity is strict: only employer
// requisition IDs, the apply URL, or the source's own ID ever link listings.

const TRACKING_QUERY_KEYS = new Set([
  "ref",
  "referrer",
  "source",
  "gh_src",
  "gh_source",
]);

/** Hosts that wrap an employer's application page rather than host it. */
const AGGREGATOR_HOSTS = new Set([
  "jobright.ai",
  "www.jobright.ai",
  "simplify.jobs",
  "www.simplify.jobs",
  "speedyapply.com",
  "www.speedyapply.com",
]);

/** Drops the zero-width characters some feeds insert inside long words. */
export function stripInvisible(text: string) {
  return text.replace(/[\u200B\u2060\uFEFF]/g, "");
}

/**
 * A company name without the emoji a source adds to flag it ("🔥 Palantir").
 * Symbols that belong to a name, such as ®, stay.
 */
export function cleanCompanyLabel(label: string) {
  return stripInvisible(label)
    .replace(/\p{Emoji_Presentation}\uFE0F?/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Canonical apply URL: https/http only, lowercase host, no tracking params, no
 * duplicate or trailing slashes, no trailing `/apply`. A fragment is dropped
 * unless it is a hash route (`#/jobs/42`), which is the posting's real address.
 * Returns null for anything that isn't an http(s) URL.
 */
export function cleanApplyUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;

  cleanRoute(url);
  if (url.hash.startsWith("#/")) {
    // A hash route gets the same cleanup as the real path, so `#/jobs/42/`
    // and `#/jobs/42?utm_source=x` match `#/jobs/42`.
    // Collapse leading slashes (a backslash counts as one) so `#//jobs` and
    // `#/\jobs` stay a path, not a host. A path can't fail to parse.
    const route = new URL(
      url.hash.slice(1).replace(/^[/\\]+/, "/"),
      "https://hash.invalid",
    );
    cleanRoute(route);
    url.hash = route.pathname + route.search;
  } else {
    url.hash = "";
  }
  return url.toString();
}

/** Drops tracking params, sorts the rest, and tidies the path in place. */
function cleanRoute(url: URL) {
  for (const key of [...url.searchParams.keys()]) {
    const lowered = key.toLowerCase();
    if (TRACKING_QUERY_KEYS.has(lowered) || lowered.startsWith("utm_")) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();

  let path = url.pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  if (path.toLowerCase().endsWith("/apply")) path = path.slice(0, -6);
  url.pathname = path || "/";
}

export function isAggregatorUrl(url: string) {
  try {
    return AGGREGATOR_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Keep a direct employer link over an aggregator copy; otherwise take the newest. */
export function preferredApplyUrl(existing: string, candidate: string) {
  return isAggregatorUrl(candidate) && !isAggregatorUrl(existing)
    ? existing
    : candidate;
}

/** The query of a hash route (`#/jobs?jobId=42`); empty for anything else. */
function hashQuery(url: URL) {
  return new URLSearchParams(
    url.hash.startsWith("#/") ? url.hash.split("?")[1] : "",
  );
}

/** Whether `host` is `domain` itself or one of its subdomains. */
function onDomain(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Sites that serve one requisition under several links: with or without a title
 * slug, a locale, or a campaign parameter. `posting` captures the ID from the
 * path. `perHost` marks IDs that repeat across employers.
 */
const POSTING_LINKS: {
  name: string;
  domain: string;
  posting: RegExp;
  perHost?: boolean;
}[] = [
  { name: "amazon", domain: "amazon.jobs", posting: /\/jobs\/(\d+)(?:\/|$)/ },
  {
    name: "icims",
    domain: "icims.com",
    posting: /\/jobs\/(\d+)(?:\/|$)/,
    perHost: true,
  },
  {
    name: "oracle",
    domain: "oraclecloud.com",
    posting: /\/sites\/[^/]+\/job\/(\d+)(?:\/|$)/,
    perHost: true,
  },
  {
    name: "smartrecruiters",
    domain: "smartrecruiters.com",
    posting: /^\/[^/]+\/(\d{9,})(?:-|\/|$)/,
  },
  {
    name: "breezy",
    domain: "breezy.hr",
    posting: /^\/p\/([\da-f]{12})(?:-|$)/,
  },
  {
    name: "jazzhr",
    domain: "applytojob.com",
    posting: /^\/apply\/([a-z\d]{10})(?:\/|$)/i,
    perHost: true,
  },
  {
    name: "jobvite",
    domain: "jobs.jobvite.com",
    posting: /\/job\/(o[a-z\d]{7})(?:\/|$)/i,
  },
  {
    name: "recruitee",
    domain: "recruitee.com",
    posting: /^\/o\/([^/]+)$/,
    perHost: true,
  },
];

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Employer requisition keys an apply URL proves, strongest first. */
export function atsKeys(url: URL): string[] {
  const host = url.hostname;
  const parts = url.pathname
    .split("/")
    .filter((part) => part && part.toLowerCase() !== "apply");
  const keys: string[] = [];

  // Greenhouse job IDs are numeric; anything else (`/jobs/search`) is a page.
  // A hash route (`#/jobs?gh_jid=42`) can carry it in its own query.
  // An empty outer `gh_jid=` must not hide a real one in the hash route.
  const ghJid = [
    url.searchParams.get("gh_jid"),
    hashQuery(url).get("gh_jid"),
  ].find((value) => value && /^\d+$/.test(value));
  if (ghJid && /^\d+$/.test(ghJid)) keys.push(`ats:greenhouse:${ghJid}`);
  if (onDomain(host, "greenhouse.io") && parts.includes("jobs")) {
    const jobId = parts[parts.indexOf("jobs") + 1];
    if (jobId && /^\d+$/.test(jobId)) keys.push(`ats:greenhouse:${jobId}`);
  }
  if ((host === "jobs.lever.co" || host === "jobs.eu.lever.co") && parts[1]) {
    keys.push(`ats:lever:${parts[1].toLowerCase()}`);
  }
  if (host === "jobs.ashbyhq.com" && parts[1]) {
    keys.push(`ats:ashby:${parts[1].toLowerCase()}`);
  }
  if (
    onDomain(host, "myworkdayjobs.com") ||
    onDomain(host, "myworkdaysite.com")
  ) {
    // Only a posting URL ends in `<title>_<requisition>`; landing pages don't.
    // The tenant is the first host label (`acme.wd5.myworkdayjobs.com`), or the
    // segment after `recruiting` on shared hosts (`wd5.myworkdaysite.com/
    // recruiting/acme/...`). With neither, requisitions can't be told apart
    // across employers, so there is no key.
    const label = host.split(".")[0] ?? "";
    const recruiting = parts.findIndex(
      (part) => part.toLowerCase() === "recruiting",
    );
    const tenant = (
      recruiting >= 0
        ? parts[recruiting + 1]
        : /^(?:www|wd\d+)$/i.test(label)
          ? undefined
          : label
    )?.toLowerCase();
    const requisition = /_([a-z0-9-]*[0-9][a-z0-9-]*)$/i
      .exec(parts.at(-1) ?? "")?.[1]
      ?.toLowerCase();
    if (tenant && requisition) {
      // Workday adds "-1" when it posts one requisition again (`R120836-1`).
      const original = requisition.replace(/(\d{5})-\d{1,2}$/, "$1");
      keys.push(`ats:workday:${tenant}:${original}`);
      keys.push(`ats:workday:${tenant}:${requisition}`);
    }
  }
  for (const { name, domain, posting, perHost } of POSTING_LINKS) {
    const id = onDomain(host, domain) && posting.exec(url.pathname)?.[1];
    if (id) keys.push(["ats", name, ...(perHost ? [host] : []), id].join(":"));
  }
  // A UUID is unique wherever the employer hosts the page: Pinpoint serves one
  // posting from both its own domain and the employer's.
  const [route, last] = parts.slice(-2);
  if (route && last && POSTING_ROUTE.test(route) && UUID.test(last)) {
    keys.push(`ats:uuid:${last.toLowerCase()}`);
  }
  return [...new Set(keys)];
}

/**
 * Query parameter names that carry a posting ID (`id`, `jobId`, `job_id`,
 * `gh_jid`, `req`...). A filter like `department_id` or `location_id` names a
 * search page, not a posting.
 */
const POSTING_ID_PARAM =
  /^(?:(?:gh_)?j?id|job|req|requisition|posting)$|(?:job|req|requisition|posting)[_-]?id$/i;

/**
 * Path segments that introduce one posting's ID: `/jobs/42`, `/j/AB12CD`
 * (Workable), `/careers/123` (BambooHR), `/positions/R-7`.
 */
const POSTING_ROUTE =
  /^(?:j|jobs?|careers?|positions?|postings?|openings?|req|requisitions?|vacanc(?:y|ies))$/i;

/**
 * Digit runs in a path segment that could be an ID. A bare year (`2026`) and a
 * page number (`page-2`) never are, so `/careers/2026`, `/careers/summer-2026`
 * and `/jobs/page-2` stay landing pages.
 */
/**
 * A path segment as written, not as escaped: `Remote%20Only` is "Remote Only",
 * so the `20` of a `%20` is never read as an ID. A malformed escape is dropped.
 */
function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment.replace(/%[0-9a-f]{2}/gi, " ");
  }
}

function idDigits(segment: string) {
  if (/^page[-_]?\d+$/i.test(segment)) return [];
  return (segment.match(/\d+/g) ?? []).filter(
    (run) => !/^(?:19|20)\d\d$/.test(run),
  );
}

/**
 * Whether a URL points at one posting rather than a careers landing page that
 * many listings share. A posting URL carries an ID in some path segment, either
 * right after a posting route (`/jobs/1234/software-intern`) or as a long number
 * on its own (`/details/200512345/...`), or in an ID-named query parameter. A
 * hash route (`#/jobs/42`, `#/jobs?jobId=42`) is checked as well as the real
 * path. Segments are checked decoded. A long number must be a whole token of
 * 6+ digits (between `-`, `_`, `.`, `~` or a space), so a ZIP code
 * (`/locations/94105`) or the digits inside a GUID aren't read as a posting.
 */
function identifiesPosting(url: URL) {
  const paths = [url.pathname];
  if (url.hash.startsWith("#/")) {
    paths.push(url.hash.slice(1).split("?")[0] ?? "");
  }
  const pathId = paths.some((path) => {
    const segments = path.split("/").filter(Boolean).map(decodeSegment);
    return segments.some((segment, index) => {
      const digits = idDigits(segment);
      const afterRoute =
        index > 0 && POSTING_ROUTE.test(segments[index - 1] ?? "");
      return (
        (afterRoute && digits.length > 0) ||
        segment.split(/[-_.~\s]/).some((token) => /^\d{6,}$/.test(token))
      );
    });
  });
  return (
    pathId ||
    [...url.searchParams, ...hashQuery(url)].some(
      ([name, value]) => POSTING_ID_PARAM.test(name) && /[0-9]/.test(value),
    )
  );
}

/**
 * Every identity a listing can be matched by, strongest first. The first entry
 * becomes a new job's `identityKey`; lookups try all of them. The source key
 * is always last, so there is always at least one.
 */
export function identityKeys(input: {
  applyUrl: string;
  provider: string;
  boardKey: string;
  externalId: string;
}): [string, ...string[]] {
  const url = new URL(input.applyUrl);
  const keys: [string, ...string[]] = [
    // JSON keeps the parts apart even when a board key or ID contains ":".
    `source:${JSON.stringify([input.provider, input.boardKey, input.externalId])}`,
  ];
  // An aggregator URL wraps someone else's posting, and a landing page is
  // shared by many postings, so neither identifies a job.
  if (!isAggregatorUrl(input.applyUrl) && identifiesPosting(url)) {
    keys.unshift(`url:${input.applyUrl}`);
  }
  keys.unshift(...atsKeys(url));
  return keys;
}

/**
 * SHA-256 hex of the UTF-8 key: the same value as the generated `*_hash`
 * columns in `@forge/db` job-board tables.
 */
export function identityHash(key: string) {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/**
 * Grouping key for a company label, valid for `companyKeySchema`. Empty when
 * the label has no ASCII letters or digits, which leaves nothing to group by.
 */
export function companyKey(label: string) {
  return normalizeCompanyName(label).slice(0, 120).trim();
}
