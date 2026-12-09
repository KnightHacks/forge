import { describe, expect, it } from "vitest";

import { planAlumniRoles } from "../crons/alumni-assign";

const now = new Date("2026-12-08T13:00:00.000Z");
const ALUM = "111111111111111111";
const CURRENT = "222222222222222222";
const CONFIRMED = "333333333333333333";

function row(
  discordUserId: string,
  gradDate: string,
  alumniConfirmedAt: Date | null = null,
) {
  return { alumniConfirmedAt, discordUserId, gradDate };
}

describe("planAlumniRoles", () => {
  it.each([
    ["a graduated member", row(ALUM, "2026-05-02"), true],
    ["a current student", row(CURRENT, "2028-05-01"), false],
    ["a student graduating today", row(CURRENT, "2026-12-08"), false],
    [
      "a confirmed alumnus",
      row(CONFIRMED, "2028-05-01", new Date("2026-05-03T00:00:00.000Z")),
      true,
    ],
  ])("decides %s", (_label, input, expected) => {
    expect(planAlumniRoles([input], now).get(input.discordUserId)).toBe(
      expected,
    );
  });

  it("keeps the role when any row for the account has graduated", () => {
    const plan = planAlumniRoles(
      [row(ALUM, "2026-05-02"), row(ALUM, "2028-05-01")],
      now,
    );

    expect(plan.get(ALUM)).toBe(true);
  });

  it("ignores ids that are not Discord snowflakes", () => {
    const plan = planAlumniRoles([row("not-an-id", "2026-05-02")], now);

    expect(plan.size).toBe(0);
  });
});
