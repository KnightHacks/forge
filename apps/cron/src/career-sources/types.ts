import type { JOB_BOARD } from "@forge/consts";
import type { CareerRowSkipCounts } from "@forge/validators";

/** One source listing before API-owned normalization and classification. */
export interface RawCareerJobListing {
  externalId: string;
  track?: JOB_BOARD.JobTrack;
  companyLabel: string;
  title: string;
  applyUrl: string;
  postedAt?: Date;
  description?: string;
  compensation?: string;
  locationTexts: string[];
  sourceUrl: string;
  sourceData: Record<string, unknown>;
}

/** Snapshot contract consumed by the #649 ingestion service. */
export interface CareerJobSourceSnapshot {
  source: {
    provider: string;
    boardKey: string;
    label: string;
  };
  fetchedAt: Date;
  complete: boolean;
  inventory: "full" | "rolling";
  listings: RawCareerJobListing[];
  skippedRows?: CareerRowSkipCounts;
}

export interface JobSourceHttp {
  getText(url: string, init?: RequestInit): Promise<string>;
  getJson(url: string, init?: RequestInit): Promise<unknown>;
  postJson(url: string, body: unknown, init?: RequestInit): Promise<unknown>;
}

export interface JobSourceAdapter {
  id: string;
  source: CareerJobSourceSnapshot["source"];
  fetch(http: JobSourceHttp): Promise<CareerJobSourceSnapshot>;
}
