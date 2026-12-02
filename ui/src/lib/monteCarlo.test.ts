import { describe, expect, it } from "vitest";
import type { Report, Trade } from "./backtest";
import { monteCarlo, mulberry32, percentile } from "./monteCarlo";

const trade = (return_pct: number): Trade => ({ entry_time: 0, entry_price: 1, exit_time: 1, exit_price: 1, return_pct, reason: "signal" });
const report = (returns: number[]): Report => ({
  side: "long",
  trades: returns.map(trade),
  count: returns.length,
  win_rate: null,
  total_return: (returns.reduce((a, r) => a * (1 + r / 100), 1) - 1) * 100,
  max_drawdown: 0,
  buy_hold: 0,
  avg_trade: null,
  profit_factor: null,
  sharpe: null,
  curve: [],
});
const mixed = Array.from({ length: 60 }, (_, i) => (i % 3 === 0 ? -4 : 3));

describe("monteCarlo", () => {
  it("is deterministic for the same report", () => {
    expect(monteCarlo(report(mixed))).toEqual(monteCarlo(report(mixed)));
    expect(monteCarlo(report(mixed), 200, "bootstrap", 1)!.profit).not.toEqual(monteCarlo(report(mixed), 200, "bootstrap", 2)!.profit);
  });

  it("orders percentiles and bounds drawdowns", () => {
    const m = monteCarlo(report(mixed), 500)!;
    expect(m.sims).toBe(500);
    expect(m.capped).toBe(false);
    expect(m.profit).toEqual([...m.profit].sort((a, b) => a - b));
    expect(m.drawdown_worst).toBeGreaterThanOrEqual(m.drawdown_p95);
    expect(m.drawdown_p95).toBeGreaterThan(0);
    expect(m.loss_chance).toBeGreaterThanOrEqual(0);
    expect(m.loss_chance).toBeLessThanOrEqual(100);
    expect(m.fan.steps[0]).toBe(0);
    expect(m.fan.steps.at(-1)).toBe(60);
    expect(m.fan.bands).toHaveLength(5);
    expect(m.fan.bands[2][0]).toBe(1);
  });

  it("keeps the final profit fixed when only the order is shuffled", () => {
    const m = monteCarlo(report(mixed), 300, "shuffle")!;
    const total = report(mixed).total_return;
    for (const p of m.profit) expect(p).toBeCloseTo(total, 6);
    expect(m.loss_chance).toBe(0);
  });

  it("counts every losing path and the worst drawdown of an all-loss series", () => {
    const m = monteCarlo(report(Array(10).fill(-10)), 100)!;
    expect(m.loss_chance).toBe(100);
    expect(m.drawdown_worst).toBeCloseTo((1 - 0.9 ** 10) * 100);
  });

  it("caps simulations for very long trade lists", () => {
    const m = monteCarlo(report(Array(100_000).fill(0.1)), 1000)!;
    expect(m.capped).toBe(true);
    expect(m.sims).toBe(20);
  });

  it("returns null without trades", () => {
    expect(monteCarlo(report([]))).toBeNull();
  });
});

describe("helpers", () => {
  it("interpolates percentiles and draws uniform numbers", () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([0, 10], 95)).toBeCloseTo(9.5);
    const rand = mulberry32(7);
    const xs = Array.from({ length: 1000 }, rand);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
  });
});
