import { describe, expect, it } from "vitest";
import { colorScale, parseCountries, parseLatest, TILES } from "./macro";

describe("macro", () => {
  it("has a tile per country with no overlaps", () => {
    const n = Object.keys(TILES).length;
    expect(n).toBeGreaterThanOrEqual(170);
    expect(n).toBeLessThanOrEqual(190);
    expect(new Set(Object.values(TILES).map(([c, r]) => `${c},${r}`)).size).toBe(n);
    expect(Object.values(TILES).every(([c, r]) => Number.isInteger(c) && Number.isInteger(r))).toBe(true);
  });

  it("drops aggregates and empty values", () => {
    const countries = parseCountries([{}, [{ id: "WLD", region: { id: "NA", value: "Aggregates" } }, { id: "CAN", region: { id: "NAC", value: "North America " } }, { id: "FRA", region: { id: "ECS", value: "Europe & Central Asia" } }]]);
    expect([...countries]).toEqual([["CAN", "North America"], ["FRA", "Europe & Central Asia"]]);
    const latest = [{}, [
      { countryiso3code: "WLD", country: { value: "World" }, date: "2024", value: 2.8 },
      { countryiso3code: "CAN", country: { value: "Canada" }, date: "2024", value: 1.5 },
      { countryiso3code: "FRA", country: { value: "France" }, date: "2023", value: null },
      { countryiso3code: "", country: { value: "Euro area" }, date: "2024", value: 0.9 },
    ]];
    expect(parseLatest(latest, countries)).toEqual([{ iso3: "CAN", name: "Canada", year: 2024, value: 1.5 }]);
    expect(parseLatest(latest, null).map((r) => r.iso3)).toEqual(["CAN"]);
    expect(() => parseLatest([{ message: [{ value: "Invalid format" }] }], null)).toThrow("World Bank: Invalid format");
  });

  it("colours diverging around zero and sequential by rank", () => {
    const d = colorScale([-4, -1, 0, 2, 6], true);
    expect(d.color(0)).toBe("var(--surface)");
    expect(d.color(3)).toContain("--up");
    expect(d.color(-3)).toContain("--down");
    const s = colorScale([10, 1000, 100], false);
    expect([s.lo, s.hi]).toEqual([10, 1000]);
    expect(s.color(10)).toContain("8%");
    expect(s.color(1000)).toContain("80%");
  });
});
