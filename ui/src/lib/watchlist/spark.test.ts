import { describe, expect, it } from "vitest";
import { daySummary, sparkPoints } from "./spark";
import type { Chart } from "../types";

const chart = (price: number, closes: number[]): Chart => ({
  source: "yahoo",
  meta: { symbol: "AAPL", name: "Apple", exchange: "NMS", currency: "USD", price, prev_close: 1, gmtoffset: 0, periods: null },
  range: "1mo",
  interval: "1d",
  candles: closes.map((c, i) => ({ t: i, o: c, h: c, l: c, c, v: 0 })),
  dividends: [],
  splits: [],
});

describe("spark", () => {
  it("measures the change from the previous daily close, not the range start", () => {
    const s = daySummary(chart(110, [90, 100, 109]));
    expect(s.price).toBe(110);
    expect(s.change).toBe(10);
    expect(s.pct).toBeCloseTo(10);
    expect(s.closes).toEqual([90, 100, 109]);
  });

  it("falls back to the last close and has no change with one candle", () => {
    const s = daySummary(chart(0, [50]));
    expect(s.price).toBe(50);
    expect(s.change).toBeNull();
    expect(s.pct).toBeNull();
    expect(() => daySummary(chart(0, []))).toThrow("No prices for AAPL");
  });

  it("scales points into the box, highest at the top", () => {
    expect(sparkPoints([1], 100, 20)).toBe("");
    expect(sparkPoints([1, 3], 100, 20)).toBe("2.0,18.0 98.0,2.0");
    expect(sparkPoints([5, 5, 5], 10, 10, 0)).toBe("0.0,10.0 5.0,10.0 10.0,10.0");
  });
});
