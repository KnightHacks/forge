import type { CareerRowSkipCounts } from "@forge/validators";
import { logger } from "@forge/utils";

import type {
  CareerJobSourceSnapshot,
  JobSourceAdapter,
  JobSourceHttp,
} from "./types";
import { makeSnapshot, mapJobListing } from "./mapping";
import { extractNextData, isRecord } from "./parsers/html";
import { parseJobrightDate } from "./posted-date";

// Jobright rejects a larger page, or a page that starts at position 60.
const PAGE_SIZE = 20;
const PAGE_POSITIONS = [0, 20, 40] as const;
const windowUrl = (position: number) =>
  `https://jobright.ai/swan/recommend/visitor-list/jobs?sortCondition=1&count=${PAGE_SIZE}&position=${position}&useLegacySearch=true`;
const LISTING_URL =
  "https://jobright.ai/jobs/software-engineer-intern-jobs-in-united-states";

const TAXONOMY_IDS = [
  "01-01-01",
  "01-01-02",
  "01-01-03",
  "01-01-04",
  "01-01-05",
  "01-01-06",
  "01-01-07",
  "01-01-09",
  "01-01-10",
  "01-02-01",
  "01-02-02",
  "01-02-03",
  "01-02-04",
  "01-02-05",
  "01-02-06",
  "01-02-07",
  "01-02-08",
  "01-02-09",
  "01-02-10",
  "01-03-01",
  "01-03-02",
  "01-03-03",
  "01-04-01",
  "01-04-02",
  "01-04-03",
  "01-04-04",
  "01-04-05",
  "01-04-06",
  "01-04-07",
  "01-04-08",
  "01-04-09",
  "01-05-01",
  "01-05-02",
  "01-05-03",
  "01-05-04",
  "01-05-05",
  "01-05-06",
  "01-06-01",
  "01-06-02",
  "01-06-03",
  "01-06-04",
  "01-06-05",
  "01-06-06",
  "01-06-07",
  "01-06-08",
  "01-06-09",
  "01-06-10",
  "01-06-11",
  "01-07-03",
  "01-07-04",
  "01-08-01",
  "01-08-02",
  "01-08-03",
  "01-08-04",
  "01-08-05",
  "01-08-06",
  "01-08-07",
  "01-09-01",
  "01-09-02",
  "01-09-03",
  "01-09-04",
  "01-10-01",
  "01-10-02",
  "01-10-03",
  "02-01-03",
] as const;

function jobrightQuery() {
  return {
    value: "",
    jobTaxonomyList: TAXONOMY_IDS.map((taxonomyId) => ({
      taxonomyId,
      title: taxonomyId,
    })),
    locations: [],
    jobTypes: [],
    seniority: [1],
    workModel: [],
  };
}

function cardsFromWindow(payload: unknown): unknown[] {
  if (
    !isRecord(payload) ||
    payload.success !== true ||
    !isRecord(payload.result)
  ) {
    throw new Error("Jobright returned an invalid visitor window.");
  }
  const cards = payload.result.jobList;
  if (!Array.isArray(cards)) {
    throw new Error("Jobright returned a visitor window without a job list.");
  }
  return cards;
}

function errorReason(error: unknown) {
  return error instanceof Error
    ? `${error.name}: ${error.message}`
    : String(error);
}

/** The newest jobs, one page at a time. Throws only if there are none to keep. */
async function fetchWindowCards(http: JobSourceHttp) {
  const cards: unknown[] = [];
  let pageFailed = false;
  for (const position of PAGE_POSITIONS) {
    let page: unknown[];
    try {
      page = cardsFromWindow(
        await http.postJson(windowUrl(position), jobrightQuery()),
      );
    } catch (error) {
      if (cards.length === 0) throw error;
      logger.warn(
        `Jobright page at position ${position} failed; keeping ${cards.length} earlier jobs: ${errorReason(error)}`,
      );
      pageFailed = true;
      break;
    }
    cards.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  if (cards.length === 0) {
    throw new Error("Jobright returned an empty visitor window.");
  }
  return { cards, pageFailed };
}

function cardsFromNextData(payload: unknown): unknown[] {
  if (
    !isRecord(payload) ||
    !isRecord(payload.props) ||
    !isRecord(payload.props.pageProps)
  ) {
    throw new Error("Jobright fallback has no page props.");
  }
  const cards = payload.props.pageProps.jobList;
  if (!Array.isArray(cards) || cards.length === 0)
    throw new Error("Jobright fallback has no job list.");
  return cards;
}

function mapJobrightCards(
  cards: unknown[],
  degraded: boolean,
  skippedRows: CareerRowSkipCounts,
) {
  const listings = [];
  const seen = new Set<string>();
  for (const card of cards) {
    if (!isRecord(card)) {
      skippedRows.non_object = (skippedRows.non_object ?? 0) + 1;
      continue;
    }
    const job = isRecord(card.jobResult) ? card.jobResult : card;
    const company = isRecord(card.companyResult) ? card.companyResult : {};
    const postedAt = parseJobrightDate(job.publishTime);
    const record = {
      ...job,
      companyLabel: company.companyName,
      sourceData: card,
    };
    const listing = mapJobListing(postedAt ? { ...record, postedAt } : record, {
      sourceUrl: "https://jobright.ai",
    });
    if (!listing) {
      skippedRows.invalid_listing = (skippedRows.invalid_listing ?? 0) + 1;
      continue;
    }
    if (seen.has(listing.externalId)) continue;
    seen.add(listing.externalId);
    listings.push({
      ...listing,
      sourceData: degraded ? { ...record, _adapterDegraded: true } : card,
    });
  }
  return listings;
}

const jobrightIdentity = {
  provider: "jobright",
  boardKey: "computer_science_early_career",
  label: "Jobright",
};

export const jobrightSource: JobSourceAdapter = {
  id: "jobright:computer-science-early-career",
  source: jobrightIdentity,
  async fetch(http: JobSourceHttp): Promise<CareerJobSourceSnapshot> {
    let cards: unknown[];
    let degraded = false;
    let pageFailed: boolean;
    try {
      ({ cards, pageFailed } = await fetchWindowCards(http));
    } catch (windowError) {
      logger.warn(
        `Jobright visitor window failed; trying the backup page: ${errorReason(windowError)}`,
      );
      try {
        const html = await http.getText(LISTING_URL);
        cards = cardsFromNextData(extractNextData(html));
        degraded = true;
        pageFailed = true;
      } catch (fallbackError) {
        throw new AggregateError(
          [windowError, fallbackError],
          "Jobright window and listing fallback both failed.",
          { cause: fallbackError },
        );
      }
    }
    // Any skip defers a silent first import, or the jobs missed here would later
    // be announced as new.
    const skippedRows: CareerRowSkipCounts = pageFailed
      ? { page_failed: 1 }
      : {};
    const listings = mapJobrightCards(cards, degraded, skippedRows);
    if (cards.length > 0 && listings.length === 0) {
      throw new Error(
        "Jobright returned cards but none had the required listing fields.",
      );
    }
    return makeSnapshot(
      {
        ...jobrightIdentity,
      },
      listings,
      "rolling",
      undefined,
      skippedRows,
    );
  },
};
