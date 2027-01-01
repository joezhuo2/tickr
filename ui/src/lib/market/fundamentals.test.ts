import { describe, expect, it } from "vitest";
import { fundamentalPoints, fundamentalSeries, stepSeries, ttmEps, type Fundamental } from "./fundamentals";
import type { Earnings } from "../types";

const DAY = 86_400;
const q = (day: number, eps: number | null, revenue: number | null = null): Fundamental => ({ t: day * DAY, eps, revenue });

describe("fundamentalPoints", () => {
  it("merges older quarters and reported history in time order", () => {
    const e: Earnings = {
      symbol: "X",
      currency: "USD",
      upcoming: null,
      history: [{ quarter: "2Q", reported: 200 * DAY, eps_actual: 1.2, eps_estimate: null, surprise_pct: null, revenue: 50, period_end: null }],
      older: [{ date: "1970-04-11", eps_actual: 1, revenue: 40 }],
    };
    expect(fundamentalPoints(e)).toEqual([{ t: 100 * DAY, eps: 1, revenue: 40 }, { t: 200 * DAY, eps: 1.2, revenue: 50 }]);
    expect(fundamentalPoints(null)).toEqual([]);
  });
});

describe("stepSeries", () => {
  it("holds each report's value from its date until the next report", () => {
    expect(stepSeries([5, 10, 15, 20, 25], [{ t: 10, value: 1 }, { t: 18, value: null }, { t: 21, value: 3 }])).toEqual([null, 1, 1, 1, 3]);
    expect(stepSeries([], [{ t: 1, value: 1 }])).toEqual([]);
  });
});

describe("ttmEps", () => {
  it("sums four consecutive quarters and skips gaps or missing EPS", () => {
    const points = [q(0, 1), q(91, 1), q(182, 1), q(273, 2), q(364, null), q(455, 1), q(546, 1), q(637, 1), q(1500, 1)];
    expect(ttmEps(points)).toEqual([{ t: 273 * DAY, value: 5 }]);
    expect(ttmEps([q(0, 1), q(91, 1), q(182, 1)])).toEqual([]);
  });
});

describe("fundamentalSeries", () => {
  it("aligns revenue, EPS and P/E to the bars", () => {
    const points = [q(0, 1, 10), q(91, 1, 11), q(182, 1, 12), q(273, 1, 13), q(364, -10, 14)];
    const candles = [{ t: 100 * DAY, c: 50 }, { t: 300 * DAY, c: 80 }, { t: 400 * DAY, c: 90 }];
    expect(fundamentalSeries(candles, points)).toEqual({
      revenue: [11, 13, 14],
      eps: [1, 1, -10],
      pe: [null, 20, null],
    });
  });
});
