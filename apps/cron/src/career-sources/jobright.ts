import type {
  CareerJobSourceSnapshot,
  JobSourceAdapter,
  JobSourceHttp,
} from "./types";
import { makeSnapshot, mapJobListing } from "./mapping";
import { extractNextData, isRecord } from "./parsers/html";
import { parseJobrightDate } from "./posted-date";

const WINDOW_URL =
  "https://jobright.ai/swan/recommend/visitor-list/jobs?sortCondition=1&count=30&position=0&useLegacySearch=true";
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
  if (!Array.isArray(cards) || cards.length === 0) {
    throw new Error("Jobright returned an empty visitor window.");
  }
  return cards;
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

function mapJobrightCards(cards: unknown[], degraded: boolean) {
  const listings = [];
  const seen = new Set<string>();
  for (const card of cards) {
    if (!isRecord(card)) continue;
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
    if (!listing) continue;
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
    try {
      const response = await http.postJson(WINDOW_URL, jobrightQuery());
      cards = cardsFromWindow(response);
    } catch (windowError) {
      try {
        const html = await http.getText(LISTING_URL);
        cards = cardsFromNextData(extractNextData(html));
        degraded = true;
      } catch (fallbackError) {
        throw new AggregateError(
          [windowError, fallbackError],
          "Jobright window and listing fallback both failed.",
          { cause: fallbackError },
        );
      }
    }
    const listings = mapJobrightCards(cards, degraded);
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
    );
  },
};
