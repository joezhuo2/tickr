import { describe, expect, it } from "vitest";
import { adjustCandles, canAdjust, cleanDividends } from "./adjust";
import type { Candle } from "../types";

const bar = (t: number, c: number): Candle => ({ t, o: c, h: c + 1, l: c - 1, c, v: 100 });

describe("dividend-adjusted candles", () => {
  const candles = [bar(1, 100), bar(2, 100), bar(3, 98), bar(4, 50), bar(5, 49)];

  it("scales every bar before each ex-date by one minus the dividend over the prior close", () => {
    const out = adjustCandles(candles, [{ t: 3, amount: 2 }, { t: 5, amount: 1 }]);
    const f5 = 1 - 1 / 50;
    const f3 = 1 - 2 / 100;
    expect(out[4]).toBe(candles[4]);
    expect(out[3].c).toBeCloseTo(50 * f5);
    expect(out[2].c).toBeCloseTo(98 * f5);
    expect(out[1].c).toBeCloseTo(100 * f5 * f3);
    expect(out[0].h).toBeCloseTo(101 * f5 * f3);
    expect(out[0].v).toBe(100);
  });

  it("ignores dividends outside the loaded bars and duplicates", () => {
    expect(adjustCandles(candles, [{ t: 0, amount: 5 }, { t: 9, amount: 5 }])).toBe(candles);
    const once = adjustCandles(candles, [{ t: 3, amount: 2 }]);
    expect(adjustCandles(candles, [{ t: 3, amount: 2 }, { t: 3, amount: 2 }])).toEqual(once);
    expect(adjustCandles([], [{ t: 3, amount: 2 }])).toEqual([]);
  });

  it("skips a dividend at least as large as the prior close", () => {
    expect(adjustCandles(candles, [{ t: 3, amount: 100 }])).toEqual(candles);
  });

  it("cleans dividend payloads and knows which charts can adjust", () => {
    expect(cleanDividends([{ t: 1, amount: 0.5 }, { t: "x", amount: 1 }, { t: 2, amount: -1 }, null])).toEqual([{ t: 1, amount: 0.5 }]);
    expect(cleanDividends("nope")).toEqual([]);
    expect(canAdjust("yahoo", "AAPL")).toBe(true);
    expect(canAdjust("yahoo", "NVDA/SPY")).toBe(false);
    expect(canAdjust("alpaca", "AAPL")).toBe(false);
    expect(canAdjust("import", "AAPL")).toBe(false);
  });
});
