import { describe, expect, it } from "vitest";

import {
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
