import { describe, expect, it, vi } from "vitest";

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

describe("Career Jobright source", () => {
  it("maps a visitor window as a rolling inventory", async () => {
    const postJson = vi.fn(
      resolved({
        success: true,
        result: {
          jobList: [
            {
              jobResult: listingRecord({ jobId: "jr-1" }),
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
        },
      ],
    });
    expect(postJson).toHaveBeenCalledOnce();
  });

  it("uses the server-rendered fallback and marks its observations degraded", async () => {
    const card = {
      jobResult: listingRecord({ jobId: "jr-fallback" }),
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
    expect(snapshot.listings[0]?.sourceData).toMatchObject({
      _adapterDegraded: true,
    });
    expect(getText).toHaveBeenCalledOnce();
  });

  it("skips malformed Jobright cards while retaining valid cards", async () => {
    const http = mockHttp({
      postJson: vi.fn(
        resolved({
          success: true,
          result: {
            jobList: [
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
    const http = mockHttp({
      getJson: vi.fn(
        resolved({
          status: 200,
          data: {
            count: 1,
            positions: [
              listingRecord({
                atsJobId: "nv-1",
                postedTs: Date.now(),
                positionUrl: "https://jobs.nvidia.com/job/nv-1",
              }),
            ],
          },
        }),
      ),
    });

    const snapshot = await nvidia.fetch(http);

    expect(snapshot.inventory).toBe("rolling");
    expect(snapshot.listings[0]?.externalId).toBe("nv-1");
    expect(snapshot.listings[0]?.postedAt).toBeInstanceOf(Date);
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
}[] = [
  {
    provider: "greenhouse",
    token: "acme",
    payload: {
      jobs: [
        listingRecord({
          id: "gh-1",
          absolute_url: "https://jobs.example/gh-1",
        }),
      ],
    },
    expectedId: "gh-1",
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
      },
    ],
    expectedId: "lever-1",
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
        }),
      ],
    },
    expectedId: "ashby-1",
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
        }),
      ],
    },
    expectedId: "sr-1",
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
            }),
          ],
        },
      ],
    },
    expectedId: "oracle-1",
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
      jobs: [listingRecord({ id: "amazon-1", job_path: "/en/jobs/amazon-1" })],
    },
    expectedId: "amazon-1",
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
      if (testCase.expectedUrl) {
        expect(snapshot.listings[0]?.applyUrl).toBe(testCase.expectedUrl);
      }
    },
  );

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
    ).rejects.toThrow("missing required job fields");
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
