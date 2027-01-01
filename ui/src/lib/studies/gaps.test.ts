import { describe, expect, it } from "vitest";
import { gapStats } from "./gaps";
import type { Candle } from "../types";

const DAY = 86_400;
const T0 = Date.UTC(2024, 0, 8, 14, 30) / 1000;
const day = (i: number, o: number, h: number, l: number, c: number): Candle => ({ t: T0 + i * DAY, o, h, l, c, v: 0 });
const hour = (i: number, k: number, h: number, l: number): Candle => ({ t: T0 + i * DAY + k * 3600, o: l, h, l, c: h, v: 0 });
const clock = { gmtoffset: -18000 };

const daily = [
  day(0, 100, 101, 99, 100),
  day(1, 102, 103, 99.5, 101),
  day(2, 101.2, 102, 101, 101.5),
  day(3, 99, 100, 98, 99.5),
  day(4, 98, 99.6, 97, 98),
];

describe("gapStats", () => {
  it("counts gaps over the threshold and how many filled the same day", () => {
    const s = gapStats(daily, [], 3600, clock)!;
    expect(s.days).toBe(4);
    expect(s.up).toMatchObject({ count: 1, filled: 1, extent: 100, fillMins: null, timed: 0 });
    expect(s.down.count).toBe(2);
    expect(s.down.filled).toBe(1);
    expect(s.down.extent).toBeCloseTo(70);
    expect(s.intraday).toBe(false);
  });

  it("times the fill from intraday bars when they cover the day", () => {
    const intraday = [hour(1, 0, 103, 101.5), hour(1, 1, 102, 100.5), hour(1, 2, 101, 99.5)];
    const s = gapStats(daily, intraday, 3600, clock)!;
    expect(s.intraday).toBe(true);
    expect(s.up.fillMins).toBe(180);
    expect(s.up.timed).toBe(1);
  });

  it("ignores small gaps and needs two bars", () => {
    expect(gapStats(daily, [], 3600, clock, 5)!.up.count).toBe(0);
    expect(gapStats(daily.slice(0, 1), [], 3600, clock)).toBeNull();
  });
});
