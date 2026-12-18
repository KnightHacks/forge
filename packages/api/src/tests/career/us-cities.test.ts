import { describe, expect, it } from "vitest";

import {
  getUsCity,
  hasUsCity,
  searchUsCities,
} from "../../utils/career/us-cities";

describe("U.S. Census city catalog", () => {
  it("TC-013 finds a city by name with state and stable Census key", () => {
    const results = searchUsCities("Orlando FL", 10);

    expect(results).toContainEqual(
      expect.objectContaining({
        key: "12-53000",
        name: "Orlando",
        state: "FL",
      }),
    );
  });

  it("keeps repeated city names unambiguous", () => {
    const results = searchUsCities("Kansas City", 25);

    expect(new Set(results.map((city) => city.state)).size).toBeGreaterThan(1);
    expect(results.every((city) => city.label.includes(city.state))).toBe(true);
  });

  it.each(["Portland, OR", "portland or"])(
    "ranks the full label %s before the result limit",
    (query) => {
      expect(searchUsCities(query, 1).map((city) => city.key)).toEqual([
        "41-59000",
      ]);
    },
  );

  it("bounds results and rejects unknown keys", () => {
    expect(searchUsCities("a", 7)).toHaveLength(7);
    expect(hasUsCity("12-53000")).toBe(true);
    expect(hasUsCity("99-99999")).toBe(false);
    expect(getUsCity("99-99999")).toBeNull();
  });

  it("distinguishes same-state names in the picker and when resolving a saved key", () => {
    const results = searchUsCities("Burbank, CA", 8);
    const matches = results.filter((city) => city.label === "Burbank, CA");
    expect(matches).toHaveLength(2);
    for (const city of matches) {
      expect(city.distinctLabel).toContain(city.key);
      expect(getUsCity(city.key)?.distinctLabel).toBe(city.distinctLabel);
      expect(searchUsCities(city.distinctLabel ?? "", 1)[0]?.key).toBe(
        city.key,
      );
    }
  });
});
