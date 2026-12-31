import type { RetiredJobSourceEntry } from "@forge/api/job-board.server";

import type { DirectAtsSeedRow } from "./direct-ats";
import type { JobSourceAdapter } from "./types";
import { loadCompanyWatchlist } from "./catalog";
import { COMPANY_JOB_SOURCES } from "./companies";
import {
  buildDirectAtsBoards,
  createDirectAtsSources,
  unsearchedBoardSources,
} from "./direct-ats";
import { GITHUB_JOB_FEEDS, parseGitHubSnapshot } from "./github-feeds";
import { jobrightSource } from "./jobright";

// Keep retired identities here so every deployment can reconcile existing observations.
export const RETIRED_JOB_SOURCES: readonly RetiredJobSourceEntry[] = [
  // Abandoned, but never taken down (#705).
  {
    provider: "github",
    boardKey: "sndsh_internships",
    label: "Summer 2027 list",
  },
  {
    provider: "smartrecruiters",
    boardKey: "360ITProfessionals1",
    label: "360 IT Professionals careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "AGTechnologies1",
    label: "AG Technologies careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "barkbackLlc",
    label: "Barkback careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "Blinqlabs",
    label: "BlinqLABS careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "Codeage",
    label: "Codeage careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "Collabera2",
    label: "Collabera careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "InfojiniInc1",
    label: "Infojini careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "InsilicoLogix",
    label: "Insilico Logix careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "Jobsbridge1",
    label: "Jobsbridge careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "KrgTechnologyInc",
    label: "KRG Technologies careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "Laxir1",
    label: "LAXIR careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "NorthStarStaffingSolutions1",
    label: "North Star Staffing Solutions careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "NorthwesternMutual",
    label: "Northwestern Mutual careers",
  },
  {
    provider: "smartrecruiters",
    boardKey: "SQexpetsLLC",
    label: "Software Quality Experts careers",
  },
  ...unsearchedBoardSources(buildDirectAtsBoards(loadCompanyWatchlist())),
];

function githubSources(): JobSourceAdapter[] {
  return GITHUB_JOB_FEEDS.map((feed) => ({
    id: `github:${feed.boardKey}`,
    source: { provider: "github", boardKey: feed.boardKey, label: feed.label },
    async fetch(http) {
      const url = `https://raw.githubusercontent.com/${feed.repository}/${feed.branch}/${feed.path}`;
      const markdownOrJson = await http.getText(url, {
        headers: {
          Accept: "text/markdown, application/json;q=0.9, */*;q=0.8",
        },
      });
      return parseGitHubSnapshot(feed, markdownOrJson);
    },
  }));
}

/** Create the adapter catalog. Scheduling and source failure isolation belong to #653. */
export function createJobSources(
  options: { directAtsSeedRows?: readonly DirectAtsSeedRow[] } = {},
): JobSourceAdapter[] {
  const sources = [
    ...githubSources(),
    jobrightSource,
    ...COMPANY_JOB_SOURCES,
    ...createDirectAtsSources(
      options.directAtsSeedRows ?? loadCompanyWatchlist(),
    ),
  ];
  const seen = new Set<string>();
  for (const source of sources) {
    if (!source.id.trim()) throw new Error("Job source has an empty ID.");
    if (seen.has(source.id))
      throw new Error(`Duplicate job source ID: ${source.id}`);
    seen.add(source.id);
  }
  return sources;
}
