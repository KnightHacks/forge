import { describe, expect, it } from "vitest";

import {
  jobDateLabel,
  jobDescriptionBlocks,
  jobDescriptionText,
  jobLocationLabels,
} from "~/app/_components/member/career/job-display";
import {
  companiesHref,
  exploreHref,
  exploreSearchInput,
  getCompanyFilters,
  getExploreFilters,
  getPeopleFilters,
  peopleHref,
} from "~/app/_components/member/career/params";

describe("People in Process links", () => {
  it.each([
    { stage: "saved" },
    { stage: "unknown" },
    { stage: ["applied", "saved"] },
  ])(
    "ignores an unavailable stage %j without dropping other filters",
    ({ stage }) => {
      const filters = getPeopleFilters({
        company: " NoMatch ",
        role: "Engineer",
        stage,
        page: "2",
      });
      expect(peopleHref(filters)).toBe(
        "/member/career?tab=people&company=NoMatch&role=Engineer&page=2",
      );
    },
  );

  it("keeps valid fields when a different URL field is malformed", () => {
    const filters = getPeopleFilters({
      company: " ".repeat(3),
      role: "x".repeat(500),
      stage: "applied",
      page: "-1",
    });
    expect(peopleHref(filters)).toBe("/member/career?tab=people&stage=applied");
  });
});

describe("Explore Jobs links", () => {
  it("keeps every filter in the URL, including when a job is opened", () => {
    const href =
      "/member/career?q=engineer&type=internship&company=acorn&company=oak+labs&category=swe&location=FL&posted=week&sort=company&page=2";
    const { searchParams } = new URL(href, "https://blade.test");
    const filters = getExploreFilters({
      ...Object.fromEntries(searchParams),
      company: searchParams.getAll("company"),
    });
    expect(exploreHref(filters)).toBe(href);
    expect(exploreHref(filters, { jobId: "1" })).toBe(`${href}&job=1`);
  });

  it("drops malformed fields without dropping the valid ones", () => {
    const filters = getExploreFilters({
      category: "chef",
      company: ["Bad, Inc.", "acorn", "acorn"],
      location: "ZZ",
      page: "-1",
      q: "x".repeat(500),
      sort: "random",
      type: "new_grad",
    });
    expect(exploreHref(filters)).toBe(
      "/member/career?type=new_grad&company=acorn",
    );
  });

  it.each([
    ["remote", { cityKey: undefined, remoteUs: true, state: undefined }],
    ["FL", { cityKey: undefined, remoteUs: false, state: "FL" }],
    ["12-53000", { cityKey: "12-53000", remoteUs: false, state: undefined }],
  ])("searches %s as one kind of location", (location, expected) => {
    expect(exploreSearchInput(getExploreFilters({ location }))).toMatchObject(
      expected,
    );
  });
});

describe("Explore Companies links", () => {
  it("keeps the search, sort and page, including when a job is opened", () => {
    const href = "/member/career?tab=companies&q=acorn&sort=open_jobs&page=2";
    const { searchParams } = new URL(href, "https://blade.test");
    const filters = getCompanyFilters(Object.fromEntries(searchParams));
    expect(companiesHref(filters)).toBe(href);
    expect(companiesHref(filters, { jobId: "1" })).toBe(`${href}&job=1`);
    expect(companiesHref(getCompanyFilters({ page: "-1", sort: "x" }))).toBe(
      "/member/career?tab=companies",
    );
  });
});

describe("job details from sources", () => {
  it("shows the posted date while filtering by it", () => {
    const job = { firstSeenAt: new Date(), postedAt: null };
    const newest = getExploreFilters({});
    const postedThisWeek = getExploreFilters({ posted: "week" });
    expect(jobDateLabel(job, newest)).toBe("Added today");
    expect(jobDateLabel(job, postedThisWeek)).toBe("Posted date not listed");
  });

  it("lists the location being filtered by first", () => {
    const city = { cityKey: null, cityName: null, kind: "city" as const };
    const locations = [
      { ...city, sourceText: "Atlanta, GA", state: "GA" },
      { ...city, sourceText: "Orlando, FL", state: "FL" },
    ];
    expect(jobLocationLabels(locations, "FL")).toEqual([
      "Orlando, FL",
      "Atlanta, GA",
    ]);
  });

  it.each([
    ["Plain text\n\nwith x < 5", "Plain text\n\nwith x < 5"],
    [
      "<p>Build &amp; ship</p><ul><li>One</li><li><p>Two</p></li></ul>",
      "Build & ship\n• One\n• Two",
    ],
    ["&lt;p&gt;You&amp;rsquo;ll learn&lt;/p&gt;", "You’ll learn"],
    ["<p>Uses Array&lt;T&gt;</p>", "Uses Array<T>"],
  ])("shows a description as readable text", (description, expected) => {
    expect(jobDescriptionText(description)).toBe(expected);
  });

  it("splits text into headings, lists and paragraphs", () => {
    expect(
      jobDescriptionBlocks(
        "We build robots.\n\nWhat you'll do\n• Write code\n• Ship it\n\nPay: $38/hr\n\nApply soon",
      ),
    ).toEqual([
      { kind: "text", text: "We build robots." },
      { kind: "heading", text: "What you'll do" },
      { items: ["Write code", "Ship it"], kind: "list" },
      { kind: "text", text: "Pay: $38/hr" },
      { kind: "text", text: "Apply soon" },
    ]);
  });
});
