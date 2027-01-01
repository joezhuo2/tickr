import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS, cleanScreenOptions, matchAlert, needsBars, newMatches, withChartPatterns } from "./screenExtras";
import type { Candle, ScreenRow } from "../types";

const row = (extra: Partial<ScreenRow> = {}): ScreenRow =>
  ({ symbol: "AAA", price: 1, change_pct: 0, error: null, ...extra }) as ScreenRow;

const candle = (i: number, c: number): Candle => ({ t: i * 86_400, o: c, h: c + 0.5, l: c - 0.5, c, v: 1 }) as Candle;

describe("cleanScreenOptions", () => {
  it("keeps valid values and falls back otherwise", () => {
    expect(cleanScreenOptions({ universe: "ndx", interval: "15m", refresh: 300, alert: true })).toEqual({ universe: "ndx", interval: "15m", refresh: 300, alert: true });
    expect(cleanScreenOptions({ universe: "dow", interval: "2m", refresh: 7, alert: "yes" })).toEqual(DEFAULT_OPTIONS);
    expect(cleanScreenOptions(null)).toEqual(DEFAULT_OPTIONS);
  });

  it("migrates the old universe key", () => {
    expect(cleanScreenOptions(null, "sp500").universe).toBe("sp500");
    expect(cleanScreenOptions({ universe: "crypto" }, "sp500").universe).toBe("crypto");
  });
});

describe("needsBars", () => {
  it("is true only for chart pattern values", () => {
    expect(needsBars([{ kind: "pattern", op: "any", value: 0, values: ["hammer"] }])).toBe(false);
    expect(needsBars([{ kind: "pattern", op: "any", value: 0, values: ["hammer", "double_bottom"] }])).toBe(true);
    expect(needsBars([{ kind: "rsi", op: "below", value: 30 }])).toBe(false);
  });
});

describe("withChartPatterns", () => {
  it("drops bars and keeps candlestick patterns", () => {
    const got = withChartPatterns(row({ patterns: ["doji"], bars: [] }));
    expect(got.bars).toBeUndefined();
    expect(got.patterns).toEqual(["doji"]);
  });

  it("adds chart patterns that end on the latest bars", () => {
    const bars = [...Array.from({ length: 30 }, (_, i) => candle(i, 10)), candle(30, 20)];
    const got = withChartPatterns(row({ patterns: ["hammer"], bars }));
    expect(got.bars).toBeUndefined();
    expect(got.patterns?.[0]).toBe("hammer");
    expect(got.patterns).toContain("bullish_fvg");
  });
});

describe("newMatches", () => {
  it("ignores the first run and reports only new symbols", () => {
    expect(newMatches(null, ["A", "B"])).toEqual([]);
    expect(newMatches(new Set(["A"]), ["A", "B", "C"])).toEqual(["B", "C"]);
    expect(newMatches(new Set(["A", "B"]), ["A"])).toEqual([]);
  });
});

describe("matchAlert", () => {
  it("names one match and links its symbol", () => {
    expect(matchAlert(["NVDA"], "Oversold")).toEqual({ title: "tickr · Oversold: new match", body: "NVDA now matches the screen.", symbol: "NVDA" });
  });

  it("summarizes many matches", () => {
    const a = matchAlert(["A", "B", "C", "D", "E", "F", "G"], "  ");
    expect(a.title).toBe("tickr · Screener: 7 new matches");
    expect(a.body).toBe("A, B, C, D, E and 2 more now match the screen.");
    expect(a.symbol).toBeUndefined();
  });
});
