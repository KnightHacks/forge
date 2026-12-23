import { describe, expect, it, vi } from "vitest";

import type { DirectAtsBoard } from "../career-sources/direct-ats";
import type { JobSourceHttp } from "../career-sources/types";
import { COMPANY_JOB_SOURCES } from "../career-sources/companies";
import { createDirectAtsSource } from "../career-sources/direct-ats";
import {
  GITHUB_JOB_FEEDS,
  parseGitHubJobFeed,
} from "../career-sources/github-feeds";
import { createJobSourceHttp } from "../career-sources/http";

function mockHttp(overrides: Partial<JobSourceHttp> = {}): JobSourceHttp {
  return {
    getText: vi.fn(() => Promise.resolve("")),
    getJson: vi.fn(() => Promise.resolve({})),
    postJson: vi.fn(() => Promise.resolve({})),
    ...overrides,
  };
}

function board(
  provider: DirectAtsBoard["provider"],
  token = "acme",
): DirectAtsBoard {
  return {
    provider,
    token,
    companyLabel: "Acme",
    careersUrl: "https://careers.example/acme",
  };
}

function microsoftPosition(id: string, postedTs: number) {
  return {
    atsJobId: id,
    title: `Engineer ${id}`,
    positionUrl: `https://jobs.example/${id}`,
    postedTs,
  };
}

function brokenBodyResponse() {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("partial"));
        controller.error(new TypeError("terminated"));
      },
    }),
  );
}

describe("CodeRabbit source adapter regressions", () => {
  it("preserves structured location fields", async () => {
    const smartRecruiters = createDirectAtsSource(board("smartrecruiters"));
    const snapshot = await smartRecruiters.fetch(
      mockHttp({
        getJson: vi.fn(() =>
          Promise.resolve({
            content: [
              {
                id: "sr-location",
                name: "Engineer",
                postingUrl: "https://jobs.example/sr-location",
                location: {
                  city: "San Francisco",
                  region: "CA",
                  country: "US",
                },
              },
            ],
          }),
        ),
      }),
    );
    expect(snapshot.listings[0]?.locationTexts).toEqual([
      "San Francisco, CA, US",
    ]);
  });

  it("reads Lever locations from categories", async () => {
    const source = createDirectAtsSource(board("lever"));
    const snapshot = await source.fetch(
      mockHttp({
        getJson: vi.fn(() =>
          Promise.resolve([
            {
              id: "lever-locations",
              text: "Engineer",
              hostedUrl: "https://jobs.example/lever-locations",
              categories: { allLocations: ["Austin, TX", "Remote"] },
            },
          ]),
        ),
      }),
    );
    expect(snapshot.listings[0]?.locationTexts).toEqual([
      "Austin, TX",
      "Remote",
    ]);
  });

  it("reads Workday locationsText", async () => {
    const source = createDirectAtsSource(
      board(
        "workday",
        JSON.stringify({
          host: "acme.wd5.myworkdayjobs.com",
          tenant: "acme",
          site: "Campus",
        }),
      ),
    );
    const snapshot = await source.fetch(
      mockHttp({
        postJson: vi.fn(() =>
          Promise.resolve({
            jobPostings: [
              {
                id: "wd-location",
                title: "Engineer",
                externalPath: "/job/1",
                locationsText: "Madison, WI",
              },
            ],
          }),
        ),
      }),
    );
    expect(snapshot.listings[0]?.locationTexts).toEqual(["Madison, WI"]);
  });

  it("resolves SmartRecruiters API refs to a candidate posting URL", async () => {
    const ref =
      "https://api.smartrecruiters.com/v1/companies/acme/postings/sr-1";
    const getJson = vi
      .fn<JobSourceHttp["getJson"]>()
      .mockResolvedValueOnce({
        content: [
          {
            id: "sr-1",
            name: "Engineer",
            ref,
            releasedDate: "2026-12-18T21:57:00.923Z",
          },
          { id: "sr-bad", name: "Engineer" },
        ],
      })
      .mockResolvedValueOnce({
        id: "sr-1",
        postingUrl: "https://jobs.smartrecruiters.com/acme/743999/sr-1",
        releasedDate: "unknown",
      });
    const snapshot = await createDirectAtsSource(
      board("smartrecruiters"),
    ).fetch(mockHttp({ getJson }));

    expect(getJson).toHaveBeenCalledWith(ref, {
      headers: { Accept: "application/json" },
    });
    expect(snapshot.listings[0]?.applyUrl).toBe(
      "https://jobs.smartrecruiters.com/acme/743999/sr-1",
    );
    expect(snapshot.listings[0]?.postedAt).toEqual(
      new Date("2026-12-18T21:57:00.923Z"),
    );
    expect(snapshot.skippedRows).toEqual({ invalid_listing: 1 });
  });

  it("bounds SmartRecruiters detail requests and skips failed postings", async () => {
    const detailCount = 8;
    let activeDetails = 0;
    let maxActiveDetails = 0;
    const getJson = vi.fn<JobSourceHttp["getJson"]>(async (url) => {
      const requestUrl = String(url);
      if (requestUrl.includes("?limit=100")) {
        return {
          content: Array.from({ length: detailCount }, (_, index) => ({
            id: `sr-${index}`,
            name: `Engineer ${index}`,
            ref: `https://api.smartrecruiters.com/v1/companies/acme/postings/sr-${index}`,
          })),
        };
      }

      activeDetails += 1;
      maxActiveDetails = Math.max(maxActiveDetails, activeDetails);
      try {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (requestUrl.endsWith("/sr-0")) {
          throw new Error("HTTP 429");
        }
        return {
          postingUrl: `https://jobs.smartrecruiters.com/acme/${requestUrl.split("/").at(-1)}`,
        };
      } finally {
        activeDetails -= 1;
      }
    });

    const snapshot = await createDirectAtsSource(
      board("smartrecruiters"),
    ).fetch(mockHttp({ getJson }));

    expect(snapshot.listings).toHaveLength(detailCount - 1);
    expect(snapshot.listings.map(({ externalId }) => externalId)).not.toContain(
      "sr-0",
    );
    expect(maxActiveDetails).toBeGreaterThan(1);
    expect(maxActiveDetails).toBeLessThanOrEqual(5);
  });

  it("constructs an Oracle candidate URL when the API omits it", async () => {
    const source = createDirectAtsSource(
      board(
        "oracle",
        JSON.stringify({
          host: "acme.fa.oraclecloud.com",
          site: "CitcoCareerSite",
        }),
      ),
    );
    const snapshot = await source.fetch(
      mockHttp({
        getJson: vi.fn(() =>
          Promise.resolve({
            items: [
              {
                requisitionList: [
                  { Id: "19047", Title: "Engineer", PrimaryLocation: "Remote" },
                ],
              },
            ],
          }),
        ),
      }),
    );
    expect(snapshot.listings[0]?.applyUrl).toBe(
      "https://acme.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CitcoCareerSite/job/19047",
    );
  });

  it("groups Rippling's per-location postings under one job id", async () => {
    const source = createDirectAtsSource(board("rippling"));
    const snapshot = await source.fetch(
      mockHttp({
        getJson: vi.fn(() =>
          Promise.resolve([
            {
              uuid: "rippling-1",
              name: "Engineer",
              url: "https://ats.rippling.com/rippling/jobs/rippling-1",
              workLocation: { label: "San Francisco, CA" },
            },
            {
              uuid: "rippling-1",
              name: "Engineer",
              url: "https://ats.rippling.com/rippling/jobs/rippling-1",
              workLocation: { label: "New York, NY" },
            },
          ]),
        ),
      }),
    );
    expect(snapshot.listings).toHaveLength(1);
    expect(snapshot.listings[0]?.externalId).toBe("rippling-1");
    expect(snapshot.listings[0]?.locationTexts).toEqual([
      "San Francisco, CA",
      "New York, NY",
    ]);
  });

  it("rejects the Optiver listing root and reads the card's location paragraph", async () => {
    const source = createDirectAtsSource(
      board("optiver", "https://www.optiver.com/join-us/jobs/"),
    );
    const snapshot = await source.fetch(
      mockHttp({
        getText: vi.fn(() =>
          Promise.resolve(
            '<div class="group"><a href="/join-us/jobs/">All jobs</a><a href="/join-us/jobs/expressions-of-interest">Expressions of Interest</a><p>Shanghai, China · Hybrid</p></div>',
          ),
        ),
      }),
    );
    expect(snapshot.listings).toHaveLength(1);
    expect(snapshot.listings[0]?.title).toBe("Expressions of Interest");
    expect(snapshot.listings[0]?.locationTexts).toEqual([
      "Shanghai, China · Hybrid",
    ]);
  });
});

describe("GitHub adapter review regressions", () => {
  it("keeps GitHub links after the role when there is no location column", () => {
    const feed = GITHUB_JOB_FEEDS.find((entry) => entry.format === "markdown");
    if (!feed) throw new Error("Missing Markdown feed fixture.");
    const [listing] = parseGitHubJobFeed(
      feed,
      [
        "| Company | Role | Application |",
        "| --- | --- | --- |",
        "| [Acme](https://acme.example) | [Software Engineer](https://jobs.example/role) | |",
      ].join("\n"),
    );
    expect(listing?.applyUrl).toBe("https://jobs.example/role");
  });

  it("preserves title text surrounding a Markdown anchor", () => {
    const feed = GITHUB_JOB_FEEDS.find((entry) => entry.format === "markdown");
    if (!feed) throw new Error("Missing Markdown feed fixture.");
    const [listing] = parseGitHubJobFeed(
      feed,
      [
        "| Company | Role | Application |",
        "| --- | --- | --- |",
        "| Acme | Software Engineer [role](https://jobs.example/role) | |",
      ].join("\n"),
    );
    expect(listing?.title).toBe("Software Engineer role");
    expect(listing?.applyUrl).toBe("https://jobs.example/role");
  });
});

describe("company API review regressions", () => {
  it("preserves IBM's hit-level identifier when unwrapping the source", async () => {
    const ibm = COMPANY_JOB_SOURCES.find(
      (source) => source.id === "company-api:ibm",
    );
    if (!ibm) throw new Error("Missing IBM source fixture.");
    const snapshot = await ibm.fetch(
      mockHttp({
        postJson: vi.fn(() =>
          Promise.resolve({
            hits: {
              total: 1,
              hits: [
                {
                  _id: "ibm-top-level-id",
                  _source: {
                    title: "Engineer",
                    url: "https://jobs.example/ibm-1",
                  },
                },
              ],
            },
          }),
        ),
      }),
    );
    expect(snapshot.listings[0]?.externalId).toBe("ibm-top-level-id");
    expect(snapshot.listings[0]?.sourceData).toMatchObject({
      _id: "ibm-top-level-id",
    });
  });

  it("pages Microsoft by actual response length and parses seconds timestamps", async () => {
    const microsoft = COMPANY_JOB_SOURCES.find(
      (source) => source.id === "company-api:microsoft",
    );
    if (!microsoft) throw new Error("Missing Microsoft source fixture.");
    const postedTs = 1_700_000_000;
    const pages = [
      Array.from({ length: 10 }, (_, index) =>
        microsoftPosition(`ms-${index}`, postedTs),
      ),
      Array.from({ length: 10 }, (_, index) =>
        microsoftPosition(`ms-${index + 10}`, postedTs),
      ),
      Array.from({ length: 5 }, (_, index) =>
        microsoftPosition(`ms-${index + 20}`, postedTs),
      ),
      [],
    ];
    const getJson = vi.fn<JobSourceHttp["getJson"]>(() => {
      const positions = pages.shift() ?? [];
      return Promise.resolve({
        data: { count: positions.length === 0 ? 0 : 25, positions },
      });
    });
    const snapshot = await microsoft.fetch(mockHttp({ getJson }));

    expect(snapshot.listings).toHaveLength(25);
    expect(snapshot.listings[0]?.postedAt?.getTime()).toBe(postedTs * 1_000);
    expect(
      getJson.mock.calls.map(([url]) =>
        new URL(String(url)).searchParams.get("start"),
      ),
    ).toEqual(["0", "10", "20", "0"]);
  });

  it("converts NVIDIA seconds before checking the rolling cutoff", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T12:00:00.000Z"));
    try {
      const nvidia = COMPANY_JOB_SOURCES.find(
        (source) => source.id === "company-api:nvidia",
      );
      if (!nvidia) throw new Error("Missing NVIDIA source fixture.");
      const yesterdayNoon = new Date();
      yesterdayNoon.setUTCHours(12, 0, 0, 0);
      yesterdayNoon.setUTCDate(yesterdayNoon.getUTCDate() - 1);
      const timestampSeconds = Math.floor(yesterdayNoon.getTime() / 1_000);
      const makePositions = (start: number, count: number) =>
        Array.from({ length: count }, (_, index) => {
          const id = `nv-${start + index}`;
          return {
            atsJobId: id,
            title: `Engineer ${id}`,
            positionUrl: `https://jobs.example/${id}`,
            postedTs: timestampSeconds,
          };
        });
      const getJson = vi
        .fn()
        .mockResolvedValueOnce({
          status: 200,
          data: { count: 21, positions: makePositions(0, 20) },
        })
        .mockResolvedValueOnce({
          status: 200,
          data: { count: 21, positions: makePositions(20, 1) },
        });
      const snapshot = await nvidia.fetch(mockHttp({ getJson }));

      expect(snapshot.listings).toHaveLength(21);
      expect(snapshot.listings[0]?.postedAt?.getTime()).toBe(
        timestampSeconds * 1_000,
      );
      expect(getJson).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects an empty NVIDIA page before its reported total", async () => {
    const nvidia = COMPANY_JOB_SOURCES.find(
      (source) => source.id === "company-api:nvidia",
    );
    if (!nvidia) throw new Error("Missing NVIDIA source fixture.");
    await expect(
      nvidia.fetch(
        mockHttp({
          getJson: vi.fn(() =>
            Promise.resolve({
              status: 200,
              data: { count: 10, positions: [] },
            }),
          ),
        }),
      ),
    ).rejects.toThrow("empty page before its reported count");
  });
});

describe("career HTTP response-body retries", () => {
  it("retries body transport failures before returning text", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(brokenBodyResponse())
      .mockResolvedValueOnce(new Response("recovered"));
    const http = createJobSourceHttp(fetcher, () => Promise.resolve());

    await expect(http.getText("https://source.example/jobs")).resolves.toBe(
      "recovered",
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("retries body transport failures for POST JSON without retrying invalid JSON", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(brokenBodyResponse())
      .mockResolvedValueOnce(new Response('{"ok":true}'));
    const http = createJobSourceHttp(fetcher, () => Promise.resolve());

    await expect(
      http.postJson("https://source.example/jobs", { query: "intern" }),
    ).resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(2);

    fetcher.mockReset().mockResolvedValue(new Response("not-json"));
    await expect(http.getJson("https://source.example/jobs")).rejects.toThrow(
      SyntaxError,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
