import { describe, expect, it } from "vitest";
import { trailingReturns } from "./performance";
import type { Candle } from "./types";

const bar = (y: number, m: number, d: number, c: number): Candle => ({ t: Date.UTC(y, m, d, 14, 30) / 1000, o: c, h: c, l: c, c, v: 0 });
const clock = { gmtoffset: -18000 };

describe("trailingReturns", () => {
  const daily = [
    bar(2023, 2, 1, 50),
    bar(2023, 2, 15, 80),
    bar(2023, 11, 29, 100),
    bar(2024, 1, 15, 110),
    bar(2024, 2, 8, 120),
    bar(2024, 2, 15, 132),
  ];

  it("measures each period from the last close on or before its start", () => {
    const r = trailingReturns(daily, clock);
    expect(r["1W"]).toBeCloseTo(10);
    expect(r["1M"]).toBeCloseTo(20);
    expect(r.YTD).toBeCloseTo(32);
    expect(r["1Y"]).toBeCloseTo(65);
  });

  it("uses the live price when given", () => {
    expect(trailingReturns(daily, clock, 150).YTD).toBeCloseTo(50);
  });

  it("returns null when history is too short", () => {
    const r = trailingReturns(daily.slice(3), clock);
    expect(r["1W"]).toBeCloseTo(10);
    expect(r["1M"]).toBeCloseTo(20);
    expect(r.YTD).toBeNull();
    expect(r["1Y"]).toBeNull();
    expect(trailingReturns([], clock)["1W"]).toBeNull();
  });

  it("clamps month ends", () => {
    const r = trailingReturns([bar(2024, 1, 29, 100), bar(2024, 2, 31, 90)], clock);
    expect(r["1M"]).toBeCloseTo(-10);
  });
});
