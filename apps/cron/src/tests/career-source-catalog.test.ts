import { describe, expect, it } from "vitest";

import {
  loadCompanyWatchlist,
  parseCompanyWatchlistCsv,
} from "../career-sources/catalog";
import { buildDirectAtsBoards } from "../career-sources/direct-ats";
import {
  createJobSources,
  RETIRED_JOB_SOURCES,
} from "../career-sources/registry";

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

  it("drops the watchlist's priority emoji from company names", () => {
    const labels = buildDirectAtsBoards(loadCompanyWatchlist()).map(
      (board) => board.companyLabel,
    );
    expect(labels).toEqual(expect.arrayContaining(["Palantir", "Notion"]));
    expect(labels.filter((label) => label.includes("🔥"))).toEqual([]);
  });

  it("retires the first-page key of every searched board", () => {
    const searched = createJobSources().filter(({ source }) =>
      source.boardKey.startsWith("student-search:"),
    );
    expect(new Set(searched.map(({ source }) => source.provider))).toEqual(
      new Set(["amazon", "oracle"]),
    );
    // Other boards retire for their own reasons, so this list can hold more.
    expect(
      RETIRED_JOB_SOURCES.map(
        ({ boardKey, provider }) => `${provider} student-search:${boardKey}`,
      ),
    ).toEqual(
      expect.arrayContaining(
        searched.map(({ source }) => `${source.provider} ${source.boardKey}`),
      ),
    );
  });

  it("loads 595 unique supported boards into the default registry", () => {
    const watchlist = loadCompanyWatchlist();
    const boards = buildDirectAtsBoards(watchlist);
    const sources = createJobSources();

    expect(watchlist).toHaveLength(831);
    expect(boards).toHaveLength(595);
    expect(
      sources.filter((source) => source.id.startsWith("direct-")),
    ).toHaveLength(595);
    expect(boards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "greenhouse",
          token: "ageoflearninginc",
        }),
        expect.objectContaining({ provider: "ashby", token: "Citizen Health" }),
      ]),
    );
    expect(
      boards.some(
        (board) => board.token === "aofl" || board.provider === "bytedance",
      ),
    ).toBe(false);
  });
});
