import { describe, expect, it } from "vitest";
import type { Rules } from "./backtest/backtest";
import { isFutures } from "./futures";
import { rulesToPython } from "./backtest/pythonGen";
import { sessionBreaks, sessionDay, type Clock } from "./session";
import { clockFor, sessionTerms } from "./options/strategy";
import { instanceOutputs, pivotPeriod } from "./studies/studies";
import type { Candle } from "./types";

const at = (iso: string) => Date.parse(iso) / 1000;
const flat = (iso: string, p: number): Candle => ({ t: at(iso), o: p, h: p, l: p, c: p, v: 1 });
const FUT: Clock = { timezone: "America/New_York", gmtoffset: -18_000, futures: true };
const STOCK: Clock = { timezone: "America/New_York", gmtoffset: -18_000 };
const CRYPTO: Clock = { timezone: "UTC", gmtoffset: 0 };
const vwapOf = (bars: Candle[], clock: Clock, anchor = 0) =>
  instanceOutputs([{ key: "vwap_study", study: "vwap_study", params: { anchor, source: 5, offset: 0, mode: 0, band1: 0, band2: 0, band3: 0 }, tf: "chart" }], bars, "60m", { clock })[0].r.value;

describe("futures session at 18:00 New York", () => {
  it("knows which symbols are futures", () => {
    expect(["ES=F", "cl=f", "XYZ=F", "CSV:NQ", "CSV:ESZ5"].every(isFutures)).toBe(true);
    expect(["AAPL", "CSV:AAPL", "BTC-USD", "EURUSD=X", "ES", "", null].some(isFutures)).toBe(false);
  });

  it.each([
    ["2026-06-12T17:59:59-04:00", "2026-06-12"],
    ["2026-06-14T18:00:00-04:00", "2026-06-15"],
    ["2026-06-15T00:00:00-04:00", "2026-06-15"],
    ["2026-06-15T17:59:59-04:00", "2026-06-15"],
    ["2026-06-15T18:00:00-04:00", "2026-06-16"],
    ["2026-03-06T16:59:00-05:00", "2026-03-06"],
    ["2026-03-08T18:00:00-04:00", "2026-03-09"],
    ["2026-03-09T17:59:59-04:00", "2026-03-09"],
    ["2026-03-09T18:00:00-04:00", "2026-03-10"],
    ["2026-10-30T16:59:00-04:00", "2026-10-30"],
    ["2026-11-01T18:00:00-05:00", "2026-11-02"],
    ["2026-11-02T17:59:59-05:00", "2026-11-02"],
    ["2026-11-02T18:00:00-05:00", "2026-11-03"],
  ])("puts %s in the session of %s", (time, day) => {
    expect(new Date(sessionDay(at(time), FUT) * 86_400_000).toISOString().slice(0, 10)).toBe(day);
  });

  it.each([
    ["an ordinary weekend", ["2026-06-12T16:00:00-04:00", "2026-06-14T18:00:00-04:00", "2026-06-15T00:00:00-04:00", "2026-06-15T16:00:00-04:00", "2026-06-15T18:00:00-04:00", "2026-06-15T23:00:00-04:00"]],
    ["the spring clock change", ["2026-03-06T16:00:00-05:00", "2026-03-08T18:00:00-04:00", "2026-03-09T00:00:00-04:00", "2026-03-09T16:00:00-04:00", "2026-03-09T18:00:00-04:00", "2026-03-09T23:00:00-04:00"]],
    ["the autumn clock change", ["2026-10-30T16:00:00-04:00", "2026-11-01T18:00:00-05:00", "2026-11-02T00:00:00-05:00", "2026-11-02T16:00:00-05:00", "2026-11-02T18:00:00-05:00", "2026-11-02T23:00:00-05:00"]],
  ])("restarts VWAP at the open across %s", (_, times) => {
    const bars = times.map((t, i) => flat(t, 10 * (i + 1)));
    expect(vwapOf(bars, FUT)).toEqual([10, 20, 25, 30, 50, 55]);
    expect(sessionBreaks(bars.map((b) => b.t), FUT)).toEqual([1, 4]);
    const period = pivotPeriod("60m", FUT);
    expect(bars.map((b) => period(b.t) - period(bars[0].t))).toEqual([0, 3, 3, 3, 4, 4]);
    expect(sessionTerms(bars, clockFor({ symbol: "NQ=F", gmtoffset: -18_000, timezone: "America/New_York", periods: null }), "vwap")).toEqual([10, 20, 25, 30, 50, 55]);
  });

  it("starts the week, month and quarter with the trade date", () => {
    const week = [flat("2026-06-12T16:00:00-04:00", 10), flat("2026-06-14T18:00:00-04:00", 20), flat("2026-06-15T10:00:00-04:00", 30)];
    expect(vwapOf(week, FUT, 1)).toEqual([10, 20, 25]);
    const month = [flat("2026-06-30T16:00:00-04:00", 10), flat("2026-06-30T18:00:00-04:00", 20), flat("2026-07-01T10:00:00-04:00", 30)];
    for (const anchor of [2, 3]) expect(vwapOf(month, FUT, anchor)).toEqual([10, 20, 25]);
    expect(vwapOf(month, FUT, 4)).toEqual([10, 15, 20]);
  });

  it("leaves stocks on the exchange's day and crypto on the UTC day", () => {
    const evening = [flat("2026-06-15T09:30:00-04:00", 10), flat("2026-06-15T18:00:00-04:00", 20), flat("2026-06-16T04:00:00-04:00", 30)];
    expect(vwapOf(evening, STOCK)).toEqual([10, 15, 30]);
    const utc = [flat("2026-06-15T21:00:00Z", 10), flat("2026-06-15T23:00:00Z", 20), flat("2026-06-16T00:00:00Z", 30)];
    expect(vwapOf(utc, CRYPTO)).toEqual([10, 15, 30]);
    expect(clockFor({ symbol: "AAPL", gmtoffset: 0, periods: null })).not.toHaveProperty("futures");
  });

  it("moves only the VWAP reset in the generated Python", () => {
    const rules = { side: "long", entry: "close > vwap", exit: "close < vwap" } as Rules;
    const meta = { gmtoffset: -18_000, timezone: "America/New_York", periods: null };
    expect(rulesToPython(rules, clockFor({ ...meta, symbol: "ES=F" }))).toContain("VWAP_SHIFT = 21600");
    expect(rulesToPython(rules, clockFor({ ...meta, symbol: "SPY" }))).toContain("VWAP_SHIFT = 0");
  });
});
