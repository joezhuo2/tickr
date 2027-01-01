import { describe, expect, it } from "vitest";
import { holds, setPineSource } from "../alerts/chartAlerts";
import { runIndicator, runPine, type PineContext } from "./pine";
import type { Candle } from "../types";

const at = (iso: string) => Date.parse(iso) / 1000;
const flat = (iso: string, p: number): Candle => ({ t: at(iso), o: p, h: p, l: p, c: p, v: 1 });
const plot = (bars: Candle[], expr: string, ctx: PineContext) => runIndicator(bars, `//@version=6\nindicator("t")\nplot(${expr})`, {}, { timezone: "America/New_York", ...ctx }).plots[0]?.values;
const flagged = (bars: Candle[], expr: string, ctx: PineContext) => plot(bars, `${expr} ? 1 : 0`, ctx);
const _ = null;

describe("request.security bar by bar, as TradingView documents it", () => {
  const TIMES = ["09:30", "09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30", "11:45"];
  const bars = TIMES.map((t, i) => ({ t: at(`2026-06-15T${t}:00-04:00`), o: i + 1, h: i + 1.5, l: i + 0.5, c: i + 1, v: 1 }));
  const ctx = { symbol: "AAPL", interval: "15m" };
  const sec = (expr: string, options = "", list = bars) => plot(list, `request.security(syminfo.tickerid, "60", ${expr}${options})`, ctx);
  const ON = ", lookahead = barmerge.lookahead_on";
  const GAPS = ", gaps = barmerge.gaps_on";

  it("holds the last closed hour until the bar that closes the next one, and shows the forming hour only on the live bar", () => {
    expect(sec("close")).toEqual([_, _, _, 4, 4, 4, 4, 8, 8, 10]);
    expect(sec("open")).toEqual([_, _, _, 1, 1, 1, 1, 5, 5, 9]);
    expect(sec("high")).toEqual([_, _, _, 4.5, 4.5, 4.5, 4.5, 8.5, 8.5, 10.5]);
    expect(sec("close[1]")).toEqual([_, _, _, _, _, _, _, 4, 4, 8]);
  });

  it("follows the live bar while the hour forms, then replaces the earlier bars with closed values", () => {
    expect(sec("close", "", bars.slice(0, 5))).toEqual([_, _, _, 4, 5]);
    expect(sec("close", "", bars.slice(0, 6))).toEqual([_, _, _, 4, 4, 6]);
    expect(sec("close", "", bars.slice(0, 7))).toEqual([_, _, _, 4, 4, 4, 7]);
    expect(sec("close", "", bars.slice(0, 8))).toEqual([_, _, _, 4, 4, 4, 4, 8]);
  });

  it("gives gaps_on a value only on the bar that closes the hour", () => {
    expect(sec("close", GAPS)).toEqual([_, _, _, 4, _, _, _, 8, _, _]);
    expect(sec("close", GAPS, bars.slice(0, 8))).toEqual([_, _, _, 4, _, _, _, 8]);
  });

  it("gives lookahead_on the hour's final value from its first bar", () => {
    expect(sec("close", ON)).toEqual([4, 4, 4, 4, 8, 8, 8, 8, 10, 10]);
    expect(sec("close", ON + GAPS)).toEqual([4, _, _, _, 8, _, _, _, 10, _]);
  });

  it("never repaints close[1] with lookahead_on", () => {
    const whole = sec("close[1]", ON);
    expect(whole).toEqual([_, _, _, _, 4, 4, 4, 4, 8, 8]);
    for (let n = 1; n <= bars.length; n++) expect(sec("close[1]", ON, bars.slice(0, n))).toEqual(whole.slice(0, n));
  });

  it("confirms the higher-timeframe bar only when it closes", () => {
    const own = "request.security(syminfo.tickerid, \"60\", barstate.isconfirmed ? close : -close)";
    expect(plot(bars.slice(0, 7), own, ctx)).toEqual([_, _, _, 4, 4, 4, -7]);
    expect(plot(bars.slice(0, 8), own, ctx)).toEqual([_, _, _, 4, 4, 4, 4, 8]);
  });

  it("buys on the bar after the hour closes, not while it forms", () => {
    const src = '//@version=6\nstrategy("t")\nif request.security(syminfo.tickerid, "60", close) >= 6 and strategy.position_size == 0\n    strategy.entry("L", strategy.long)\nif bar_index == 9\n    strategy.close_all()';
    const long = [...bars, { ...bars[9], t: at("2026-06-15T12:00:00-04:00") }];
    expect(runPine(long, src, {}, { ...ctx, timezone: "America/New_York" }).trades.map((t) => t.entry_time)).toEqual([bars[8].t]);
  });

  it("does not call an alert condition new when it already held on the previous live bar", () => {
    setPineSource(() => ({ source: '//@version=6\nindicator("t")\nalertcondition(request.security(syminfo.tickerid, "60", close) >= 6, "up")', inputs: {} }));
    const fires = (n: number) => holds({ expr: null, line: null, pine: { script: 1, cond: "up" } }, bars.slice(0, n), undefined, "15m");
    expect([5, 6, 7, 8, 9].map(fires)).toEqual([false, true, false, false, false]);
    setPineSource(() => null);
  });
});

describe("request.security day, week and month boundaries", () => {
  it("closes the week on Friday's daily bar", () => {
    const days = ["2026-06-11", "2026-06-12", "2026-06-15", "2026-06-16"].map((d, i) => flat(`${d}T09:30:00-04:00`, i + 1));
    const week = (n: number) => plot(days.slice(0, n), 'request.security(syminfo.tickerid, "W", close, gaps = barmerge.gaps_on)', { symbol: "AAPL", interval: "1d" });
    expect(week(1)).toEqual([_]);
    expect(week(2)).toEqual([_, 2]);
    expect(week(4)).toEqual([_, 2, _, _]);
  });

  it("closes a stock's day on the 15:55 bar", () => {
    const day = (last: string) => plot([flat("2026-06-15T15:45:00-04:00", 1), flat(`2026-06-15T${last}:00-04:00`, 2)], 'request.security(syminfo.tickerid, "D", close, gaps = barmerge.gaps_on)', { symbol: "AAPL", interval: "5m" });
    expect(day("15:50")).toEqual([_, _]);
    expect(day("15:55")).toEqual([_, 2]);
  });

  it("keeps a month whole across a clock change", () => {
    const days = ["2026-02-27T09:30:00-05:00", "2026-03-02T09:30:00-05:00", "2026-03-06T09:30:00-05:00", "2026-03-09T09:30:00-04:00", "2026-03-31T09:30:00-04:00", "2026-04-01T09:30:00-04:00"].map((d, i) => flat(d, i + 1));
    const ctx = { symbol: "AAPL", interval: "1d" };
    expect(plot(days, 'request.security(syminfo.tickerid, "M", close)', ctx)).toEqual([1, 1, 1, 1, 5, 6]);
    expect(plot(days, 'request.security(syminfo.tickerid, "M", open, lookahead = barmerge.lookahead_on)', ctx)).toEqual([1, 2, 2, 2, 2, 6]);
    expect(flagged(days, 'timeframe.change("M")', ctx)).toEqual([1, 1, 0, 0, 0, 1]);
  });

  it.each([
    ["spring", ["2026-03-06T16:00:00-05:00", "2026-03-08T18:00:00-04:00", "2026-03-09T00:00:00-04:00", "2026-03-09T16:00:00-04:00", "2026-03-09T18:00:00-04:00"]],
    ["autumn", ["2026-10-30T16:00:00-04:00", "2026-11-01T18:00:00-05:00", "2026-11-02T00:00:00-05:00", "2026-11-02T16:00:00-05:00", "2026-11-02T18:00:00-05:00"]],
  ])("starts a futures day, week and VWAP at 18:00 New York across the %s clock change", (__, times) => {
    const bars = times.map((t, i) => flat(t, 10 * (i + 1)));
    const ctx = { symbol: "ES=F", interval: "60m" };
    expect(plot(bars, 'request.security(syminfo.tickerid, "D", close)', ctx)).toEqual([10, 10, 10, 40, 50]);
    expect(plot(bars, 'request.security(syminfo.tickerid, "D", open, lookahead = barmerge.lookahead_on)', ctx)).toEqual([10, 20, 20, 20, 50]);
    expect(flagged(bars, 'timeframe.change("W")', ctx)).toEqual([1, 1, 0, 0, 0]);
    expect(plot(bars, "ta.vwap", ctx)).toEqual([10, 20, 25, 30, 50]);
    expect(plot(bars, "ta.vwap(close)", ctx)).toEqual([10, 20, 25, 30, 50]);
    expect(plot(bars, 'time("D") / 1000', ctx).slice(1, 4)).toEqual([bars[1].t, bars[1].t, bars[1].t]);
  });

  it("starts intraday buckets at 18:00 for futures, midnight UTC for crypto and 09:30 for stocks", () => {
    const futures = ["17:00", "18:00", "21:00", "22:00"].map((t, i) => flat(`2026-06-15T${t}:00-04:00`, i));
    expect(flagged(futures, 'timeframe.change("240")', { symbol: "ES=F", interval: "60m" })).toEqual([1, 1, 0, 1]);
    const crypto = ["10:00", "10:30", "11:00"].map((t, i) => flat(`2026-06-15T${t}:00Z`, i));
    expect(flagged(crypto, 'timeframe.change("60")', { symbol: "BTC-USD", interval: "30m", timezone: "UTC" })).toEqual([1, 0, 1]);
    const stock = ["10:00", "10:30", "11:00"].map((t, i) => flat(`2026-06-15T${t}:00-04:00`, i));
    expect(flagged(stock, 'timeframe.change("60")', { symbol: "AAPL", interval: "30m" })).toEqual([1, 1, 0]);
  });
});

describe("request.security on a market with other hours", () => {
  const stock = ["2026-06-15T15:00:00-04:00", "2026-06-15T15:30:00-04:00", "2026-06-16T09:30:00-04:00", "2026-06-16T15:30:00-04:00", "2026-06-17T09:30:00-04:00"].map((t, i) => flat(t, i));
  const daily = (sym: string, times: string[]) => ({ symbol: "AAPL", interval: "30m", security: { [`${sym}|1D`]: times.map((t, i) => flat(t, 14 + i)) } });

  it("shows a crypto day only after midnight UTC", () => {
    const ctx = daily("BTC-USD", ["2026-06-14T00:00:00Z", "2026-06-15T00:00:00Z", "2026-06-16T00:00:00Z", "2026-06-17T00:00:00Z"]);
    expect(plot(stock, 'request.security("BTC-USD", "D", close)', ctx)).toEqual([14, 14, 15, 15, 17]);
  });

  it("shows a futures day only after 17:00 New York", () => {
    const ctx = daily("ES=F", ["2026-06-12T00:00:00-04:00", "2026-06-15T00:00:00-04:00", "2026-06-16T00:00:00-04:00", "2026-06-17T00:00:00-04:00"]);
    expect(plot(stock, 'request.security("ES=F", "D", close)', ctx)).toEqual([14, 14, 15, 15, 17]);
  });

  it("shows a stock's day from 16:00 New York on a crypto chart, and by date on daily bars", () => {
    const security = { "AAPL|1D": [flat("2026-06-12T09:30:00-04:00", 12), flat("2026-06-15T09:30:00-04:00", 15), flat("2026-06-16T09:30:00-04:00", 16)] };
    const hours = ["2026-06-15T18:00:00Z", "2026-06-15T19:00:00Z", "2026-06-15T20:00:00Z", "2026-06-16T03:00:00Z", "2026-06-16T04:00:00Z"].map((t, i) => flat(t, i));
    expect(plot(hours, 'request.security("AAPL", "D", close)', { symbol: "BTC-USD", interval: "1h", timezone: "UTC", security })).toEqual([12, 15, 15, 15, 16]);
    const days = ["2026-06-13", "2026-06-14", "2026-06-15", "2026-06-16"].map((d, i) => flat(`${d}T00:00:00Z`, i));
    expect(plot(days, 'request.security("AAPL", "D", close)', { symbol: "BTC-USD", interval: "1d", timezone: "UTC", security })).toEqual([12, 12, 15, 16]);
  });
});
