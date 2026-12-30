import type { JobSourceCatalogEntry } from "@forge/api/job-board.server";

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
export const RETIRED_JOB_SOURCES: readonly JobSourceCatalogEntry[] = [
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
