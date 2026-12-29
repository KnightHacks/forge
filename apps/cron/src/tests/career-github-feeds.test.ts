import { describe, expect, it, vi } from "vitest";

import {
  fetchAndParseGitHubJobFeed,
  GITHUB_JOB_FEEDS,
  parseGitHubJobFeed,
  parseGitHubSnapshot,
} from "../career-sources/github-feeds";
import { parseHtmlTables } from "../career-sources/parsers/html";
import { createJobSources } from "../career-sources/registry";

const markdownFeed = GITHUB_JOB_FEEDS.find(
  (feed) => feed.boardKey === "simplify_internships",
);
const jsonFeed = GITHUB_JOB_FEEDS.find(
  (feed) => feed.boardKey === "intern_engine",
);
const speedyFeed = GITHUB_JOB_FEEDS.find(
  (feed) => feed.boardKey === "speedy_internships",
);
const applyGuyFeed = GITHUB_JOB_FEEDS.find(
  (feed) => feed.boardKey === "applyguy_internships",
);

if (!markdownFeed || !jsonFeed || !speedyFeed || !applyGuyFeed) {
  throw new Error("Missing GitHub feed fixtures.");
}

describe("Career GitHub job feeds", () => {
  it("uses the snapshot's UTC day for ages and prefers explicit dates", () => {
    const fetchedAt = new Date("2026-03-02T05:00:00Z");
    const result = parseGitHubSnapshot(
      speedyFeed,
      [
        "| Company | Position | Posting | Age | Date Posted |",
        "| --- | --- | --- | --- | --- |",
        "| Acme | Intern | https://jobs.example/1 | 3d | |",
        "| Acme | Intern | https://jobs.example/2 | 1mo | |",
        "| Acme | Intern | https://jobs.example/3 | 3d | 2026-03-01 |",
      ].join("\n"),
      fetchedAt,
    );
    expect(result.fetchedAt).toBe(fetchedAt);
    expect(
      result.listings.map(({ postedAt }) => postedAt?.toISOString()),
    ).toEqual([
      "2026-02-27T00:00:00.000Z",
      "2026-01-31T00:00:00.000Z",
      "2026-03-01T00:00:00.000Z",
    ]);
  });

  it("reads ApplyGuy's posted date field", () => {
    const good = {
      company: "Acme",
      title: "Intern",
      url: "https://jobs.example/1",
      posted: "2026-12-19",
    };
    const result = parseGitHubSnapshot(
      applyGuyFeed,
      JSON.stringify({ jobs: [good] }),
    );
    expect(result.listings[0]?.postedAt).toEqual(new Date("2026-12-19Z"));
  });

  it("uses the same fetch clock in both GitHub fetch entry points", async () => {
    const input = [
      "| Company | Role | Application | Age |",
      "| --- | --- | --- | --- |",
      "| Acme | Intern | https://jobs.example/1 | 3d |",
      "| Open Co | Intern | 🔒 | |",
    ].join("\n");
    const source = createJobSources({ directAtsSeedRows: [] }).find(
      ({ id }) => id === `github:${markdownFeed.boardKey}`,
    );
    if (!source) throw new Error("Missing registered GitHub source.");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-02T04:00:00Z"));
    try {
      const registered = await source.fetch({
        getText: () => Promise.resolve(input),
        getJson: vi.fn(),
        postJson: vi.fn(),
      });
      const standalone = await fetchAndParseGitHubJobFeed(
        markdownFeed,
        vi.fn<typeof fetch>().mockResolvedValue(new Response(input)),
      );
      expect(standalone).toEqual(registered);
      expect(registered.listings[0]?.postedAt).toEqual(new Date("2026-02-27Z"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("serializes each HTML table link in document order", () => {
    expect(
      parseHtmlTables(
        "<table><tr><th>Role</th><th>Application</th></tr>" +
          "<tr><td>Software Engineer <a href='/role'>Apply</a></td>" +
          "<td><a href='/one'>Apply</a> <a href='/two'>Apply</a></td></tr></table>",
      ),
    ).toEqual([
      {
        headers: ["Role", "Application"],
        rows: [
          ["Software Engineer [Apply](/role)", "[Apply](/one) [Apply](/two)"],
        ],
      },
    ]);
  });

  it("preserves line breaks and whitespace around anchor labels", () => {
    expect(
      parseHtmlTables(
        "<table><tr><th>Location</th><th>Role</th></tr>" +
          "<tr><td>Seattle<br>Remote</td>" +
          '<td>Software<a href="https://jobs.example/1"> Engineer </a>Manager</td></tr></table>',
      ),
    ).toEqual([
      {
        headers: ["Location", "Role"],
        rows: [
          [
            "Seattle\nRemote",
            "Software [Engineer](https://jobs.example/1) Manager",
          ],
        ],
      },
    ]);
  });

  it("TC-001 parses Markdown rows into schema-aligned listings", () => {
    const jobs = parseGitHubJobFeed(
      markdownFeed,
      [
        "| Company | Role | Location | Date Posted | Application |",
        "| --- | --- | --- | --- | --- |",
        "| Acme | Software Engineer Intern | Seattle, WA | 2026-10-01 | [Apply](https://jobs.example/acme/1) |",
      ].join("\n"),
    );

    expect(jobs).toEqual([
      {
        applyUrl: "https://jobs.example/acme/1",
        companyLabel: "Acme",
        externalId: "https://jobs.example/acme/1",
        locationTexts: ["Seattle, WA"],
        postedAt: new Date("2026-10-01T00:00:00.000Z"),
        sourceData: {
          Application: "[Apply](https://jobs.example/acme/1)",
          Company: "Acme",
          "Date Posted": "2026-10-01",
          Location: "Seattle, WA",
          Role: "Software Engineer Intern",
        },
        sourceUrl:
          "https://github.com/SimplifyJobs/Summer2027-Internships/blob/dev/README.md",
        title: "Software Engineer Intern",
        track: "internship",
      },
    ]);
  });

  it("TC-002 parses JSON records and preserves source fields", () => {
    const jobs = parseGitHubJobFeed(
      jsonFeed,
      JSON.stringify({
        jobs: [
          {
            company_name: "Acme",
            id: "job-42",
            location: "Remote - United States",
            posted_date: "2026-10-02",
            title: "New Grad Engineer",
            url: "https://jobs.example/acme/42",
            work_type: "Full-time",
          },
        ],
      }),
    );

    expect(jobs).toEqual([
      {
        applyUrl: "https://jobs.example/acme/42",
        companyLabel: "Acme",
        externalId: "job-42",
        locationTexts: ["Remote - United States"],
        postedAt: new Date("2026-10-02T00:00:00.000Z"),
        sourceData: {
          company_name: "Acme",
          id: "job-42",
          location: "Remote - United States",
          posted_date: "2026-10-02",
          title: "New Grad Engineer",
          url: "https://jobs.example/acme/42",
          work_type: "Full-time",
        },
        sourceUrl:
          "https://github.com/zshah101/Automated-List-Of-Summer-2027-and-Fall-2026-Tech-Internships/blob/main/docs/api/jobs.json",
        title: "New Grad Engineer",
        track: "internship",
      },
    ]);
  });

  it("splits HTML line breaks into separate location observations", () => {
    const jobs = parseGitHubJobFeed(
      markdownFeed,
      [
        "| Company | Role | Location | Application |",
        "| --- | --- | --- | --- |",
        "| Acme | Engineer Intern | New York, NY<br>San Francisco, CA<br>Austin, TX | https://jobs.example/1 |",
      ].join("\n"),
    );

    expect(jobs[0]?.locationTexts).toEqual([
      "New York, NY",
      "San Francisco, CA",
      "Austin, TX",
    ]);
  });

  it("skips locked rows without aborting the rest of the feed", () => {
    const jobs = parseGitHubJobFeed(
      markdownFeed,
      [
        "| Company | Role | Location | Application |",
        "| --- | --- | --- | --- |",
        "| Acme | Closed Engineer Intern | Seattle, WA | 🔒 |",
        "| Acme | Open Engineer Intern | Seattle, WA | https://jobs.example/open |",
      ].join("\n"),
    );

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.title).toBe("Open Engineer Intern");

    expect(
      parseGitHubJobFeed(
        markdownFeed,
        [
          "| Company | Role | Location | Application |",
          "| --- | --- | --- | --- |",
          "| Acme | Closed Engineer Intern | Seattle, WA | 🔒 |",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("maps a successful fetch to a complete JobSource snapshot", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          "| Company | Role | Application |\n| --- | --- | --- |\n| Acme | Engineer | https://jobs.example/1 |",
          { status: 200 },
        ),
      );

    const snapshot = await fetchAndParseGitHubJobFeed(markdownFeed, fetcher);

    expect(snapshot).toMatchObject({
      source: {
        provider: "github",
        boardKey: "simplify_internships",
        label: "Simplify internships",
      },
      complete: true,
      inventory: "full",
      listings: [
        {
          companyLabel: "Acme",
          externalId: "https://jobs.example/1",
          track: "internship",
        },
      ],
    });
    expect(snapshot.fetchedAt).toBeInstanceOf(Date);
  });

  it("TC-NEG-001 surfaces HTTP failures", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("upstream unavailable", { status: 502 }));

    await expect(
      fetchAndParseGitHubJobFeed(markdownFeed, fetcher),
    ).rejects.toThrow("HTTP 502");
  });

  it("TC-NEG-001 rejects malformed source payloads", () => {
    expect(() => parseGitHubJobFeed(jsonFeed, "{")).toThrow();
    expect(() => parseGitHubJobFeed(markdownFeed, "not a job table")).toThrow(
      "no supported job table",
    );
  });
});
