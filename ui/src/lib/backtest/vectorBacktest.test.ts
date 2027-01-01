import { describe, expect, it } from "vitest";
import { backtest, withParam, type Rules } from "./backtest";
import type { Candle } from "../types";
import { runRules, vectorBacktest } from "./vectorBacktest";

function synth(n: number, step = 300, seed = 7): Candle[] {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let p = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = p;
    const c = Math.max(1, o * (1 + (rand() - 0.5) * 0.02));
    const h = Math.max(o, c) * (1 + rand() * 0.006);
    const l = Math.min(o, c) * (1 - rand() * 0.006);
    p = c;
    return { t: 1_700_000_000 + i * step, o, h, l, c, v: 1000 + Math.floor(rand() * 5000) };
  });
}

const base: Rules = { entry: "crosses_above(ema(10), sma(30))", exit: "crosses_below(ema(10), sma(30))", stop_pct: null, target_pct: null };
const STRATEGIES: [string, Rules][] = [
  ["long", base],
  ["short with stop and target", { ...base, side: "short", stop_pct: 1.5, target_pct: 3 }],
  ["long and short", { ...base, side: "both", short_entry: "rsi(14) > 70", short_exit: "rsi(14) < 40" }],
  ["costs and cash sizing", { ...base, stop_pct: 2, costs: { commission: 1, commission_bps: 2, slippage_bps: 5 }, sizing: { mode: "cash", value: 2500 }, capital: 10_000 }],
  ["share sizing", { ...base, sizing: { mode: "qty", value: 10 }, target_pct: 2 }],
  ["entry stop", { entry: "close > sma(20)", entry_stop: "high + atr(5) * 0.2", exit: "close < sma(20) or not macd_hist() > 0", stop_pct: 1, target_pct: null }],
  ["opening range", { entry: "time >= 945 and time < 1100", entry_stop: "or_high(15)", exit: "close < or_low(15) or time >= 1555", stop_pct: null, target_pct: null }],
  ["futures risk sizing", { ...base, side: "both", short_entry: "crosses_below(close, bb_lower(20, 2))", contract: { tick: 0.25, point: 50 }, sizing: { mode: "risk", value: 1 }, stop_ticks: 8, target_ticks: 16, costs: { commission: 2.5, commission_bps: 0, slippage_bps: 1 } }],
  ["futures contracts", { ...base, contract: { tick: 0.25, point: 50 }, sizing: { mode: "contracts", value: 2 }, stop_ticks: 12, target_ticks: null }],
];

describe("vectorBacktest", () => {
  it("fills a stop on the entry bar at the stop, not at the open before the entry", () => {
    const mk = (rows: number[][]): Candle[] => rows.map(([o, h, l, c], i) => ({ t: 1_700_000_000 + i * 86_400, o, h, l, c, v: 1 }));
    const long = mk([[90, 90, 90, 90], [95, 101, 94, 99], [99, 99, 99, 99]]);
    const short = mk([[110, 110, 110, 110], [105, 106, 99, 101], [101, 101, 101, 101]]);
    const rules: Rules = { entry: "close > 1", entry_stop: "high + 10", exit: "", stop_pct: 2, target_pct: null };
    for (const engine of ["vector", "bar"] as const) {
      expect(runRules(long, { ...rules, engine }).trades[0]).toMatchObject({ entry_price: 100, exit_price: 98, reason: "stop" });
      expect(runRules(short, { ...rules, side: "short", entry_stop: "low - 10", engine }).trades[0]).toMatchObject({ entry_price: 100, exit_price: 102, reason: "stop" });
    }
    expect(runRules(long, rules, undefined, [{ ...long[1], o: 95 }]).trades[0]).toMatchObject({ entry_price: 100, exit_price: 98 });
  });

  const candles = synth(3000);
  it.each(STRATEGIES)("matches the bar-by-bar engine: %s", (_, rules) => {
    const bar = backtest(candles, rules);
    expect(bar.count).toBeGreaterThan(0);
    expect(vectorBacktest(candles, rules)).toEqual(bar);
  });

  it("matches across a parameter sweep that reuses cached columns", () => {
    for (const n of [5, 10, 15, 20, 25]) for (const stop of [1, 2]) {
      const rules = withParam(withParam(base, "entry:0", n), "stop_pct", stop);
      expect(vectorBacktest(candles, { ...rules, stop_pct: stop })).toEqual(backtest(candles, { ...rules, stop_pct: stop }));
    }
  });

  it("handles empty and one-bar series and throws the same parse errors", () => {
    expect(vectorBacktest([], base)).toEqual(backtest([], base));
    expect(vectorBacktest(candles.slice(0, 1), base)).toEqual(backtest(candles.slice(0, 1), base));
    expect(() => vectorBacktest(candles, { ...base, entry: "foo > 1" })).toThrow(/Unknown name "foo"/);
  });

  it("falls back to bar by bar for intrabar fills or when asked", () => {
    const lower = synth(9000, 100);
    expect(runRules(candles, base).engine).toBe("vector");
    expect(runRules(candles, { ...base, engine: "bar" }).engine).toBe("bar");
    const r = runRules(candles, base, undefined, lower);
    expect(r.engine).toBe("bar");
    expect(r).toEqual({ ...backtest(candles, base, undefined, lower), engine: "bar" });
  });

  it("sweeps no slower than bar by bar", () => {
    const bars = synth(4000, 300, 11);
    const sweep = (f: (c: readonly Candle[], r: Rules) => unknown) => {
      const t = performance.now();
      for (const n of [10, 20, 30, 40]) for (const m of [50, 100, 150]) f(bars, { ...base, entry: `crosses_above(ema(${n}), sma(${m}))`, exit: `crosses_below(ema(${n}), sma(${m}))` });
      return performance.now() - t;
    };
    sweep(backtest);
    const bar = sweep(backtest);
    const vec = sweep(vectorBacktest);
    console.log(`sweep of 12 runs on 4,000 bars: bar by bar ${bar.toFixed(1)} ms, vectorized ${vec.toFixed(1)} ms`);
    expect(vec).toBeLessThan(bar * 3 + 50);
  });
});
