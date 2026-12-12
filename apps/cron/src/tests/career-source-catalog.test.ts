import { describe, expect, it } from "vitest";

import {
  loadCompanyWatchlist,
  parseCompanyWatchlistCsv,
} from "../career-sources/catalog";
import { buildDirectAtsBoards } from "../career-sources/direct-ats";
import { createJobSources } from "../career-sources/registry";

describe("Career source catalog", () => {
  it("parses quoted CSV fields and escaped quotes", () => {
    expect(
      parseCompanyWatchlistCsv(
        'company,careers_url,tier,active,notes\r\n"Acme, Inc.",https://jobs.ashbyhq.com/acme,t2,true,"Says ""hello"""\r\n',
      ),
    ).toEqual([
      {
        company: "Acme, Inc.",
        careersUrl: "https://jobs.ashbyhq.com/acme",
        tier: "t2",
        active: "true",
      },
    ]);
  });

  it("loads 621 unique supported boards into the default registry", () => {
    const watchlist = loadCompanyWatchlist();
    const boards = buildDirectAtsBoards(watchlist);
    const sources = createJobSources();

    expect(watchlist).toHaveLength(831);
    expect(boards).toHaveLength(621);
    expect(
      sources.filter((source) => source.id.startsWith("direct-")),
    ).toHaveLength(621);
  });
});
