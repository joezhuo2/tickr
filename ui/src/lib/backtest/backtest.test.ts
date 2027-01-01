import { describe, expect, it } from "vitest";
import { backtest, barStep, dateWindow, intrabarCover, grid, markers, mergeBars, partialHistory, monthlyReturns, monthScale, monthShade, parameters, parseSymbols, profitFactor, sharpe, slowRun, sizingError, steps, sweepRow, symbolRows, thin, tradesCsv, withParam, type Rules } from "./backtest";
import type { Candle } from "../types";

const bar = (t: number, o: number, h: number, l: number, c: number): Candle => ({ t, o, h, l, c, v: 1 });
const flat = (t: number, p: number) => bar(t, p, p, p, p);
const rules = (r: Partial<Rules>): Rules => ({ entry: "close > 1000", exit: "", stop_pct: null, target_pct: null, ...r });

describe("fills", () => {
  it("enters and exits at the next bar's open after a signal", () => {
    const candles = [flat(0, 10), bar(1, 11, 12, 10, 12), bar(2, 13, 14, 12, 14), bar(3, 15, 15, 9, 9), bar(4, 8, 9, 7, 8)];
    const r = backtest(candles, rules({ entry: "close >= 12", exit: "close < 10" }));
    expect(r.trades).toMatchObject([{ entry_time: 2, entry_price: 13, exit_time: 4, exit_price: 8, return_pct: (8 / 13 - 1) * 100, reason: "signal" }]);
  });

  it("ignores an entry signal on the last bar and closes open positions at the last close", () => {
    expect(backtest([flat(0, 10), flat(1, 20)], rules({ entry: "close > 15" })).count).toBe(0);
    const r = backtest([flat(0, 10), flat(1, 11), flat(2, 12)], rules({ entry: "close > 5" }));
    expect(r.trades).toMatchObject([{ entry_time: 1, entry_price: 11, exit_time: 2, exit_price: 12, return_pct: (12 / 11 - 1) * 100, reason: "end" }]);
  });

  it("stops or takes profit intrabar, stop first when both are hit", () => {
    const open = [flat(0, 100), flat(1, 100)];
    const stop = backtest([...open, bar(2, 100, 103, 94, 100), flat(3, 100)], rules({ entry: "close == 100 and high == 100", stop_pct: 5, target_pct: 10 }));
    expect(stop.trades[0]).toMatchObject({ exit_time: 2, exit_price: 95, reason: "stop" });
    const target = backtest([...open, bar(2, 100, 111, 99, 100)], rules({ entry: "close == 100 and high == 100", stop_pct: 5, target_pct: 10 }));
    expect(target.trades[0]).toMatchObject({ exit_time: 2, reason: "target" });
    expect(target.trades[0].exit_price).toBeCloseTo(110);
    const both = backtest([...open, bar(2, 100, 120, 80, 100)], rules({ entry: "close == 100 and high == 100", stop_pct: 5, target_pct: 10 }));
    expect(both.trades[0]).toMatchObject({ exit_price: 95, reason: "stop" });
  });

  it("fills at the open when a bar gaps through the stop or target", () => {
    const base = [flat(0, 100), flat(1, 100)];
    const gapDown = backtest([...base, bar(2, 90, 91, 88, 90)], rules({ entry: "close == 100", stop_pct: 5 }));
    expect(gapDown.trades[0]).toMatchObject({ exit_price: 90, reason: "stop" });
    const gapUp = backtest([...base, bar(2, 120, 121, 119, 120)], rules({ entry: "close == 100", target_pct: 10 }));
    expect(gapUp.trades[0]).toMatchObject({ exit_price: 120, reason: "target" });
  });

  it("can re-enter after an exit and ignores entries while long", () => {
    const candles = [flat(0, 10), flat(1, 10), flat(2, 20), flat(3, 10), flat(4, 10), flat(5, 30)];
    const r = backtest(candles, rules({ entry: "close == 10", exit: "close > 10" }));
    expect(r.trades.map((t) => [t.entry_time, t.exit_time, t.reason])).toEqual([[1, 3, "signal"], [4, 5, "end"]]);
  });

  it("throws on bad expressions", () => {
    expect(() => backtest([flat(0, 1)], rules({ entry: "close >" }))).toThrow(/position 8/);
    expect(() => backtest([flat(0, 1)], rules({ exit: "nope" }))).toThrow(/Unknown name/);
  });
});

describe("metrics", () => {
  it("compounds trades and compares with buy and hold", () => {
    const oc = (t: number, o: number, c: number) => bar(t, o, Math.max(o, c), Math.min(o, c), c);
    const candles = [oc(0, 100, 99), oc(1, 100, 106), oc(2, 110, 99), oc(3, 100, 106), oc(4, 50, 99), oc(5, 100, 100), oc(6, 110, 120)];
    const r = backtest(candles, rules({ entry: "close < 100", exit: "close > 105" }));
    expect(r.trades.map((t) => [t.entry_price, t.exit_price, t.reason])).toEqual([[100, 110, "signal"], [100, 50, "signal"], [100, 120, "end"]]);
    expect(r.trades.map((t) => t.return_pct)).toEqual([expect.closeTo(10), expect.closeTo(-50), expect.closeTo(20)]);
    expect(r.count).toBe(3);
    expect(r.win_rate).toBeCloseTo(200 / 3);
    expect(r.total_return).toBeCloseTo((1.1 * 0.5 * 1.2 - 1) * 100);
    expect(r.avg_trade).toBeCloseTo((10 - 50 + 20) / 3);
    expect(r.buy_hold).toBeCloseTo((120 / 99 - 1) * 100);
    expect(r.max_drawdown).toBeCloseTo((1 - 0.55 / (1.1 * 1.06)) * 100);
  });

  it("measures drawdown on marked-to-market equity", () => {
    const candles = [flat(0, 100), flat(1, 100), flat(2, 80), flat(3, 120), flat(4, 90)];
    const r = backtest(candles, rules({ entry: "close == 100" }));
    expect(r.total_return).toBeCloseTo(-10);
    expect(r.max_drawdown).toBeCloseTo(25);
  });

  it("reports empty stats without trades", () => {
    const r = backtest([flat(0, 10), flat(1, 12)], rules({}));
    expect(r).toMatchObject({ count: 0, win_rate: null, avg_trade: null, total_return: 0, max_drawdown: 0 });
    expect(r.buy_hold).toBeCloseTo(20);
    expect(markers(r)).toEqual([]);
  });

  it("marks entries as buys and exits as sells", () => {
    const r = backtest([flat(0, 10), flat(1, 11), flat(2, 12)], rules({ entry: "close > 5" }));
    expect(markers(r)).toEqual([{ t: 1, side: "buy", price: 11 }, { t: 2, side: "sell", price: 12 }]);
  });
});

describe("report depth", () => {
  const sweepRules = rules({ entry: "close > sma(2)", exit: "close < ema(3)", stop_pct: 5 });

  it("builds an equity curve with drawdown per bar", () => {
    const r = backtest([flat(0, 100), flat(1, 100), flat(2, 80), flat(3, 120), flat(4, 90)], rules({ entry: "close == 100" }));
    expect(r.curve.map((p) => p.t)).toEqual([0, 1, 2, 3, 4]);
    expect(r.curve.map((p) => p.equity)).toEqual([1, 1, 0.8, 1.2, 0.9]);
    expect(r.curve.map((p) => p.drawdown)).toEqual([0, 0, expect.closeTo(0.2), 0, expect.closeTo(0.25)]);
  });

  it("computes profit factor edge cases", () => {
    expect(profitFactor([])).toBeNull();
    expect(profitFactor([10, -5, 5])).toBe(3);
    expect(profitFactor([4, 6])).toBe(Infinity);
    expect(profitFactor([-4, -6])).toBe(0);
    expect(profitFactor([0])).toBeNull();
    expect(backtest([flat(0, 10), flat(1, 12)], rules({})).profit_factor).toBeNull();
  });

  it("annualizes per-bar Sharpe and returns null with zero variance", () => {
    const day = 86_400;
    const curve = [1, 1.01, 1, 1.02].map((equity, i) => ({ t: i * day, equity, drawdown: 0 }));
    const r = [1.01 - 1, 1 / 1.01 - 1, 1.02 - 1];
    const mean = r.reduce((a, b) => a + b) / 3;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / 2);
    expect(sharpe(curve)).toBeCloseTo((mean / sd) * Math.sqrt(365.25));
    expect(sharpe([1, 1, 1, 1].map((equity, i) => ({ t: i * day, equity, drawdown: 0 })))).toBeNull();
    expect(sharpe(curve.slice(0, 2))).toBeNull();
    expect(backtest([flat(0, 10), flat(1, 12), flat(2, 12)], rules({})).sharpe).toBeNull();
  });

  it("finds and rewrites numeric parameters", () => {
    const p = parameters(sweepRules);
    expect(p.map((x) => [x.id, x.value])).toEqual([["entry:0", 2], ["exit:0", 3], ["stop_pct", 5]]);
    expect(withParam(sweepRules, "entry:0", 7).entry).toBe("close > sma(7)");
    expect(withParam(sweepRules, "exit:0", 9).exit).toBe("close < ema(9)");
    expect(withParam(sweepRules, "stop_pct", 2).stop_pct).toBe(2);
  });

  it("generates grids and caps them", () => {
    expect(steps({ from: 0.1, to: 0.5, step: 0.1 })).toEqual([0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(steps({ from: 5, to: 1, step: 1 })).toEqual([]);
    expect(steps({ from: 1, to: 5, step: 0 })).toEqual([]);
    expect(grid([{ from: 1, to: 2, step: 1 }, { from: 10, to: 30, step: 10 }]).points).toEqual([[1, 10], [1, 20], [1, 30], [2, 10], [2, 20], [2, 30]]);
    expect(grid([{ from: 1, to: 401, step: 1 }])).toMatchObject({ points: [], total: 401, capped: true });
    expect(grid([{ from: 1, to: 400, step: 1 }]).capped).toBe(false);
    expect(grid([{ from: 1, to: 20, step: 1 }, { from: 1, to: 21, step: 1 }]).capped).toBe(true);
    expect(grid([{ from: 3, to: 1, step: 1 }])).toEqual({ points: [], total: 0, capped: false });
  });

  it("runs one sweep row", () => {
    const candles = [10, 11, 12, 11, 10, 11, 13, 12].map((p, i) => flat(i, p));
    const row = sweepRow(candles, sweepRules, ["entry:0"], [3]);
    expect(row.values).toEqual([3]);
    expect(row.total_return).toBeCloseTo(backtest(candles, withParam(sweepRules, "entry:0", 3)).total_return);
  });
});

describe("opening range breakout", () => {
  const OPEN = 34_200;
  const at = (min: number, o: number, h: number, l: number, c: number, day = 0) => ({ t: day * 86_400 + OPEN + min * 60, o, h, l, c, v: 100 });
  const day = [
    at(-5, 50, 60, 40, 50),
    at(0, 100, 102, 99, 101),
    at(5, 101, 104, 100, 103),
    at(10, 103, 103.5, 98, 102),
    at(15, 102, 103, 101, 102.5),
    at(20, 102.5, 106, 102, 105.5),
    at(25, 105.5, 108, 105, 107),
    at(30, 107, 107.5, 106, 106.5),
  ];

  it("exposes time and session terms without looking ahead", async () => {
    const { parse, values, sessionTerms, DEFAULT_CLOCK, clockFor, check } = await import("../options/strategy");
    expect(values(parse("time", "num"), day)).toEqual([925, 930, 935, 940, 945, 950, 955, 1000]);
    expect(values(parse("or_high(15)", "num"), day)).toEqual([NaN, NaN, NaN, NaN, 104, 104, 104, 104]);
    expect(values(parse("or_low(15)", "num"), day)[7]).toBe(98);
    expect(sessionTerms(day, DEFAULT_CLOCK, "day_high")).toEqual([NaN, NaN, 102, 104, 104, 104, 106, 108]);
    expect(values(parse("vwap", "num"), [at(0, 9, 12, 6, 9), at(5, 9, 12, 6, 12)])).toEqual([9, 9.5]);
    const next = [...day, at(-5, 1, 2, 1, 1, 1), at(0, 110, 111, 109, 110, 1)];
    expect(["prev_high", "prev_low", "prev_close"].map((n) => values(parse(n, "num"), next)[9])).toEqual([108, 98, 106.5]);
    expect(values(parse("prev_high", "num"), day)[7]).toBeNaN();
    expect(values(parse("atr(2)", "num"), [at(0, 10, 12, 8, 10), at(5, 10, 16, 10, 14)])).toEqual([NaN, 5]);
    expect(clockFor({ gmtoffset: -18_000, periods: { regular: { start: 5 * 86_400 + OPEN + 18_000, end: 5 * 86_400 + 57_600 + 18_000 } } })).toEqual({ gmtoffset: -18_000, open: OPEN, close: 57_600 });
    expect(clockFor({ gmtoffset: 0, periods: null })).toEqual({ gmtoffset: 0, open: 0, close: 86_400 });
    expect(check("or_high(15)")).toMatch(/true\/false/);
    expect(check("close > 1", "num")).toMatch(/number/);
    expect(check("or_high(15)", "num")).toBeNull();
  });

  it("keeps the opening range inside the regular session", async () => {
    const { parse, values } = await import("../options/strategy");
    const extended = [at(-330, 1, 200, 0.5, 1), ...day, at(390, 107, 150, 90, 107), at(630, 107, 160, 80, 107)];
    const or = values(parse("or_high(15)", "num"), extended);
    expect(or.slice(0, 5).every(Number.isNaN)).toBe(true);
    expect(or.slice(5, 9)).toEqual([104, 104, 104, 104]);
    expect(or.slice(9).every(Number.isNaN)).toBe(true);
  });

  it("fills a stop entry where the bar breaks the level", () => {
    const r = backtest(day, { entry: "time >= 945 and time < 1100", entry_stop: "or_high(15)", exit: "time >= 955", stop_pct: null, target_pct: null });
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ entry_time: day[5].t, entry_price: 104, exit_time: day[7].t, exit_price: 107, reason: "signal" });
    const gap = backtest([...day.slice(0, 5), at(20, 105, 106, 104.5, 105.5)], { entry: "time >= 945", entry_stop: "or_high(15)", exit: "", stop_pct: null, target_pct: null });
    expect(gap.trades[0].entry_price).toBe(105);
    expect(backtest(day.slice(0, 5), { entry: "time >= 930", entry_stop: "or_high(15)", exit: "", stop_pct: null, target_pct: null }).count).toBe(0);
    expect(() => backtest(day, { entry: "close > 1", entry_stop: "close > 1", exit: "", stop_pct: null, target_pct: null })).toThrow();
  });
});

it("labels a sweep parameter by the call it sits in", () => {
  const labels = parameters({ entry: "crosses_above(ema(20), sma(50)) and close > 5", exit: "rsi(14) > 70" } as Parameters<typeof parameters>[0]).map((p) => p.label);
  expect(labels).toEqual(["Entry: ema(20)", "Entry: sma(50)", "Entry: 5", "Exit: rsi(14)", "Exit: 70"]);
  const multi = parameters({ entry: "macd(12, 26, 9) > bb_upper(20, 2.5)", exit: "", stop_pct: null, target_pct: null }).map((p) => p.label);
  expect(multi).toEqual(["Entry: macd(12)", "Entry: macd(…, 26)", "Entry: macd(…, 9)", "Entry: bb_upper(20)", "Entry: bb_upper(…, 2.5)"]);
});

describe("short side", () => {
  const entry = "close == 100 and high == 100";
  const open = [flat(0, 100), flat(1, 100)];

  it("sells at the next open, gains when price falls and keeps buy and hold long", () => {
    const r = backtest([...open, bar(2, 100, 101, 90, 90), flat(3, 80)], rules({ entry, side: "short" }));
    expect(r.side).toBe("short");
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ entry_time: 1, entry_price: 100, exit_time: 3, exit_price: 80, reason: "end" });
    expect(r.trades[0].return_pct).toBeCloseTo(20);
    expect(r.total_return).toBeCloseTo(20);
    expect(r.buy_hold).toBeCloseTo(-20);
    expect(r.curve[2].equity).toBeCloseTo(1.1);
    expect(markers(r)).toEqual([{ t: 1, side: "sell", price: 100 }, { t: 3, side: "buy", price: 80 }]);
  });

  it("puts the stop above the entry and the target below", () => {
    const stop = backtest([...open, bar(2, 100, 106, 99, 100), flat(3, 100)], rules({ entry, side: "short", stop_pct: 5, target_pct: 10 }));
    expect(stop.trades[0]).toMatchObject({ exit_time: 2, exit_price: 105, reason: "stop" });
    expect(stop.trades[0].return_pct).toBeCloseTo(-5);
    const target = backtest([...open, bar(2, 100, 101, 89, 100)], rules({ entry, side: "short", stop_pct: 5, target_pct: 10 }));
    expect(target.trades[0]).toMatchObject({ exit_time: 2, exit_price: 90, reason: "target" });
    expect(target.trades[0].return_pct).toBeCloseTo(10);
    const gap = backtest([...open, bar(2, 110, 112, 108, 110)], rules({ entry, side: "short", stop_pct: 5 }));
    expect(gap.trades[0]).toMatchObject({ exit_price: 110, reason: "stop" });
    expect(backtest([...open, flat(2, 90)], rules({ entry })).side).toBe("long");
  });
});

describe("date range", () => {
  it("turns exchange dates into an epoch window", () => {
    expect(dateWindow("2024-01-02", "2024-01-03", -18_000)).toEqual({ start: 1_704_171_600, end: 1_704_344_400 });
    expect(dateWindow("", "", 0)).toEqual({ start: -2_208_988_800, end: 4_102_444_800 });
    expect(dateWindow("1960-01-04", "", 0).start).toBe(-315_360_000);
    expect(dateWindow("nope", "2024-01-02", 0).start).toBe(-2_208_988_800);
  });

  it("says when a failed load left part of the period out", () => {
    const at = (t: number) => ({ t, o: 1, h: 1, l: 1, c: 1, v: 1 });
    const day = 86_400;
    const held = [at(100 * day), at(200 * day)];
    expect(partialHistory(held, 99 * day, 201 * day, null)).toBeNull();
    expect(partialHistory(held, 99 * day, 201 * day, "offline")).toBeNull();
    expect(partialHistory(held, 10 * day, 201 * day, "offline")).toContain("offline");
    expect(partialHistory(held, 99 * day, 260 * day, "offline")).toContain("offline");
  });

  it("merges fetched bars with the chart's, the chart winning, inside the window", () => {
    const merged = mergeBars([flat(1, 1), flat(2, 2), flat(3, 3), flat(9, 9)], [flat(3, 30), flat(4, 40)], 2, 9);
    expect(merged.map((c) => [c.t, c.c])).toEqual([[2, 2], [3, 30], [4, 40]]);
  });

  it("thins a long curve but keeps both ends", () => {
    const all = Array.from({ length: 1001 }, (_, i) => i);
    const t = thin(all, 101);
    expect(t.stride).toBe(10);
    expect(t.points).toHaveLength(101);
    expect([t.points[0], t.points[100]]).toEqual([0, 1000]);
    expect(thin([1, 2, 3], 10)).toEqual({ points: [1, 2, 3], stride: 1 });
    expect(thin(Array.from({ length: 12 }, (_, i) => i), 5).points).toEqual([0, 3, 6, 9, 11]);
  });
});

describe("costs and sizing", () => {
  const up = [flat(0, 10), flat(1, 100), flat(2, 110)];
  const go = (r: Partial<Rules>) => backtest(up, rules({ entry: "close == 10", ...r }));

  it("defaults to the full equity of a 100,000 account with no costs", () => {
    const r = go({});
    expect(r.trades[0]).toMatchObject({ entry_price: 100, exit_price: 110, qty: 1000, reason: "end" });
    expect(r.trades[0].pnl).toBeCloseTo(10_000);
    expect(r.total_return).toBeCloseTo(10);
  });

  it("charges commission on both sides and slips fills against the trade", () => {
    const r = go({ costs: { commission: 5, commission_bps: 10, slippage_bps: 100 } });
    const t = r.trades[0];
    expect(t.entry_price).toBeCloseTo(101);
    expect(t.exit_price).toBeCloseTo(108.9);
    const qty = 100_000 / 101;
    const fees = 5 + qty * 101 * 0.001 + 5 + qty * 108.9 * 0.001;
    expect(t.pnl).toBeCloseTo(qty * (108.9 - 101) - fees);
    expect(r.total_return).toBeCloseTo(t.pnl! / 1000);
    expect(t.return_pct).toBeCloseTo((t.pnl! / (qty * 101)) * 100);
  });

  it("does not slip take-profit fills", () => {
    const r = backtest([flat(0, 10), flat(1, 100), bar(2, 100, 120, 99, 100)], rules({ entry: "close == 10", target_pct: 10, costs: { commission: 0, commission_bps: 0, slippage_bps: 50 } }));
    expect(r.trades[0].exit_price).toBeCloseTo(110.55);
  });

  it("sizes by quantity, cash and percent of equity", () => {
    expect(go({ sizing: { mode: "qty", value: 10 } }).trades[0].qty).toBe(10);
    expect(go({ sizing: { mode: "qty", value: 10 } }).total_return).toBeCloseTo(0.1);
    expect(go({ sizing: { mode: "cash", value: 5000 } }).trades[0].qty).toBe(50);
    const half = go({ sizing: { mode: "percent", value: 50 }, capital: 10_000 });
    expect(half.trades[0].qty).toBe(50);
    expect(half.total_return).toBeCloseTo(5);
    expect(half.curve.map((p) => p.equity)).toEqual([1, 1, expect.closeTo(1.05)]);
  });

  it("validates sizing", () => {
    expect(sizingError({ mode: "percent", value: 101 })).toMatch(/at most 100/);
    expect(sizingError({ mode: "cash", value: 0 })).toMatch(/positive/);
    expect(sizingError({ mode: "qty", value: 3 })).toBeNull();
  });
});

describe("long and short together", () => {
  const candles = [flat(0, 10), flat(1, 10), flat(2, 20), flat(3, 30), flat(4, 15), flat(5, 12), flat(6, 18)];

  it("reverses on the opposite entry and tags each trade with its side", () => {
    const r = backtest(candles, rules({ side: "both", entry: "close == 10", short_entry: "close == 30" }));
    expect(r.trades.map((t) => [t.side, t.entry_time, t.exit_time, t.reason])).toEqual([
      ["long", 1, 4, "signal"],
      ["short", 4, 6, "end"],
    ]);
    expect(r.trades[0].entry_price).toBe(10);
    expect(r.trades[1].return_pct).toBeCloseTo((1 - 18 / 15) * 100);
    expect(markers(r).map((m) => m.side)).toEqual(["buy", "sell", "sell", "buy"]);
  });

  it("uses each side's exit and can open the other side later", () => {
    const r = backtest(candles, rules({ side: "both", entry: "close == 10", exit: "close == 20", short_entry: "close == 15", short_exit: "close == 12" }));
    expect(r.trades.map((t) => [t.side, t.entry_price, t.exit_price])).toEqual([
      ["long", 10, 30],
      ["short", 12, 18],
    ]);
  });

  it("ignores short fields unless both sides are on", () => {
    const r = backtest(candles, rules({ entry: "close == 10", short_entry: "close == 30" }));
    expect(r.trades.map((t) => t.side)).toEqual([undefined]);
  });
});

describe("monthly returns", () => {
  const at = (iso: string) => Date.parse(iso) / 1000;

  it("chains month-end equity and compounds the year", () => {
    const curve = [
      ["2025-11-03T15:00:00Z", 1.0],
      ["2025-11-28T15:00:00Z", 1.1],
      ["2025-12-15T15:00:00Z", 0.99],
      ["2026-01-05T15:00:00Z", 1.089],
    ].map(([t, equity]) => ({ t: at(t as string), equity: equity as number, drawdown: 0 }));
    const rows = monthlyReturns(curve);
    expect(rows.map((r) => r.year)).toEqual([2025, 2026]);
    expect(rows[0].months[10]).toBeCloseTo(10);
    expect(rows[0].months[11]).toBeCloseTo(-10);
    expect(rows[0].months[0]).toBeNull();
    expect(rows[0].total).toBeCloseTo(-1);
    expect(rows[1].months[0]).toBeCloseTo(10);
    expect(rows[1].total).toBeCloseTo(10);
  });

  it("buckets by exchange time", () => {
    const curve = [{ t: at("2026-02-01T02:00:00Z"), equity: 1.2, drawdown: 0 }];
    expect(monthlyReturns(curve, { gmtoffset: -5 * 3600 })[0].months[0]).toBeCloseTo(20);
    expect(monthlyReturns(curve)[0].months[1]).toBeCloseTo(20);
    expect(monthlyReturns([])).toEqual([]);
    const winter = ["2026-02-01T04:30:00Z", "2026-02-01T05:30:00Z"].map((t, i) => ({ t: at(t), equity: 1 + i * 0.1, drawdown: 0 }));
    expect(monthlyReturns(winter, { timezone: "America/New_York", gmtoffset: -14_400 })[0].months.slice(0, 2)).toEqual([0, expect.closeTo(10)]);
  });

  it("shades months by size against a scale that ignores one outlier", () => {
    const months = [1, -2, 3, 4, 5, 6, 7, 8, 9, 100, null, 0];
    const scale = monthScale([{ year: 2025, months, total: 0 }]);
    expect(scale).toBe(100);
    const twelve = monthScale([{ year: 2025, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 500], total: 0 }]);
    expect(twelve).toBe(11);
    expect(monthShade(11, twelve)).toBe("background: color-mix(in srgb, var(--up) 55%, transparent)");
    expect(monthShade(500, twelve)).toBe("background: color-mix(in srgb, var(--up) 55%, transparent)");
    expect(monthShade(-5.5, twelve)).toBe("background: color-mix(in srgb, var(--down) 28%, transparent)");
    expect(monthShade(null, twelve)).toBe("");
    expect(monthShade(0, twelve)).toBe("");
    expect(monthShade(3, 0)).toBe("");
    expect(monthScale([])).toBe(0);
  });
});

describe("trade export and multi-symbol runs", () => {
  const r = backtest([flat(0, 10), flat(86_400, 100), flat(172_800, 110)], rules({ entry: "close == 10", sizing: { mode: "qty", value: 2 } }));

  it("writes the trade list as CSV", () => {
    expect(tradesCsv([{ symbol: "AAPL", report: r }]).split("\n")).toEqual([
      "symbol,side,entry_time,entry_price,exit_time,exit_price,qty,pnl,return_pct,reason",
      `AAPL,long,1970-01-02T00:00:00.000Z,100,1970-01-03T00:00:00.000Z,110,2,${r.trades[0].pnl},${r.trades[0].return_pct},end`,
    ]);
    expect(tradesCsv([])).toBe("symbol,side,entry_time,entry_price,exit_time,exit_price,qty,pnl,return_pct,reason");
  });

  it("parses typed symbol lists", () => {
    expect(parseSymbols("aapl, msft;BRK-B  aapl  bad/one\n^GSPC")).toEqual(["AAPL", "MSFT", "BRK-B", "^GSPC"]);
    expect(parseSymbols(Array.from({ length: 80 }, (_, i) => `S${i}`).join(" "))).toHaveLength(50);
  });

  it("totals symbols as equal-capital slices", () => {
    const loss = backtest([flat(0, 10), flat(1, 100), flat(2, 80)], rules({ entry: "close == 10" }));
    const { rows, total } = symbolRows([
      { symbol: "A", report: r },
      { symbol: "B", report: loss },
      { symbol: "C", report: null, error: "No bars" },
    ]);
    expect(rows.map((x) => [x.symbol, x.count, x.error])).toEqual([
      ["A", 1, null],
      ["B", 1, null],
      ["C", 0, "No bars"],
    ]);
    expect(total.total_return).toBeCloseTo((r.total_return + loss.total_return) / 2);
    expect(total.count).toBe(2);
    expect(total.win_rate).toBe(50);
    expect(total.profit_factor).toBeCloseTo(10 / 20);
    expect(total.max_drawdown).toBeCloseTo(20);
  });
});

describe("slowRun", () => {
  it("flags long runs, with Pine slower than rules", () => {
    expect(slowRun(500, false)).toBe(false);
    expect(slowRun(500, true)).toBe(false);
    expect(slowRun(5_000, true)).toBe(true);
    expect(slowRun(5_000, false)).toBe(false);
    expect(slowRun(25_000, false)).toBe(true);
  });
});

describe("intrabar fills", () => {
  const chart = [flat(0, 100), flat(600, 100), bar(1200, 100, 106, 94, 100), flat(1800, 100)];
  const r = rules({ entry: "close == 100 and high == 100", stop_pct: 5, target_pct: 5 });
  const up = bar(1200, 100, 106, 100, 105);
  const down = bar(1500, 105, 105, 94, 100);

  it("lets the lower-timeframe order decide whether the stop or the target fills first", () => {
    expect(backtest(chart, r).trades[0]).toMatchObject({ exit_price: 95, reason: "stop" });
    const targetFirst = backtest(chart, r, undefined, [up, down]);
    expect(targetFirst.trades[0]).toMatchObject({ exit_time: 1200, reason: "target" });
    expect(targetFirst.trades[0].exit_price).toBeCloseTo(105);
    const stopFirst = backtest(chart, r, undefined, [bar(1200, 100, 100, 94, 95), bar(1500, 95, 106, 95, 100)]);
    expect(stopFirst.trades[0]).toMatchObject({ exit_price: 95, reason: "stop" });
  });

  it("fills at the lower bar's open when it gaps through the level", () => {
    const gap = backtest(chart, r, undefined, [bar(1200, 100, 101, 99, 100), bar(1500, 90, 91, 89, 90)]);
    expect(gap.trades[0]).toMatchObject({ exit_price: 90, reason: "stop" });
  });

  it("walks the lower bars to find the entry stop price crossing", () => {
    const stopEntry = rules({ entry: "close == 100", entry_stop: "110" });
    const candles = [flat(0, 100), bar(600, 100, 120, 100, 100), flat(1200, 100)];
    expect(backtest(candles, stopEntry).trades[0].entry_price).toBe(110);
    const lower = [bar(600, 100, 105, 100, 105), bar(900, 112, 120, 112, 120)];
    expect(backtest(candles, stopEntry, undefined, lower).trades[0].entry_price).toBe(112);
  });

  it("falls back to the chart bar where the lower timeframe has no data and reports coverage", () => {
    const partial = backtest(chart, r, undefined, [bar(0, 100, 100, 100, 100)]);
    expect(partial.trades[0]).toMatchObject({ exit_price: 95, reason: "stop" });
    expect(partial.intrabar).toEqual({ covered: 1, total: 4 });
    expect(backtest(chart, r).intrabar).toBeUndefined();
    expect(intrabarCover(chart, [up, down])).toEqual({ covered: 1, total: 4 });
    expect(barStep(chart)).toBe(600);
  });
});
