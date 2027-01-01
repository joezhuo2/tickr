import { describe, expect, it } from "vitest";
import { combineCandles, combineChart, combineFormula, combineLegs, comboQuote, isCombo, markCombo, parseCombo, parseFormula } from "./combo";
import type { Candle, Chart } from "../types";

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

describe("formulas", () => {
  it("parses math across several symbols", () => {
    expect(parseFormula("(AAPL+MSFT)/2")?.legs).toEqual(["AAPL", "MSFT"]);
    expect(parseFormula("nvda/amd/intc")?.legs).toEqual(["NVDA", "AMD", "INTC"]);
    expect(parseFormula("GLD-2*SLV")?.name).toBe("GLD - 2 * SLV");
    expect(parseFormula("1/EURUSD=X")?.legs).toEqual(["EURUSD=X"]);
    expect(parseFormula("(XOM+CVX+COP)/3-USO*1.5")?.legs).toEqual(["XOM", "CVX", "COP", "USO"]);
    expect(parseFormula("-AAPL*2")?.legs).toEqual(["AAPL"]);
    expect(parseFormula("0700.HK/2")?.legs).toEqual(["0700.HK"]);
  });
  it("rejects numbers, single symbols and malformed text", () => {
    for (const s of ["5", "1+2", "AAPL", "(AAPL)", "-AAPL", "(AAPL+MSFT", "AAPL+", "AAPL**2", "A+B+C+D+E+F+G+H+I"]) expect(parseFormula(s)).toBeNull();
  });
  it("treats formulas as spreads for isCombo", () => {
    expect(isCombo("GLD-2*SLV")).toBe(true);
    expect(isCombo("(AAPL+MSFT)/2")).toBe(true);
    expect(isCombo("1/EURUSD=X")).toBe(true);
    expect(isCombo("EURUSD=X")).toBe(false);
  });
  it("evaluates bar by bar and drops bars with a missing leg or a zero divisor", () => {
    const a = [bar(MON, 10, 12), bar(MON + DAY, 12, 14), bar(MON + 2 * DAY, 10, 10)];
    const b = [bar(MON, 2, 4), bar(MON + DAY, 2, 2), bar(MON + 2 * DAY, 0, 0)];
    const c = [bar(MON, 1, 2), bar(MON + DAY, 1, 1), bar(MON + 2 * DAY, 1, 1)];
    expect(combineLegs(parseFormula("(A+B)/C")!, [a, b, c])).toEqual([
      { t: MON, o: 12, h: 12, l: 8, c: 8, v: 0 },
      { t: MON + DAY, o: 14, h: 16, l: 14, c: 16, v: 0 },
      { t: MON + 2 * DAY, o: 10, h: 10, l: 10, c: 10, v: 0 },
    ]);
    expect(combineLegs(parseFormula("A+B")!, [a, []])).toEqual([]);
    expect(combineLegs(parseFormula("A/B")!, [a, b]).map((x) => x.t)).toEqual([MON, MON + DAY]);
  });
  it("builds a chart named after the formula", () => {
    const f = parseFormula("A+2*B")!;
    const c = combineFormula("a+2*b", f, [chart("A", [bar(MON, 1, 2)], 3), chart("B", [bar(MON, 3, 4)], 5)]);
    expect(c.meta.name).toBe("A + 2 * B");
    expect(c.meta.prev_close).toBe(13);
    expect(c.candles[0]).toMatchObject({ o: 7, c: 10 });
    expect(combineFormula("A+B", parseFormula("A+B")!, [chart("A", [], 1), chart("B", [], null)]).meta.prev_close).toBeNull();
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
