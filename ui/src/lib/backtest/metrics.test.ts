import { describe, expect, it } from "vitest";
import { backtest, sharpe, summarize, type Report, type Trade } from "./backtest";
import { equityReturns, moreMetrics, sortino } from "./metrics";
import type { Candle } from "../types";

const DAY = 86_400;
const trade = (entry: number, exit: number, return_pct: number, pnl?: number): Trade => ({ entry_time: entry, entry_price: 1, exit_time: exit, exit_price: 1, return_pct, reason: "signal", pnl });
const report = (trades: Trade[], equities: number[], total_return: number, max_drawdown: number, step = DAY): Report => ({
  side: "long",
  trades,
  count: trades.length,
  win_rate: null,
  total_return,
  max_drawdown,
  buy_hold: 0,
  avg_trade: null,
  profit_factor: null,
  sharpe: null,
  curve: equities.map((equity, i) => ({ t: i * step, equity, drawdown: 0 })),
});

describe("moreMetrics", () => {
  it("handles more trades than fit in one function call", () => {
    const trades = Array.from({ length: 300_000 }, (_, i) => ({ entry_time: i, entry_price: 1, exit_time: i + 1, exit_price: 1, return_pct: i % 2 ? 2 : -1, reason: "signal" as const }));
    const m = moreMetrics(summarize("long", trades, [], [], 1));
    expect([m.largest_win, m.largest_loss]).toEqual([2, -1]);
  });

  it("derives trade statistics, streaks and exposure", () => {
    const trades = [trade(0, 2 * DAY, 10, 100), trade(3 * DAY, 4 * DAY, 20, 200), trade(5 * DAY, 6 * DAY, -5, -50), trade(6 * DAY, 8 * DAY, -10, -100), trade(8 * DAY, 9 * DAY, -1, -10)];
    const m = moreMetrics(report(trades, [1, 1.1, 1.1, 1.2, 1.3, 1.2, 1.1, 1, 1.05, 1.1], 14, 23));
    expect(m.expectancy).toBeCloseTo(2.8);
    expect(m.expectancy_cash).toBeCloseTo(28);
    expect(m.avg_win).toBeCloseTo(15);
    expect(m.avg_loss).toBeCloseTo(-16 / 3);
    expect(m.payoff).toBeCloseTo(15 / (16 / 3));
    expect(m.win_streak).toBe(2);
    expect(m.loss_streak).toBe(3);
    expect(m.largest_win).toBe(20);
    expect(m.largest_loss).toBe(-10);
    expect(m.avg_bars).toBeCloseTo(7 / 5);
    expect(m.avg_seconds).toBeCloseTo((7 / 5) * DAY);
    expect(m.exposure).toBeCloseTo(70);
    expect(m.recovery).toBeCloseTo(14 / 23);
    expect(m.cagr).toBeNull();
    expect(m.calmar).toBeNull();
  });

  it("returns nulls for an empty report", () => {
    const m = moreMetrics(report([], [], 0, 0));
    expect(m).toMatchObject({ sortino: null, expectancy: null, expectancy_cash: null, payoff: null, win_streak: 0, loss_streak: 0, largest_win: null, avg_bars: null, exposure: null, recovery: null, cagr: null });
  });

  it("annualizes CAGR and Calmar over a long enough curve", () => {
    const m = moreMetrics(report([trade(0, DAY, 21, 210)], [1, 1.21, 1.21], 21, 10, 365.25 * DAY));
    expect(m.cagr).toBeCloseTo(10);
    expect(m.calmar).toBeCloseTo(1);
    expect(m.expectancy_cash).toBe(210);
  });

  it("leaves currency expectancy null when trades carry no profit", () => {
    expect(moreMetrics(report([trade(0, DAY, 5)], [1, 1.05], 5, 0)).expectancy_cash).toBeNull();
  });
});

describe("sortino", () => {
  it("has no Sharpe or Sortino once the account is wiped out", () => {
    const curve = [1, 0.4, -0.5, -0.7].map((equity, i) => ({ t: i * 86_400, equity, drawdown: 1 - equity }));
    expect([sharpe(curve), sortino(curve)]).toEqual([null, null]);
  });

  it("annualizes like Sharpe and only penalizes downside", () => {
    const curve = [1, 1.02, 1.01, 1.04, 1.03, 1.06].map((equity, i) => ({ t: i * DAY, equity, drawdown: 0 }));
    expect(sortino(curve)!).toBeGreaterThan(sharpe(curve)!);
    expect(sortino(curve.map((p, i) => ({ ...p, equity: 1 + i * 0.01 })))).toBeNull();
    expect(sortino(curve.slice(0, 2))).toBeNull();
  });
});

describe("equityReturns", () => {
  it("rebuilds per-trade account returns that compound to the total", () => {
    const bars: Candle[] = [10, 10, 11, 12, 11, 10, 11, 13, 12, 12].map((c, i) => ({ t: i * DAY, o: c, h: c, l: c, c, v: 1 }));
    const r = backtest(bars, { entry: "close <= 11", exit: "close >= 12", stop_pct: null, target_pct: null, capital: 5000, sizing: { mode: "percent", value: 50 } });
    expect(r.count).toBeGreaterThan(1);
    const eq = equityReturns(r);
    expect((eq.reduce((a, x) => a * (1 + x), 1) - 1) * 100).toBeCloseTo(r.total_return, 9);
    expect(eq[0]).toBeCloseTo(r.trades[0].return_pct / 200, 9);
  });

  it("uses trade returns directly when trades carry no profit", () => {
    expect(equityReturns(report([trade(0, DAY, 5), trade(DAY, 2 * DAY, -2)], [1, 1.05, 1.03], 2.9, 2))).toEqual([0.05, -0.02]);
  });
});
