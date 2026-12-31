import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "@forge/utils";

import type {
  DirectAtsBoard,
  DirectAtsProvider,
} from "../career-sources/direct-ats";
import type { JobSourceHttp } from "../career-sources/types";
import { COMPANY_JOB_SOURCES } from "../career-sources/companies";
import {
  buildDirectAtsBoards,
  createDirectAtsSource,
} from "../career-sources/direct-ats";
import { createJobSourceHttp } from "../career-sources/http";
import { jobrightSource } from "../career-sources/jobright";

function resolved<T>(value: T) {
  return () => Promise.resolve(value);
}

function rejected(error: Error) {
  return () => Promise.reject(error);
}

function mockHttp(overrides: Partial<JobSourceHttp> = {}): JobSourceHttp {
  return {
    getText: vi.fn(resolved("")),
    getJson: vi.fn(resolved({})),
    postJson: vi.fn(resolved({})),
    ...overrides,
  };
}

function listingRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "job-1",
    title: "Software Engineer Intern",
    url: "https://jobs.example/acme/1",
    location: "Remote - United States",
    ...overrides,
  };
}

function jobrightPage(start: number, count: number) {
  return {
    success: true,
    result: {
      jobList: Array.from({ length: count }, (_, index) => ({
        jobResult: listingRecord({ jobId: `jr-${start + index}` }),
        companyResult: { companyName: "Acme" },
      })),
    },
  };
}

describe("Career Jobright source", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads three pages of 20 and imports a repeated job once", async () => {
    // The second page starts one job early, as when a job is posted mid-poll.
    const postJson = vi
      .fn()
      .mockResolvedValueOnce(jobrightPage(0, 20))
      .mockResolvedValueOnce(jobrightPage(19, 20))
      .mockResolvedValueOnce(jobrightPage(39, 20));

    const snapshot = await jobrightSource.fetch(mockHttp({ postJson }));

    const requests = postJson.mock.calls.map(([url]) => {
      const { searchParams } = new URL(url as string);
      return [searchParams.get("count"), searchParams.get("position")];
    });
    expect(requests).toEqual([
      ["20", "0"],
      ["20", "20"],
      ["20", "40"],
    ]);
    expect(snapshot.listings).toHaveLength(59);
    expect(snapshot.skippedRows).toBeUndefined();
  });

  it("keeps earlier pages and warns when a later page fails", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const postJson = vi
      .fn()
      .mockResolvedValueOnce(jobrightPage(0, 20))
      .mockRejectedValueOnce(new Error("HTTP 400"));
    const getText = vi.fn(resolved(""));

    const snapshot = await jobrightSource.fetch(
      mockHttp({ postJson, getText }),
    );

    expect(snapshot.listings).toHaveLength(20);
    expect(snapshot.skippedRows).toEqual({ page_failed: 1 });
    expect(getText).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/position 20 failed.*HTTP 400/),
    );
  });

  it("maps a visitor window as a rolling inventory", async () => {
    const postJson = vi.fn(
      resolved({
        success: true,
        result: {
          jobList: [
            {
              jobResult: listingRecord({
                jobId: "jr-1",
                publishTime: "2026-12-19 05:06:44",
              }),
              companyResult: { companyName: "Acme" },
            },
          ],
        },
      }),
    );
    const http = mockHttp({
      postJson,
    });

    const snapshot = await jobrightSource.fetch(http);

    expect(snapshot.listings[0]?.track).toBeUndefined();
    expect(snapshot).toMatchObject({
      source: {
        provider: "jobright",
        boardKey: "computer_science_early_career",
      },
      complete: true,
      inventory: "rolling",
      listings: [
        {
          externalId: "jr-1",
          companyLabel: "Acme",
          title: "Software Engineer Intern",
          locationTexts: ["Remote - United States"],
          postedAt: new Date("2026-12-19T05:06:44Z"),
        },
      ],
    });
    expect(postJson).toHaveBeenCalledOnce();
  });

  it("warns, uses the server-rendered fallback and marks its observations degraded", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const card = {
      jobResult: listingRecord({
        jobId: "jr-fallback",
        publishTime: "2026-12-19 05:06:44",
      }),
      companyResult: { companyName: "Acme" },
    };
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
      { props: { pageProps: { jobList: [card] } } },
    )}</script>`;
    const postJson = vi.fn(rejected(new Error("visitor window unavailable")));
    const getText = vi.fn(resolved(html));
    const http = mockHttp({
      postJson,
      getText,
    });

    const snapshot = await jobrightSource.fetch(http);

    expect(snapshot.inventory).toBe("rolling");
    expect(snapshot.listings[0]?.externalId).toBe("jr-fallback");
    expect(snapshot.skippedRows).toEqual({ page_failed: 1 });
    expect(snapshot.listings[0]?.postedAt).toEqual(
      new Date("2026-12-19T05:06:44Z"),
    );
    expect(snapshot.listings[0]?.sourceData).toMatchObject({
      _adapterDegraded: true,
      publishTime: "2026-12-19 05:06:44",
    });
    expect(snapshot.listings[0]?.sourceData).not.toHaveProperty("postedAt");
    expect(getText).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/backup page.*visitor window unavailable/),
    );
  });

  it("counts malformed Jobright cards while retaining valid cards", async () => {
    const http = mockHttp({
      postJson: vi.fn(
        resolved({
          success: true,
          result: {
            jobList: [
              null,
              { jobResult: { title: "Incomplete" } },
              {
                jobResult: listingRecord({ jobId: "jr-valid" }),
                companyResult: { companyName: "Acme" },
              },
            ],
          },
        }),
      ),
    });

    const snapshot = await jobrightSource.fetch(http);

    expect(snapshot.listings).toHaveLength(1);
    expect(snapshot.listings[0]?.externalId).toBe("jr-valid");
    expect(snapshot.skippedRows).toEqual({ non_object: 1, invalid_listing: 1 });
  });

  it("rejects an unusable visitor and fallback response", async () => {
    const http = mockHttp({
      postJson: vi.fn(resolved({ success: true, result: { jobList: [] } })),
      getText: vi.fn(resolved("<html>not a listing</html>")),
    });

    await expect(jobrightSource.fetch(http)).rejects.toThrow(
      "Jobright window and listing fallback both failed",
    );
  });

  it("rejects a card that is missing a required observation field", async () => {
    const http = mockHttp({
      postJson: vi.fn(
        resolved({
          success: true,
          result: {
            jobList: [
              {
                jobResult: { jobId: "no-apply", title: "Intern" },
                companyResult: { companyName: "Acme" },
              },
            ],
          },
        }),
      ),
    });

    await expect(jobrightSource.fetch(http)).rejects.toThrow(
      "none had the required listing fields",
    );
  });
});

describe("Career company API sources", () => {
  function companySource(name: string) {
    const source = COMPANY_JOB_SOURCES.find((candidate) =>
      candidate.id.endsWith(`:${name}`),
    );
    if (!source) throw new Error(`Missing ${name} company source.`);
    return source;
  }

  it("maps IBM hits to a rolling snapshot", async () => {
    const ibm = companySource("ibm");
    const http = mockHttp({
      postJson: vi.fn(
        resolved({
          hits: {
            total: 1,
            hits: [
              {
                _source: {
                  _id: "ibm-1",
                  title: "Software Engineer Intern",
                  url: "/careers/job/ibm-1",
                  field_keyword_05: "Austin, TX",
                  dcdate: "2026-12-09T12:34:56Z",
                },
              },
            ],
          },
        }),
      ),
    });

    const snapshot = await ibm.fetch(http);

    expect(snapshot.inventory).toBe("rolling");
    expect(snapshot.listings[0]).toMatchObject({
      externalId: "ibm-1",
      companyLabel: "IBM",
      applyUrl: "https://www.ibm.com/careers/job/ibm-1",
      locationTexts: ["Austin, TX"],
      postedAt: new Date("2026-12-09T12:34:56Z"),
    });
  });

  it("pages Microsoft seniority searches and resolves relative URLs", async () => {
    const microsoft = companySource("microsoft");
    const getJson = vi.fn();
    getJson
      .mockResolvedValueOnce({
        data: {
          count: 1,
          positions: [
            listingRecord({ id: "ms-intern", positionUrl: "/jobs/1" }),
          ],
        },
      })
      .mockResolvedValueOnce({ data: { count: 0, positions: [] } });
    const http = mockHttp({
      getJson,
    });

    const snapshot = await microsoft.fetch(http);

    expect(snapshot.inventory).toBe("rolling");
    expect(snapshot.listings[0]).toMatchObject({
      externalId: "ms-intern",
      companyLabel: "Microsoft",
      applyUrl: "https://apply.careers.microsoft.com/jobs/1",
    });
    expect(getJson).toHaveBeenCalledTimes(2);
  });

  it("maps NVIDIA postings and validates the response envelope", async () => {
    const nvidia = companySource("nvidia");
    const postedAt = new Date("2026-12-11T12:00:00Z");
    const http = mockHttp({
      getJson: vi.fn(
        resolved({
          status: 200,
          data: {
            count: 1,
            positions: [
              listingRecord({
                atsJobId: "nv-1",
                postedTs: postedAt.getTime(),
                positionUrl: "https://jobs.nvidia.com/job/nv-1",
              }),
            ],
          },
        }),
      ),
    });

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
      const snapshot = await nvidia.fetch(http);
      expect(snapshot.inventory).toBe("rolling");
      expect(snapshot.listings[0]?.externalId).toBe("nv-1");
      expect(snapshot.listings[0]?.postedAt).toEqual(postedAt);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects malformed company API payloads", async () => {
    await expect(companySource("ibm").fetch(mockHttp())).rejects.toThrow(
      "IBM response",
    );
  });

  it("rejects company records missing required observation fields", async () => {
    const ibm = companySource("ibm");
    const http = mockHttp({
      postJson: vi.fn(
        resolved({
          hits: {
            total: 1,
            hits: [{ _source: { _id: "no-apply", title: "Intern" } }],
          },
        }),
      ),
    });

    await expect(ibm.fetch(http)).rejects.toThrow(
      "missing required job fields",
    );
  });
});

const ATS_CASES: {
  provider: DirectAtsProvider;
  token: string;
  payload?: unknown;
  html?: string;
  expectedId: string;
  expectedInventory: "full" | "rolling";
  expectedUrl?: string;
  expectedDate?: string;
}[] = [
  {
    provider: "greenhouse",
    token: "acme",
    payload: {
      jobs: [
        listingRecord({
          id: "gh-1",
          absolute_url: "https://jobs.example/gh-1",
          first_published: "2026-10-28T14:13:13-04:00",
        }),
      ],
    },
    expectedId: "gh-1",
    expectedDate: "2026-10-28T18:13:13.000Z",
    expectedInventory: "full",
  },
  {
    provider: "lever",
    token: "acme",
    payload: [
      {
        ...listingRecord({ id: "lever-1" }),
        text: "Lever Intern",
        hostedUrl: "https://jobs.example/lever-1",
        createdAt: 1_794_314_040_477,
      },
    ],
    expectedId: "lever-1",
    expectedDate: new Date(1_794_314_040_477).toISOString(),
    expectedInventory: "full",
  },
  {
    provider: "ashby",
    token: "acme",
    payload: {
      jobs: [
        listingRecord({
          id: "ashby-1",
          jobUrl: "https://jobs.example/ashby-1",
          publishedAt: "2026-01-20T20:25:20.887+00:00",
        }),
      ],
    },
    expectedId: "ashby-1",
    expectedDate: "2026-01-20T20:25:20.887Z",
    expectedInventory: "full",
  },
  {
    provider: "smartrecruiters",
    token: "acme",
    payload: {
      content: [
        listingRecord({
          id: "sr-1",
          name: "SmartRecruiters Intern",
          postingUrl: "https://jobs.example/sr-1",
          releasedDate: "2026-12-18T21:57:00.923Z",
        }),
      ],
    },
    expectedId: "sr-1",
    expectedDate: "2026-12-18T21:57:00.923Z",
    expectedInventory: "rolling",
    expectedUrl: "https://jobs.example/sr-1",
  },
  {
    provider: "workday",
    token: JSON.stringify({
      host: "acme.wd5.myworkdayjobs.com",
      tenant: "acme",
      site: "Campus",
    }),
    payload: {
      jobPostings: [listingRecord({ id: "wd-1", externalPath: "/job/1" })],
    },
    expectedId: "wd-1",
    expectedInventory: "rolling",
    expectedUrl: "https://acme.wd5.myworkdayjobs.com/Campus/job/1",
  },
  {
    provider: "oracle",
    token: JSON.stringify({ host: "acme.fa.oraclecloud.com", site: "Campus" }),
    payload: {
      items: [
        {
          requisitionList: [
            listingRecord({
              id: "oracle-1",
              ExternalUrl: "https://jobs.example/oracle-1",
              PostedDate: "2026-12-17",
            }),
          ],
        },
      ],
    },
    expectedId: "oracle-1",
    expectedDate: "2026-12-17T00:00:00.000Z",
    expectedInventory: "rolling",
  },
  {
    provider: "bytedance",
    token: "acme",
    payload: { data: { job_post_list: [listingRecord({ id: "byte-1" })] } },
    expectedId: "byte-1",
    expectedInventory: "rolling",
    expectedUrl: "https://joinbytedance.com/search/byte-1",
  },
  {
    provider: "rippling",
    token: "acme",
    payload: [
      {
        uuid: "rippling-1",
        name: "Rippling Intern",
        url: "https://ats.rippling.com/rippling/jobs/rippling-1",
        workLocation: { label: "San Francisco, CA" },
      },
    ],
    expectedId: "rippling-1",
    expectedInventory: "rolling",
  },
  {
    provider: "amazon",
    token: "acme",
    payload: {
      jobs: [
        listingRecord({
          id: "amazon-1",
          job_path: "/en/jobs/amazon-1",
          posted_date: "November  5, 2026",
        }),
      ],
    },
    expectedId: "amazon-1",
    expectedDate: "2026-11-05T00:00:00.000Z",
    expectedInventory: "rolling",
    expectedUrl: "https://www.amazon.jobs/en/jobs/amazon-1",
  },
  {
    provider: "optiver",
    token: "https://optiver.com/working-at-optiver/career-opportunities/",
    html: '<div class="group"><a href="/join-us/jobs/">All jobs</a><a href="/join-us/jobs/software-intern">Software Engineer Intern</a><p>Shanghai, China · Hybrid</p></div>',
    expectedId: "https://optiver.com/join-us/jobs/software-intern",
    expectedInventory: "rolling",
  },
];

describe("Career direct ATS sources", () => {
  it.each(ATS_CASES)(
    "maps $provider into its inventory contract",
    async (testCase) => {
      const board: DirectAtsBoard = {
        provider: testCase.provider,
        token: testCase.token,
        companyLabel: "Acme",
        careersUrl:
          testCase.provider === "optiver"
            ? testCase.token
            : "https://careers.example/acme",
      };
      const http = mockHttp({
        getJson: vi.fn(resolved(testCase.payload)),
        getText: vi.fn(resolved(testCase.html ?? "")),
        postJson: vi.fn(resolved(testCase.payload)),
      });

      const snapshot = await createDirectAtsSource(board).fetch(http);

      expect(snapshot.inventory).toBe(testCase.expectedInventory);
      expect(snapshot.complete).toBe(true);
      expect(snapshot.listings).toHaveLength(1);
      expect(snapshot.listings[0]?.externalId).toBe(testCase.expectedId);
      expect(snapshot.listings[0]?.companyLabel).toBe("Acme");
      expect(snapshot.listings[0]?.postedAt?.toISOString()).toBe(
        testCase.expectedDate,
      );
      if (testCase.expectedUrl) {
        expect(snapshot.listings[0]?.applyUrl).toBe(testCase.expectedUrl);
      }
    },
  );

  it("uses Workday's fetch date for relative ages and omits minimum ages", async () => {
    const board: DirectAtsBoard = {
      provider: "workday",
      token: JSON.stringify({
        host: "acme.wd5.myworkdayjobs.com",
        tenant: "acme",
        site: "Campus",
      }),
      companyLabel: "Acme",
      careersUrl: "https://acme.wd5.myworkdayjobs.com/Campus",
    };
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-02T23:55:00Z"));
    try {
      const ages = [
        "Posted Today",
        "Posted Yesterday",
        "Posted 2 Days Ago",
        "Posted 30+ Days Ago",
      ];
      const postJson = vi.fn(
        resolved({
          jobPostings: ages.map((postedOn, index) =>
            listingRecord({ id: String(index), postedOn }),
          ),
        }),
      );
      const result = await createDirectAtsSource(board).fetch(
        mockHttp({ postJson }),
      );
      expect(result.fetchedAt.toISOString()).toBe("2026-03-02T23:55:00.000Z");
      expect(
        result.listings.map(({ postedAt }) => postedAt?.toISOString()),
      ).toEqual([
        "2026-03-02T00:00:00.000Z",
        "2026-03-01T00:00:00.000Z",
        "2026-02-28T00:00:00.000Z",
        undefined,
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads a relative age in the evening as the club's day", async () => {
    vi.useFakeTimers();
    // 9 PM on March 1 in Orlando is already March 2 in UTC.
    vi.setSystemTime(new Date("2026-03-02T02:00:00Z"));
    try {
      const snapshot = await createDirectAtsSource({
        provider: "workday",
        token: JSON.stringify({
          host: "acme.wd5.myworkdayjobs.com",
          tenant: "acme",
          site: "Campus",
        }),
        companyLabel: "Acme",
        careersUrl: "https://acme.wd5.myworkdayjobs.com/Campus",
      }).fetch(
        mockHttp({
          postJson: vi.fn(
            resolved({
              jobPostings: [listingRecord({ postedOn: "Posted Today" })],
            }),
          ),
        }),
      );
      expect(snapshot.listings[0]?.postedAt).toEqual(new Date("2026-03-01"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("searches Oracle boards for student roles past the first page", async () => {
    const token = JSON.stringify({
      host: "acme.fa.oraclecloud.com",
      site: "Campus",
    });
    const requests: { keyword: string; offset: number }[] = [];
    const getJson = vi.fn((url: string) => {
      const keyword = /keyword=([^,]+)/.exec(url)?.[1] ?? "";
      const offset = Number(/offset=(\d+)/.exec(url)?.[1]);
      requests.push({ keyword, offset });
      expect(url).toContain("limit=200");
      return Promise.resolve({
        items: [
          keyword === "intern"
            ? {
                TotalJobsCount: 201,
                // Oracle can return a short page before the last one.
                requisitionList: [
                  { Id: "1", Title: "Software Intern" },
                  ...(offset > 0 ? [{ Id: "2", Title: "Data Intern" }] : []),
                ],
              }
            : { TotalJobsCount: 0, requisitionList: [] },
        ],
      });
    });
    const source = createDirectAtsSource({
      provider: "oracle",
      token,
      companyLabel: "Acme",
      careersUrl: "https://acme.fa.oraclecloud.com",
    });
    const snapshot = await source.fetch(mockHttp({ getJson }));

    expect(snapshot.listings.map(({ title }) => title)).toEqual([
      "Software Intern",
      "Data Intern",
    ]);
    expect(requests.filter(({ keyword }) => keyword === "intern")).toEqual([
      { keyword: "intern", offset: 0 },
      { keyword: "intern", offset: 200 },
    ]);
    expect(new Set(requests.map(({ keyword }) => keyword))).toEqual(
      new Set([
        "intern",
        "internship",
        "co-op",
        "graduate",
        "entry%20level",
        "early%20career",
      ]),
    );
    // A new key makes the wider first import silent.
    expect(source.source.boardKey).toBe(`student-search:${token}`);
  });

  it("stops a vague search on a huge board", async () => {
    const getJson = vi.fn((url: string) =>
      Promise.resolve({
        hits: 10_000,
        jobs: [
          listingRecord({ id: url, job_path: `/en/jobs/${url.length}/intern` }),
        ],
      }),
    );
    await createDirectAtsSource({
      provider: "amazon",
      token: "amazon",
      companyLabel: "Amazon",
      careersUrl: "https://www.amazon.jobs/",
    }).fetch(mockHttp({ getJson }));
    // Four searches, three pages each.
    expect(getJson).toHaveBeenCalledTimes(12);
    expect(getJson.mock.calls[0]?.[0]).toContain(
      "normalized_country_code%5B%5D=USA",
    );
  });

  it("reads the place names inside Amazon's encoded locations", async () => {
    const snapshot = await createDirectAtsSource({
      provider: "amazon",
      token: "amazon",
      companyLabel: "Amazon",
      careersUrl: "https://www.amazon.jobs/",
    }).fetch(
      mockHttp({
        getJson: vi.fn(
          resolved({
            jobs: [
              listingRecord({
                id: "many",
                job_path: "/en/jobs/1/intern",
                locations: [
                  '{"normalizedLocation":"Seattle, Washington, USA"}',
                  '{"location":"US, CA, San Francisco"}',
                  "not json",
                ],
              }),
              listingRecord({
                id: "one",
                job_path: "/en/jobs/2/intern",
                location: "US, WA, Seattle",
              }),
            ],
          }),
        ),
      }),
    );
    expect(snapshot.listings.map((row) => row.locationTexts)).toEqual([
      ["Seattle, Washington, USA", "US, CA, San Francisco"],
      ["US, WA, Seattle"],
    ]);
  });

  it("keeps Amazon listings with an invalid calendar date or no posting date", async () => {
    const source = createDirectAtsSource({
      provider: "amazon",
      token: "amazon",
      companyLabel: "Amazon",
      careersUrl: "https://www.amazon.jobs/",
    });
    const jobs = [
      listingRecord({
        id: "invalid",
        job_path: "/en/jobs/invalid",
        posted_date: "February 30, 2026",
      }),
      listingRecord({ id: "missing", job_path: "/en/jobs/missing" }),
      listingRecord({
        id: "iso",
        job_path: "/en/jobs/iso",
        posted_date: "2026-11-05",
      }),
    ];
    const snapshot = await source.fetch(
      mockHttp({ getJson: vi.fn(resolved({ jobs })) }),
    );
    expect(
      snapshot.listings.map(({ externalId, postedAt }) => [
        externalId,
        postedAt,
      ]),
    ).toEqual([
      ["invalid", undefined],
      ["missing", undefined],
      ["iso", new Date("2026-11-05T00:00:00Z")],
    ]);
    expect(snapshot.listings[0]?.sourceData).toEqual(jobs[0]);
  });

  it("keeps valid ATS rows and ignores update-only or impossible dates", async () => {
    const board: DirectAtsBoard = {
      provider: "greenhouse",
      token: "acme",
      companyLabel: "Acme",
      careersUrl: "https://job-boards.greenhouse.io/acme",
    };
    const source = createDirectAtsSource(board);
    const result = await source.fetch(
      mockHttp({
        getJson: vi.fn(
          resolved({
            jobs: [
              null,
              {},
              listingRecord({ updated_at: "2026-03-01T00:00:00Z" }),
              listingRecord({
                id: "bad-date",
                first_published: "2026-02-30T01:00:00Z",
              }),
              listingRecord({
                id: "too-old",
                first_published: "1999-12-01T00:00:00Z",
              }),
            ],
          }),
        ),
      }),
    );
    expect(result.listings.map(({ postedAt }) => postedAt)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(result.skippedRows).toEqual({ non_object: 1, invalid_listing: 1 });
    expect(
      (await source.fetch(mockHttp({ getJson: vi.fn(resolved({ jobs: [] })) })))
        .listings,
    ).toEqual([]);
  });

  it("includes Ashby secondary locations and preserves the source payload", async () => {
    const board: DirectAtsBoard = {
      provider: "ashby",
      token: "acme",
      companyLabel: "Acme",
      careersUrl: "https://jobs.ashbyhq.com/acme",
    };
    const ashbyJob = listingRecord({
      id: "ashby-multiple-locations",
      title: "Software Engineer Intern",
      jobUrl: "https://jobs.example/ashby-multiple-locations",
      location: "London, UK",
      secondaryLocations: [
        { location: "San Francisco, CA" },
        { location: "Austin, TX" },
      ],
    });
    const snapshot = await createDirectAtsSource(board).fetch(
      mockHttp({ getJson: vi.fn(resolved({ jobs: [ashbyJob] })) }),
    );

    expect(snapshot.listings[0]?.locationTexts).toEqual([
      "London, UK",
      "San Francisco, CA",
      "Austin, TX",
    ]);
    expect(snapshot.listings[0]?.sourceData).toBe(ashbyJob);
  });

  it("deduplicates supported seed boards and ignores inactive or unsupported rows", () => {
    const boards = buildDirectAtsBoards([
      {
        company: "Acme Careers",
        careersUrl: "https://job-boards.greenhouse.io/acme",
        tier: "t2",
      },
      {
        company: "Acme",
        careersUrl: "https://job-boards.greenhouse.io/acme",
        tier: "t1",
      },
      {
        company: "Inactive",
        careersUrl: "https://jobs.lever.co/inactive",
        active: "false",
      },
      { company: "Unsupported", careersUrl: "https://example.com/jobs" },
    ]);

    expect(boards.filter((board) => board.token === "acme")).toEqual([
      expect.objectContaining({ provider: "greenhouse", companyLabel: "Acme" }),
    ]);
    expect(boards.some((board) => board.token === "inactive")).toBe(false);
  });

  it("rejects a malformed provider payload", async () => {
    const board: DirectAtsBoard = {
      provider: "greenhouse",
      token: "acme",
      companyLabel: "Acme",
      careersUrl: "https://job-boards.greenhouse.io/acme",
    };
    await expect(
      createDirectAtsSource(board).fetch(
        mockHttp({ getJson: vi.fn(resolved({ jobs: "bad" })) }),
      ),
    ).rejects.toThrow("greenhouse payload has no supported job list");
  });

  it("rejects an ATS listing missing a required observation field", async () => {
    const board: DirectAtsBoard = {
      provider: "greenhouse",
      token: "acme",
      companyLabel: "Acme",
      careersUrl: "https://job-boards.greenhouse.io/acme",
    };
    await expect(
      createDirectAtsSource(board).fetch(
        mockHttp({
          getJson: vi.fn(resolved({ jobs: [{ id: "gh-1", title: "Intern" }] })),
        }),
      ),
    ).rejects.toThrow('no usable postings: {"invalid_listing":1}');
  });

  it("logs a failed SmartRecruiters detail request and keeps valid postings", async () => {
    const board: DirectAtsBoard = {
      provider: "smartrecruiters",
      token: "acme",
      companyLabel: "Acme",
      careersUrl: "https://jobs.smartrecruiters.com/acme",
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const getJson = vi
      .fn()
      .mockResolvedValueOnce({
        content: [
          {
            id: "failed-posting",
            ref: "https://api.example/posting/failed",
          },
          listingRecord({
            id: "valid-posting",
            postingUrl: "https://jobs.example/valid-posting",
          }),
        ],
      })
      .mockRejectedValueOnce(new Error("HTTP 429"));

    try {
      const snapshot = await createDirectAtsSource(board).fetch(
        mockHttp({
          getJson,
        }),
      );

      expect(snapshot.listings).toHaveLength(1);
      expect(snapshot.listings[0]?.externalId).toBe("valid-posting");
      expect(snapshot.skippedRows).toEqual({ detail_failed: 1 });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("https://api.example/posting/failed"),
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("Error: HTTP 429"),
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe("Career source HTTP policy", () => {
  it("surfaces exhausted retryable HTTP failures", async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("upstream unavailable", { status: 503 })),
    );
    const wait = vi.fn(resolved(undefined));
    const http = createJobSourceHttp(fetcher, wait);

    await expect(http.getJson("https://source.example/jobs")).rejects.toThrow(
      "HTTP 503",
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it("surfaces an adapter HTTP failure when both Jobright routes fail", async () => {
    const http = mockHttp({
      postJson: vi.fn(rejected(new Error("HTTP 429"))),
      getText: vi.fn(rejected(new Error("HTTP 429"))),
    });

    await expect(jobrightSource.fetch(http)).rejects.toThrow(
      "Jobright window and listing fallback both failed",
    );
  });
});
