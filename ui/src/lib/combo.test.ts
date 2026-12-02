import { describe, expect, it } from "vitest";
import { combineCandles, combineChart, comboQuote, isCombo, markCombo, parseCombo } from "./combo";
import type { Candle, Chart } from "./types";

const DAY = 86400;
const MON = 1_767_623_400;
const bar = (t: number, o: number, c: number, h = Math.max(o, c) + 1, l = Math.min(o, c) - 1): Candle => ({ t, o, h, l, c, v: 100 });

function chart(symbol: string, candles: Candle[], prev: number | null = null): Chart {
  return {
    source: "yahoo",
    meta: { symbol, name: symbol, exchange: "NMS", currency: "USD", price: candles.at(-1)?.c ?? 0, prev_close: prev, gmtoffset: -18000, periods: null },
    range: "1mo",
    interval: "1d",
    candles,
    dividends: [{ t: MON, amount: 1 }],
    splits: [],
  };
}

describe("parseCombo", () => {
  it("reads ratios and spreads", () => {
    expect(parseCombo("nvda/spy")).toEqual({ a: "NVDA", b: "SPY", op: "/" });
    expect(parseCombo(" AAPL - MSFT ")).toEqual({ a: "AAPL", b: "MSFT", op: "-" });
    expect(parseCombo("^GSPC/^VIX")).toEqual({ a: "^GSPC", b: "^VIX", op: "/" });
    expect(parseCombo("BTC-USD/ETH-USD")).toEqual({ a: "BTC-USD", b: "ETH-USD", op: "/" });
    expect(parseCombo("ES=F-NQ=F")).toEqual({ a: "ES=F", b: "NQ=F", op: "-" });
  });
  it("leaves plain tickers and malformed text alone", () => {
    for (const s of ["AAPL", "^GSPC", "EURUSD=X", "SHOP.TO", "", "/SPY", "NVDA/", "A/B/C", "BTC-USD-ETH", "-AAPL", "AAPL-", "NVDA-/SPY", "NV DA$/SPY"]) expect(parseCombo(s)).toBeNull();
  });
  it("only parses dashed tickers as spread candidates, which the resolver tries as one symbol first", () => {
    expect(parseCombo("BRK-B")).toEqual({ a: "BRK", b: "B", op: "-" });
    expect(isCombo("BRK-B")).toBe(false);
    expect(isCombo("BTC-USD")).toBe(false);
    expect(isCombo("NVDA/SPY")).toBe(true);
    expect(isCombo("AAPL")).toBe(false);
  });
  it("remembers spreads that resolved as combinations", () => {
    expect(isCombo("AAPL-MSFT")).toBe(false);
    markCombo("aapl-msft", true);
    expect(isCombo("AAPL-MSFT")).toBe(true);
    markCombo("AAPL-MSFT", false);
    expect(isCombo("AAPL-MSFT")).toBe(false);
  });
});

describe("combineCandles", () => {
  const a = [bar(MON, 10, 12), bar(MON + DAY, 12, 11), bar(MON + 2 * DAY, 11, 15)];
  const b = [bar(MON, 5, 4), bar(MON + 2 * DAY, 4, 5), bar(MON + 3 * DAY, 4, 5), bar(MON + 4 * DAY, 4, 5)];
  it("divides open and close per aligned bar, high and low from those", () => {
    expect(combineCandles(a, b, "/")).toEqual([
      { t: MON, o: 2, h: 3, l: 2, c: 3, v: 0 },
      { t: MON + 2 * DAY, o: 2.75, h: 3, l: 2.75, c: 3, v: 0 },
    ]);
  });
  it("subtracts for a spread and can go negative", () => {
    expect(combineCandles(b, a, "-")).toEqual([
      { t: MON, o: -5, h: -5, l: -8, c: -8, v: 0 },
      { t: MON + 2 * DAY, o: -7, h: -7, l: -10, c: -10, v: 0 },
    ]);
  });
  it("aligns bars from different exchanges by the bar that contains the time", () => {
    const crypto = [0, 1, 2].map((d) => bar(MON - 48_600 + d * DAY, 100, 200));
    expect(combineCandles(a, crypto, "/").map((c) => [c.t, c.c])).toEqual([
      [MON, 0.06],
      [MON + DAY, 0.055],
      [MON + 2 * DAY, 0.075],
    ]);
  });
  it("skips bars dividing by zero", () => {
    expect(combineCandles([bar(MON, 1, 1)], [bar(MON, 0, 2)], "/")).toEqual([]);
    expect(combineCandles([], b, "/")).toEqual([]);
    expect(combineCandles(a, [], "-")).toEqual([]);
  });
});

describe("combineChart", () => {
  it("builds a candle chart named after the combination with no dividends", () => {
    const c = combineChart("nvda/spy", { a: "NVDA", b: "SPY", op: "/" }, chart("NVDA", [bar(MON, 10, 20)], 8), chart("SPY", [bar(MON, 5, 4)], 4));
    expect(c.meta.symbol).toBe("NVDA/SPY");
    expect(c.meta.name).toBe("NVDA / SPY");
    expect(c.meta.prev_close).toBe(2);
    expect(c.meta.price).toBe(5);
    expect(c.dividends).toEqual([]);
    expect(c.candles).toEqual([{ t: MON, o: 2, h: 5, l: 2, c: 5, v: 0 }]);
    const q = comboQuote(c)!;
    expect(q.symbol).toBe("NVDA/SPY");
    expect(q.price).toBe(5);
    expect(q.change).toBe(3);
    expect(q.change_pct).toBe(150);
    expect(q.volume).toBeNull();
  });
  it("has no previous close when a leg lacks one and no quote without candles", () => {
    const c = combineChart("A-B", { a: "A", b: "B", op: "-" }, chart("A", [], 1), chart("B", [], null));
    expect(c.meta.prev_close).toBeNull();
    expect(comboQuote(c)).toBeNull();
  });
});
