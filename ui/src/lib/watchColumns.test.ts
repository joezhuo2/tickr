import { describe, expect, it } from "vitest";
import { earningsSoon, rangePosition } from "./watchColumns";

describe("rangePosition", () => {
  it("places the price within the 52-week range", () => {
    expect(rangePosition(150, 100, 200)).toBe(0.5);
    expect(rangePosition(100, 100, 200)).toBe(0);
    expect(rangePosition(200, 100, 200)).toBe(1);
  });
  it("clamps prices outside the range", () => {
    expect(rangePosition(250, 100, 200)).toBe(1);
    expect(rangePosition(50, 100, 200)).toBe(0);
  });
  it("returns null without a usable range", () => {
    expect(rangePosition(150, null, 200)).toBeNull();
    expect(rangePosition(150, 100, undefined)).toBeNull();
    expect(rangePosition(150, 100, 100)).toBeNull();
    expect(rangePosition(Number.NaN, 100, 200)).toBeNull();
  });
});

describe("earningsSoon", () => {
  it("flags earnings within 14 days", () => {
    expect(earningsSoon(0)).toBe(true);
    expect(earningsSoon(14)).toBe(true);
    expect(earningsSoon(15)).toBe(false);
    expect(earningsSoon(null)).toBe(false);
  });
});
