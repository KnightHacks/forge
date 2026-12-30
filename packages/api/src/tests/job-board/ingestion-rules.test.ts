import { describe, expect, it } from "vitest";

import type { CareerJobListing } from "@forge/validators";
import {
  careerJobListingSchema,
  careerJobSourceSnapshotSchema,
  companyKeySchema,
} from "@forge/validators";

import { findUsCity } from "../../utils/career/us-cities";
import {
  classifyCategory,
  classifySeasons,
  classifyTrack,
} from "../../utils/job-board/classify";
import { prepareListing } from "../../utils/job-board/listing";
import {
  isForeignLocation,
  parseLocation,
} from "../../utils/job-board/locations";
import {
  cleanApplyUrl,
  companyKey,
  identityHash,
  identityKeys,
  preferredApplyUrl,
} from "../../utils/job-board/normalize";

const source = { provider: "github", boardKey: "simplify/internships" };
const SOURCE_KEY = 'source:["github","simplify/internships","row-1"]';

function keysFor(applyUrl: string) {
  return identityKeys({ ...source, applyUrl, externalId: "row-1" });
}

function listing(overrides: Partial<CareerJobListing> = {}): CareerJobListing {
  return {
    externalId: "row-1",
    companyLabel: "Acme, Inc.",
    title: "Software Engineer Intern",
    applyUrl: "https://boards.greenhouse.io/acme/jobs/123",
    locationTexts: ["Orlando, FL"],
    sourceUrl: "https://github.com/simplify/internships",
    sourceData: {},
    ...overrides,
  };
}

describe("job identity", () => {
  it("TC-001 builds ATS keys first, then URL, then source", () => {
    expect(keysFor("https://boards.greenhouse.io/acme/jobs/123")).toEqual([
      "ats:greenhouse:123",
      "url:https://boards.greenhouse.io/acme/jobs/123",
      SOURCE_KEY,
    ]);
    expect(keysFor("https://acme.com/careers?gh_jid=987")[0]).toBe(
      "ats:greenhouse:987",
    );
    expect(keysFor("https://acme.com/careers#/jobs?gh_jid=987")[0]).toBe(
      "ats:greenhouse:987",
    );
    expect(keysFor("https://jobs.lever.co/acme/AB-12")[0]).toBe(
      "ats:lever:ab-12",
    );
    expect(keysFor("https://jobs.ashbyhq.com/acme/Uuid-1")[0]).toBe(
      "ats:ashby:uuid-1",
    );
    expect(
      keysFor(
        "https://nvidia.wd5.myworkdayjobs.com/en-US/External/job/US-CA/Software-Intern_JR1234",
      )[0],
    ).toBe("ats:workday:nvidia:jr1234");
  });

  it.each([
    [
      "ats:amazon:10622146",
      "https://www.amazon.jobs/en/jobs/10622146/software-engineering-intern",
      "https://www.amazon.jobs/jobs/10622146",
    ],
    [
      "ats:icims:careers-acme.icims.com:1234",
      "https://careers-acme.icims.com/jobs/1234/software-intern/job?hub=9",
      "https://careers-acme.icims.com/jobs/1234/job",
    ],
    [
      "ats:oracle:acme.fa.us2.oraclecloud.com:77",
      "https://acme.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/77",
      "https://acme.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en-US/sites/CX/job/77/?keyword=intern",
    ],
    [
      "ats:smartrecruiters:744000168532854",
      "https://jobs.smartrecruiters.com/BoschGroup/744000168532854",
      "https://jobs.smartrecruiters.com/BoschGroup/744000168532854-software-intern?oga=true",
    ],
    [
      "ats:breezy:23a015fea536",
      "https://acme.breezy.hr/p/23a015fea536",
      "https://acme.breezy.hr/p/23a015fea536-software-engineer-intern",
    ],
    [
      "ats:jazzhr:acme.applytojob.com:HHSphZTCc2",
      "https://acme.applytojob.com/apply/HHSphZTCc2",
      "https://acme.applytojob.com/apply/HHSphZTCc2/Junior-Developer",
    ],
    [
      "ats:jobvite:oB4MAfwL",
      "https://jobs.jobvite.com/acme/job/oB4MAfwL",
      "https://jobs.jobvite.com/acme/job/oB4MAfwL?fr=false&nl=1",
    ],
    [
      "ats:uuid:2b2e514b-4709-4897-960d-77909fe33ab8",
      "https://careers.acme.com/en/postings/2b2e514b-4709-4897-960d-77909fe33ab8",
      "https://acme.pinpointhq.com/en/postings/2b2e514b-4709-4897-960d-77909fe33ab8?ats=pinpointhq",
    ],
    [
      "ats:workday:acme:r120836",
      "https://acme.wd3.myworkdayjobs.com/jobs/job/Austin-TX/Intern_R120836",
      "https://acme.wd3.myworkdayjobs.com/en-US/other/job/Austin-TX/Intern_R120836-1",
    ],
  ])("links two addresses of one requisition as %s", (key, first, second) => {
    expect(keysFor(first)[0]).toBe(key);
    expect(keysFor(second)[0]).toBe(key);
  });

  it("keeps the same iCIMS number apart across employers", () => {
    expect(keysFor("https://careers-acme.icims.com/jobs/1234/job")[0]).not.toBe(
      keysFor("https://careers-beta.icims.com/jobs/1234/job")[0],
    );
  });

  it("never uses an aggregator URL as an identity", () => {
    expect(keysFor("https://jobright.ai/jobs/info/abc")).toEqual([SOURCE_KEY]);
  });

  it("never uses a shared careers landing page as an identity", () => {
    for (const landing of [
      "https://acme.com/careers",
      "https://acme.com/careers?year=2026",
      "https://acme.com/careers/2026",
      "https://acme.com/careers/summer-2026",
      "https://acme.wd1.myworkdayjobs.com/en-US/Careers",
      "https://acme.com/jobs?department_id=4",
      "https://acme.com/search?location_id=1234",
    ]) {
      expect(keysFor(landing)).toEqual([SOURCE_KEY]);
    }
    expect(keysFor("https://acme.com/careers?jobId=42")[0]).toBe(
      "url:https://acme.com/careers?jobId=42",
    );
    expect(keysFor("https://acme.com/careers/software-intern-48213")[0]).toBe(
      "url:https://acme.com/careers/software-intern-48213",
    );
    expect(keysFor("https://acme.com/careers#/jobs/42")[0]).toBe(
      "url:https://acme.com/careers#/jobs/42",
    );
  });

  it("only trusts ATS keys on the ATS's own domain and ID format", () => {
    expect(keysFor("https://notgreenhouse.io/acme/jobs/123")).not.toContain(
      "ats:greenhouse:123",
    );
    expect(
      keysFor(
        "https://acme.myworkdayjobs.com.evil.net/en-US/External/job/Intern_JR1234",
      ),
    ).not.toContain("ats:workday:acme:jr1234");
    expect(keysFor("https://boards.greenhouse.io/acme/jobs/search")).toEqual([
      SOURCE_KEY,
    ]);
    expect(keysFor("https://acme.com/careers?gh_jid=abc")).toEqual([
      SOURCE_KEY,
    ]);
  });

  it("TC-036 keeps Workday requisitions apart per employer on shared hosts", () => {
    const posting = (tenant: string) =>
      `https://wd5.myworkdaysite.com/recruiting/${tenant}/External/job/X/Intern_R1`;
    expect(keysFor(posting("acme"))[0]).toBe("ats:workday:acme:r1");
    expect(keysFor(posting("beta"))[0]).toBe("ats:workday:beta:r1");
    // No tenant to tell employers apart, so no Workday key at all.
    expect(
      keysFor("https://wd5.myworkdayjobs.com/en-US/acme/job/X/Intern_R1"),
    ).toEqual([SOURCE_KEY]);
  });

  it("finds posting IDs in real job URLs but not in landing pages", () => {
    for (const posting of [
      "https://apply.workable.com/acme/j/AB12CD34EF",
      "https://acme.bamboohr.com/careers/123",
      "https://acme.com/careers/software-engineer-intern-123",
      "https://acme.taleo.net/careersection/2/jobdetail.ftl?job=12345",
      "https://acme.com/careers#/jobs/42",
      // The real path still counts when a hash route follows it.
      "https://acme.com/jobs/1234#/overview",
      // A hash route's own query can carry the ID.
      "https://acme.com/careers#/jobs?jobId=42",
    ]) {
      expect(keysFor(posting)[0]).toBe(`url:${posting}`);
    }
    expect(keysFor("https://acme.com/jobs/page-2")).toEqual([SOURCE_KEY]);
    expect(keysFor("https://acme.com/careers/2026#/")).toEqual([SOURCE_KEY]);
    // A ZIP code is a shared location page, not a posting ID.
    expect(keysFor("https://acme.com/careers/locations/94105")).toEqual([
      SOURCE_KEY,
    ]);
    // Digits inside a GUID or hex token aren't a posting number on their own.
    expect(
      keysFor(
        "https://acme.com/recruiting/c0a81234-5678-9123-4567-abcdef123456/acme",
      ),
    ).toEqual([SOURCE_KEY]);
    expect(keysFor("https://acme.com/students/abc-1234567-def")[0]).toBe(
      "url:https://acme.com/students/abc-1234567-def",
    );
    expect(keysFor("https://acme.com/students/abc1234567def")).toEqual([
      SOURCE_KEY,
    ]);
  });

  it("keeps source key parts apart when they contain colons", () => {
    const key = (boardKey: string, externalId: string) =>
      identityKeys({
        provider: "github",
        boardKey,
        externalId,
        applyUrl: "https://acme.com/careers",
      }).at(-1);
    expect(key("acme:engineering", "17")).not.toBe(
      key("acme", "engineering:17"),
    );
  });

  it("TC-002 strips tracking params, fragments, and a trailing /apply", () => {
    expect(
      cleanApplyUrl(
        "https://Jobs.Lever.co//acme/ab-12/apply/?utm_source=x&ref=gh&lever-source=y#top",
      ),
    ).toBe("https://jobs.lever.co/acme/ab-12?lever-source=y");
    expect(cleanApplyUrl("https://acme.com/careers#/jobs/42")).toBe(
      "https://acme.com/careers#/jobs/42",
    );
    expect(
      cleanApplyUrl("https://acme.com/careers#/jobs/42/?utm_source=simplify"),
    ).toBe("https://acme.com/careers#/jobs/42");
    // A doubled slash is still a path, not a host, and must not throw.
    expect(cleanApplyUrl("https://acme.com/careers#//jobs/42")).toBe(
      "https://acme.com/careers#/jobs/42",
    );
    // A backslash is read as a slash, so it can't eat the first route segment.
    expect(cleanApplyUrl("https://acme.com/careers#/\\jobs/42")).toBe(
      "https://acme.com/careers#/jobs/42",
    );
    expect(cleanApplyUrl("https://acme.com/careers#//")).toBe(
      "https://acme.com/careers#/",
    );
    expect(cleanApplyUrl("https://acme.com/jobs/42#top")).toBe(
      "https://acme.com/jobs/42",
    );
    expect(cleanApplyUrl("javascript:alert(1)")).toBeNull();
    expect(cleanApplyUrl("https://user:pw@acme.com/job")).toBeNull();
    // A backslash before a bracket once parsed as a host and threw.
    expect(cleanApplyUrl("https://acme.com/careers#/\\[")).toBe(
      "https://acme.com/careers#/[",
    );
  });

  it("prefers an employer link over an aggregator copy", () => {
    const employer = "https://acme.com/jobs/1";
    const aggregator = "https://simplify.jobs/p/1";
    expect(preferredApplyUrl(aggregator, employer)).toBe(employer);
    expect(preferredApplyUrl(employer, aggregator)).toBe(employer);
  });

  it("builds company keys that company filters accept", () => {
    const long = `${"a".repeat(119)} corp`;
    expect(companyKeySchema.safeParse(companyKey(long)).success).toBe(true);
    expect(companyKey("株式会社")).toBe("");
  });

  it("hashes keys as SHA-256 hex of UTF-8", () => {
    expect(identityHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("TC-039 encoded paths", () => {
  it("doesn't read a percent escape as a posting ID", () => {
    // The 20 in %20 is a space, not an ID: two openings sharing this link
    // must keep separate identities.
    expect(keysFor("https://acme.com/jobs/Remote%20Only")).toEqual([
      SOURCE_KEY,
    ]);
    expect(keysFor("https://acme.com/careers#/jobs/Remote%20Only")).toEqual([
      SOURCE_KEY,
    ]);
    // An encoded digit is still a digit.
    expect(keysFor("https://acme.com/jobs/%31234")[0]).toBe(
      "url:https://acme.com/jobs/%31234",
    );
    // A decoded space separates tokens for the 6+ digit rule.
    expect(keysFor("https://acme.com/details/Job%20123456")[0]).toBe(
      "url:https://acme.com/details/Job%20123456",
    );
    // A malformed escape falls back to ignoring escapes instead of throwing.
    expect(keysFor("https://acme.com/jobs/%E0%A4%A")).toEqual([SOURCE_KEY]);
  });

  it("takes the first numeric gh_jid from the URL or its hash route", () => {
    expect(keysFor("https://acme.com/careers?gh_jid=#/jobs?gh_jid=42")[0]).toBe(
      "ats:greenhouse:42",
    );
  });
});

describe("track and category", () => {
  it("TC-003 to TC-005 classifies track from title unless the source sets it", () => {
    expect(classifyTrack("Software Engineer Intern")).toBe("internship");
    expect(classifyTrack("Co-op, Firmware")).toBe("internship");
    expect(classifyTrack("New Grad SWE")).toBe("new_grad");
    expect(classifyTrack("Software Engineer I")).toBe("new_grad");
    expect(classifyTrack("Senior Software Engineer")).toBeNull();
    expect(classifyTrack("Software Engineer")).toBeNull();
    expect(classifyTrack("Senior Software Engineer", "new_grad")).toBe(
      "new_grad",
    );
  });

  it("rejects staff who hire students or run their program", () => {
    for (const title of [
      "Head of Early Career Recruiting",
      "Intern Program Manager (12 month contract)",
      "Internship Coordinator",
      "Early Career Recruiting Lead",
      "University Recruiter, New Grad Hiring",
      "University Recruiter, Intern Programs",
      "Internship Program Manager - Early Careers",
    ]) {
      expect(classifyTrack(title)).toBeNull();
    }
    for (const title of [
      "2027 Program Manager Intern",
      "Intern, Program Manager",
      "AI Intern - Office of CEO & Head of Product",
      "Recruiting Intern - AI & Automation",
      "Campus Recruiting Coordinator Intern",
      "University Recruiter Intern (Summer 2027)",
      "University Recruiter Intern — Summer 2027",
      "Intern, Campus Recruiter",
      "Product Management Leadership Program Intern",
    ]) {
      expect(classifyTrack(title)).toBe("internship");
    }
    expect(classifyTrack("Technical Recruiter - New Grad")).toBe("new_grad");
    expect(classifyTrack("2027 Early Career Technical Program Manager")).toBe(
      "new_grad",
    );
  });

  it("TC-006 classifies role categories like CS Job Poster", () => {
    expect(classifyCategory("Software Engineer Intern")).toBe("swe");
    expect(classifyCategory("Machine Learning Intern")).toBe("data_ai");
    expect(classifyCategory("Product Manager Intern")).toBe("pm");
    expect(classifyCategory("Quantitative Trader Intern")).toBe("quant");
    expect(classifyCategory("UX Design Intern")).toBe("design");
    expect(classifyCategory("Security Analyst Intern")).toBe("it_security");
    expect(classifyCategory("Data Analyst Intern")).toBe("analyst");
    expect(classifyCategory("FPGA Engineer Intern")).toBe("hardware");
    expect(classifyCategory("Software Security Engineer")).toBe("swe");
    expect(
      classifyCategory("Systems Engineer Intern", "Work on FPGA boards"),
    ).toBe("hardware");
    expect(classifyCategory("Summer Intern", "It is a great team")).toBe(
      "other",
    );
  });
});

describe("locations", () => {
  const orlando = findUsCity("Orlando", "FL");
  const seattle = findUsCity("Seattle", "WA");
  const redmond = findUsCity("Redmond", "WA");

  it("TC-007 parses city, state, U.S. remote, and unknown", () => {
    expect(orlando?.key).toBe("12-53000");
    expect(parseLocation("Orlando, FL")).toMatchObject({
      kind: "city",
      cityKey: orlando?.key,
      state: "FL",
    });
    expect(parseLocation("Seattle, Washington, United States")).toMatchObject({
      kind: "city",
      cityKey: seattle?.key,
    });
    expect(parseLocation("United States, Washington, Redmond")).toMatchObject({
      kind: "city",
      cityKey: redmond?.key,
    });
    expect(parseLocation("NYC")).toMatchObject({ kind: "city", state: "NY" });
    expect(parseLocation("Florida")).toMatchObject({
      kind: "state",
      state: "FL",
    });
    expect(parseLocation("Nowhereville, TX")).toMatchObject({
      kind: "state",
      state: "TX",
    });
    expect(parseLocation("Remote - US")).toMatchObject({ kind: "remote_us" });
    expect(parseLocation("Remote - join us")).toMatchObject({
      kind: "unknown",
    });
    expect(parseLocation("Remote")).toMatchObject({
      kind: "unknown",
      sourceText: "Remote",
    });
    expect(parseLocation("constructor")).toMatchObject({ kind: "unknown" });
    expect(parseLocation("Multiple Locations")).toMatchObject({
      kind: "unknown",
    });
  });

  it("TC-008 rejects all-foreign listings and keeps mixed ones", () => {
    expect(
      prepareListing(listing({ locationTexts: ["London, UK"] }), source),
    ).toEqual({
      ok: false,
      reason: "non_us",
    });
    const mixed = prepareListing(
      listing({ locationTexts: ["London, UK / Austin, TX"] }),
      source,
    );
    expect(mixed.ok && mixed.listing.locations).toEqual([
      expect.objectContaining({
        kind: "city",
        state: "TX",
        sourceText: "Austin, TX",
      }),
    ]);
    const separate = prepareListing(
      listing({ locationTexts: ["London, UK", "Austin, TX"] }),
      source,
    );
    expect(separate.ok && separate.listing.locations).toEqual([
      expect.objectContaining({ state: "TX", sourceText: "Austin, TX" }),
    ]);
    expect(parseLocation("Albuquerque, New Mexico")).toMatchObject({
      kind: "city",
    });
  });

  it("reads a bare LA as Los Angeles", () => {
    const losAngeles = findUsCity("Los Angeles", "CA");
    expect(losAngeles).not.toBeNull();
    expect(parseLocation("LA")).toMatchObject({
      kind: "city",
      cityKey: losAngeles?.key,
      state: "CA",
    });
    expect(parseLocation("Louisiana")).toMatchObject({ state: "LA" });
    expect(parseLocation("Baton Rouge, LA")).toMatchObject({ state: "LA" });
  });

  it("rejects foreign places with no country or a misleading code", () => {
    for (const text of [
      "Tokyo",
      "Hybrid Paris",
      "Hong Kong, Hong Kong",
      "PL-Warsaw-Lixa C",
      "FI Tampere",
      "Zürich",
      "São Paulo",
      "Alajuela, Costa Rica",
      "Remote/Europe",
      // North Holland, Germany and Catalonia, not U.S. states.
      "Amsterdam, NH",
      "Berlin, DE",
      "Toronto, CA",
      "Tel Aviv, IL",
      "Bangalore, IN",
      "Barcelona, CT, International (ES)",
    ]) {
      expect(isForeignLocation(text)).toBe(true);
    }
    for (const text of [
      "Dublin, OH",
      // A town the city table lacks.
      "Berlin, CT",
      "New England",
      "Remote - New England",
      "Dublin, Georgia",
      "Amsterdam, NY",
      "Paris, TX",
      "Panama City, FL",
      "1350 Amsterdam Ave",
      "Cambridge",
      "Washington",
    ]) {
      expect(isForeignLocation(text)).toBe(false);
    }
  });

  it("keeps U.S. places that look foreign", () => {
    for (const text of [
      "ON-SITE - Austin, TX",
      "Austin, TX (ON SITE)",
      "London, KY",
      "London, ky",
      "Mexico, MO",
      "Austin, TX or Toronto, ON",
    ]) {
      expect(isForeignLocation(text)).toBe(false);
    }
    for (const text of [
      "Toronto, ON",
      "London, UK",
      "London, England",
      "Remote - Canada",
    ]) {
      expect(isForeignLocation(text)).toBe(true);
    }
  });
});

describe("TC-040 state codes and names need a place slot", () => {
  it("rejects all-caps prose that only looks like a state code", () => {
    for (const text of [
      "REMOTE IN CANADA",
      "HYBRID OR REMOTE - TORONTO",
      "REMOTE - CANADA OK",
      "LONDON, UK - REMOTE ME",
      "Remote in Canada, Washington hours",
      "Tbilisi, Georgia",
      "Tbilisi Georgia",
      "Republic of Georgia",
    ]) {
      expect(isForeignLocation(text)).toBe(true);
      expect(
        prepareListing(listing({ locationTexts: [text] }), source),
      ).toEqual({ ok: false, reason: "non_us" });
    }
  });

  it("keeps state codes and names in a city/state slot", () => {
    // U.S. and in Indiana. (The Census names it "Indianapolis city
    // (balance)", so it resolves to the state, not a city key.)
    expect(isForeignLocation("Indianapolis, IN")).toBe(false);
    expect(parseLocation("Indianapolis, IN")).toMatchObject({ state: "IN" });
    for (const [text, state] of [
      ["Austin TX", "TX"],
      ["New York NY", "NY"],
      ["Winston-Salem NC", "NC"],
      ["Seattle Washington", "WA"],
      ["Santa Fe New Mexico", "NM"],
      ["Atlanta, Georgia", "GA"],
    ] as const) {
      expect(parseLocation(text)).toMatchObject({ kind: "city", state });
    }
    // Census names these consolidated governments, so they resolve to the
    // state; they must not lose it.
    for (const text of [
      "Augusta, Georgia",
      "Athens, Georgia",
      "Macon, Georgia",
    ]) {
      expect(parseLocation(text)).toMatchObject({ state: "GA" });
    }
    expect(parseLocation("Georgia")).toMatchObject({
      kind: "state",
      state: "GA",
    });
  });

  it("tags only the allowed remote shapes as U.S. remote", () => {
    for (const text of [
      "Remote (CA)",
      "Remote, CA",
      "Remote - TX",
      "Remote \u2013 NY",
      "Remote - Georgia",
      "Remote, Georgia",
    ]) {
      expect(parseLocation(text)).toMatchObject({ kind: "remote_us" });
    }
    for (const text of ["CA - Remote", "Remote: CA", "Remote in Texas"]) {
      expect(parseLocation(text)).toMatchObject({ kind: "unknown" });
    }
  });
});

describe("prepared listing", () => {
  it("keeps a bare posted date on its day in club time", () => {
    const posted = (postedAt: Date) => {
      const prepared = prepareListing(listing({ postedAt }), source);
      return prepared.ok ? prepared.listing.postedAt : null;
    };
    for (const day of ["2026-01-15", "2026-07-15"]) {
      const date = posted(new Date(day));
      expect(
        date?.toLocaleDateString("en-CA", { timeZone: "America/New_York" }),
      ).toBe(day);
    }
    const exact = new Date("2026-01-15T03:04:05Z");
    expect(posted(exact)).toEqual(exact);
  });

  it("cleans emoji, hidden characters and list counts", () => {
    const prepared = prepareListing(
      listing({
        companyLabel: "🔥 Palan\u200Btir",
        locationTexts: ["4 locationsManchester, NH", "Bos\u200Bton, MA"],
      }),
      source,
    );
    expect(prepared.ok && prepared.listing).toMatchObject({
      companyLabel: "Palantir",
      companyKey: "palantir",
      locations: [
        { sourceText: "Manchester, NH", state: "NH" },
        { sourceText: "Boston, MA", state: "MA" },
      ],
    });
    const registered = prepareListing(
      listing({ companyLabel: "Geoprobe Systems®" }),
      source,
    );
    expect(registered.ok && registered.listing.companyLabel).toBe(
      "Geoprobe Systems®",
    );
  });

  it("rejects listings that are not student roles", () => {
    expect(
      prepareListing(listing({ title: "Staff Engineer" }), source),
    ).toEqual({
      ok: false,
      reason: "not_student_role",
    });
  });

  it("rejects a company label with nothing to group by", () => {
    expect(
      prepareListing(listing({ companyLabel: "株式会社" }), source),
    ).toEqual({ ok: false, reason: "invalid_listing" });
  });

  it("keeps a listing with no locations", () => {
    const prepared = prepareListing(listing({ locationTexts: [] }), source);
    expect(prepared.ok && prepared.listing.locations).toEqual([]);
  });

  it("normalizes the company key for grouping", () => {
    const prepared = prepareListing(listing(), source);
    expect(prepared.ok && prepared.listing.companyKey).toBe("acme inc");
  });

  it('splits places joined by a lowercase "or"', () => {
    const prepared = prepareListing(
      listing({
        locationTexts: [
          "Austin, TX or Toronto, ON",
          "Salem, OR or Portland, OR",
          "US or Canada (Remote)",
        ],
      }),
      source,
    );
    expect(prepared.ok && prepared.listing.locations).toEqual([
      expect.objectContaining({
        kind: "city",
        state: "TX",
        sourceText: "Austin, TX",
      }),
      expect.objectContaining({
        kind: "city",
        state: "OR",
        sourceText: "Salem, OR",
      }),
      expect.objectContaining({
        kind: "city",
        state: "OR",
        sourceText: "Portland, OR",
      }),
      expect.objectContaining({
        kind: "remote_us",
        sourceText: "US or Canada (Remote)",
      }),
    ]);
  });

  it("rejects dates Postgres can't store or that no feed could carry", () => {
    for (const postedAt of [
      new Date(-8.64e15),
      new Date(8.64e15),
      // A seconds timestamp read as milliseconds lands in January 1970.
      new Date(1_780_000_000),
    ]) {
      expect(
        careerJobListingSchema.safeParse(listing({ postedAt })).success,
      ).toBe(false);
    }
    expect(
      careerJobListingSchema.safeParse(
        listing({ postedAt: new Date("2026-11-01") }),
      ).success,
    ).toBe(true);
  });

  it("truncates a long description without splitting an emoji", () => {
    const parsed = careerJobListingSchema.parse(
      listing({ description: `${"a".repeat(19_999)}\ud83d\ude00 more` }),
    );
    expect(parsed.description).toBe("a".repeat(19_999));
  });

  it("rejects listings Postgres could not store", () => {
    for (const bad of [
      listing({ externalId: "row\u0000" }),
      listing({ companyLabel: "Acme\u0000" }),
      listing({ title: "Intern\u0000" }),
      listing({ description: "About\u0000" }),
      listing({ compensation: "$40\u0000" }),
      listing({ locationTexts: ["Austin\u0000, TX"] }),
      listing({ sourceUrl: "https://github.com/a\u0000b" }),
      listing({ sourceData: { note: "\u0000" } }),
      listing({ sourceData: { ["key\u0000"]: 1 } }),
      listing({ sourceData: { note: "cut emoji \ud83d" } }),
      // Postgres would store U+FFFD, so the next run's ID wouldn't match.
      listing({ externalId: "row-\ud83d" }),
      listing({ locationTexts: ["Austin \ude00, TX"] }),
    ]) {
      expect(careerJobListingSchema.safeParse(bad).success).toBe(false);
    }
    // Escaped text that merely looks like NUL is fine for jsonb.
    expect(
      careerJobListingSchema.safeParse(
        listing({ sourceData: { code: "\\u0000", emoji: "\ud83d\ude00" } }),
      ).success,
    ).toBe(true);
  });

  it("TC-NEG-003 rejects invalid snapshot input", () => {
    const snapshot = {
      source: { ...source, label: "Simplify" },
      fetchedAt: new Date(),
      complete: true,
      inventory: "rolling",
      listings: [listing()],
    };
    expect(careerJobSourceSnapshotSchema.safeParse(snapshot).success).toBe(
      true,
    );
    for (const bad of [
      listing({ applyUrl: "ftp://acme.com/job" }),
      listing({ title: "   " }),
    ]) {
      expect(
        careerJobSourceSnapshotSchema.safeParse({
          ...snapshot,
          listings: [bad],
        }).success,
      ).toBe(false);
    }
  });
});

describe("internship season", () => {
  it.each([
    ["Software Engineer Intern - Summer 2027", ["Summer 2027"]],
    ["Security Co-op (Winter/Spring 2027)", ["Winter 2027", "Spring 2027"]],
    ["2027 Summer Analyst", ["Summer 2027"]],
    ["Fall '26 Data Intern", ["Fall 2026"]],
    ["Autumn Intern", ["Fall"]],
    ["2027 Internship, Summer - Data Science", ["Summer 2027"]],
    ["Cyber Summer Institute - Summer 2027", ["Summer 2027"]],
    ["Spring Boot Developer Intern", []],
    ["Software Intern", []],
  ])("reads %s from the title", (title, seasons) => {
    expect(classifySeasons(title, null)).toEqual(seasons);
  });

  it("trusts a source's terms over the title", () => {
    expect(
      classifySeasons("Intern - Summer 2027", null, [
        { Terms: "Fall 2026, Winter 2027" },
      ]),
    ).toEqual(["Fall 2026", "Winter 2027"]);
  });

  it("ignores a season the source only inferred", () => {
    expect(
      classifySeasons("Intern", null, [
        { season: "Summer 2027", season_inferred: true },
      ]),
    ).toEqual([]);
  });

  it("uses a description only when it names one dated season", () => {
    expect(
      classifySeasons("Intern", "<p>Starts <b>Summer 2027</b>.</p>"),
    ).toEqual(["Summer 2027"]);
    expect(
      classifySeasons("Intern", "Summer 2027 or Fall 2027 start."),
    ).toEqual([]);
    expect(classifySeasons("Intern", "We hire every summer and fall.")).toEqual(
      [],
    );
    expect(
      classifySeasons("Intern", "Join us in 2027 for summer fun."),
    ).toEqual([]);
    expect(
      classifySeasons("Intern", "<b>Spring</b> Boot, Spring 2027."),
    ).toEqual(["Spring 2027"]);
  });
});
