import { describe, expect, it } from "vitest";
import type { CurvePoint, Report, Trade } from "./backtest";
import { capitalOf, portfolio, strategyPnl } from "./dashboard";
import { DEFAULT_STARTING_CASH } from "../paper/paper";
import type { SavedStrategy } from "./strategyLib";

const DAY = 86_400;
const pt = (day: number, equity: number, drawdown = 0): CurvePoint => ({ t: day * DAY, equity, drawdown });
const report = (curve: CurvePoint[], trades: Partial<Trade>[] = []): Report => ({
  side: "long",
  trades: trades as Trade[],
  count: trades.length,
  win_rate: null,
  total_return: ((curve[curve.length - 1]?.equity ?? 1) - 1) * 100,
  max_drawdown: curve.reduce((m, p) => Math.max(m, p.drawdown), 0) * 100,
  buy_hold: 0,
  avg_trade: null,
  profit_factor: null,
  sharpe: null,
  curve,
});

describe("strategyPnl", () => {
  it("measures money P&L and changes over the last day, week and month", () => {
    const curve = Array.from({ length: 41 }, (_, i) => pt(i, 1 + i / 100));
    const p = strategyPnl(report(curve, [{ reason: "signal" }, { reason: "end" }]), 10_000);
    expect(p.pnl).toBeCloseTo(4_000);
    expect(p.day).toBeCloseTo(100);
    expect(p.week).toBeCloseTo(700);
    expect(p.month).toBeCloseTo(3_000);
    expect([p.trades, p.open, p.total_return]).toEqual([2, true, expect.closeTo(40)]);
    expect(p.curve.length).toBeLessThanOrEqual(60);
    expect(p.curve.at(-1)).toEqual(curve.at(-1));
  });

  it("leaves a change null when the curve is shorter than its span", () => {
    const p = strategyPnl(report([pt(0, 1), pt(3, 1.1)], [{ reason: "stop" }]), 1_000);
    expect([p.day, p.week, p.month, p.open]).toEqual([expect.closeTo(100), null, null, false]);
    expect(strategyPnl(report([]), 1_000)).toMatchObject({ pnl: 0, day: null, open: false });
  });
});

describe("portfolio", () => {
  it("merges curves, carries equity forward and holds capital before a first bar", () => {
    const a = { capital: 1_000, curve: [pt(0, 1), pt(1, 1.1), pt(3, 1.2)] };
    const b = { capital: 3_000, curve: [pt(2, 1), pt(3, 0.9)] };
    const p = portfolio([a, b]);
    expect(p.curve.map((c) => c.t / DAY)).toEqual([0, 1, 2, 3]);
    expect(p.curve.map((c) => +(c.equity * p.capital).toFixed(2))).toEqual([4_000, 4_100, 4_100, 3_900]);
    expect(p.capital).toBe(4_000);
    expect(p.pnl).toBeCloseTo(-100);
    expect(p.total_return).toBeCloseTo(-2.5);
    expect(p.max_drawdown).toBeCloseTo((1 - 3_900 / 4_100) * 100);
    expect(p.shares[0]).toBeCloseTo(-2);
    expect(p.shares[1]).toBeCloseTo(3);
  });

  it("is flat and empty with no runs", () => {
    expect(portfolio([])).toEqual({ curve: [], capital: 0, pnl: 0, total_return: 0, max_drawdown: 0, shares: [] });
  });
});

describe("capitalOf", () => {
  it("uses the rules capital, else the default", () => {
    const s = { mode: "rules", rules: { entry: "", exit: "", stop_pct: null, target_pct: null, capital: 5_000 } } as SavedStrategy;
    expect(capitalOf(s)).toBe(5_000);
    expect(capitalOf({ ...s, mode: "pine" })).toBe(DEFAULT_STARTING_CASH);
    expect(capitalOf({ ...s, rules: null })).toBe(DEFAULT_STARTING_CASH);
  });
});
