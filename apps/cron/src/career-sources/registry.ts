import type { DirectAtsSeedRow } from "./direct-ats";
import type { JobSourceAdapter } from "./types";
import { loadCompanyWatchlist } from "./catalog";
import { COMPANY_JOB_SOURCES } from "./companies";
import { createDirectAtsSources } from "./direct-ats";
import { GITHUB_JOB_FEEDS, parseGitHubJobFeed } from "./github-feeds";
import { jobrightSource } from "./jobright";
import { makeSnapshot } from "./mapping";

function githubSources(): JobSourceAdapter[] {
  return GITHUB_JOB_FEEDS.map((feed) => ({
    id: `github:${feed.boardKey}`,
    async fetch(http) {
      const url = `https://raw.githubusercontent.com/${feed.repository}/${feed.branch}/${feed.path}`;
      const markdownOrJson = await http.getText(url, {
        headers: {
          Accept: "text/markdown, application/json;q=0.9, */*;q=0.8",
        },
      });
      return makeSnapshot(
        { provider: "github", boardKey: feed.boardKey, label: feed.label },
        parseGitHubJobFeed(feed, markdownOrJson),
        "full",
      );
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
