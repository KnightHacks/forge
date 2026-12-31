import type { JOB_BOARD } from "@forge/consts";
import type { CareerJobListing } from "@forge/validators";

import type { ParsedLocation } from "./locations";
import { classifyCategory, classifyTrack } from "./classify";
import {
  parseLocation,
  splitLocationTexts,
  usLocationTexts,
  workArrangement,
} from "./locations";
import {
  cleanApplyUrl,
  cleanCompanyLabel,
  companyKey,
  identityKeys,
  stripInvisible,
} from "./normalize";

export type ListingRejection =
  | "invalid_listing"
  | "invalid_apply_url"
  | "not_student_role"
  | "non_us"
  | "too_old";

const MAX_LISTING_AGE_MS = 365 * 24 * 60 * 60 * 1_000;

/** Abandoned boards keep old jobs up for years, so older posting dates don't count. */
export function oldestPostedAt(now: Date) {
  return new Date(now.getTime() - MAX_LISTING_AGE_MS);
}

export interface PreparedListing {
  externalId: string;
  identityKeys: [string, ...string[]];
  track: JOB_BOARD.JobTrack;
  category: JOB_BOARD.JobCategory;
  companyLabel: string;
  companyKey: string;
  title: string;
  applyUrl: string;
  description: string | null;
  compensation: string | null;
  postedAt: Date | null;
  workArrangement: JOB_BOARD.JobWorkArrangement | null;
  locations: ParsedLocation[];
  sourceUrl: string;
  sourceData: Record<string, unknown>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A source's bare date arrives as UTC midnight, which is the evening before in
 * club time. Noon UTC falls on the same calendar day across the U.S.
 */
function postedInstant(postedAt: Date | undefined) {
  if (!postedAt) return null;
  return postedAt.getTime() % DAY_MS === 0
    ? new Date(postedAt.getTime() + DAY_MS / 2)
    : postedAt;
}

/** Applies every job rule that needs no database. */
export function prepareListing(
  listing: CareerJobListing,
  source: { provider: string; boardKey: string },
):
  | { ok: true; listing: PreparedListing }
  | { ok: false; reason: ListingRejection } {
  const applyUrl = cleanApplyUrl(listing.applyUrl);
  if (!applyUrl) return { ok: false, reason: "invalid_apply_url" };
  // A label with no ASCII letters or digits leaves no key to group or filter by.
  const companyLabel = cleanCompanyLabel(listing.companyLabel);
  const key = companyKey(companyLabel);
  const title = stripInvisible(listing.title).trim();
  if (!key || !title) return { ok: false, reason: "invalid_listing" };

  const track = classifyTrack(title, listing.track);
  if (!track) return { ok: false, reason: "not_student_role" };

  // Mixed lists keep their U.S. entries; only an all-foreign listing is dropped.
  const usTexts = usLocationTexts(listing.locationTexts);
  if (
    usTexts.length === 0 &&
    splitLocationTexts(listing.locationTexts).length > 0
  ) {
    return { ok: false, reason: "non_us" };
  }

  const description = listing.description?.trim() ?? "";
  const compensation = listing.compensation?.trim() ?? "";
  return {
    ok: true,
    listing: {
      externalId: listing.externalId,
      identityKeys: identityKeys({
        ...source,
        applyUrl,
        externalId: listing.externalId,
      }),
      track,
      category: classifyCategory(title, description),
      companyLabel,
      companyKey: key,
      title,
      applyUrl,
      description: description || null,
      compensation: compensation || null,
      postedAt: postedInstant(listing.postedAt),
      workArrangement: workArrangement(usTexts),
      locations: usTexts.map(parseLocation),
      sourceUrl: listing.sourceUrl,
      sourceData: listing.sourceData,
    },
  };
}
