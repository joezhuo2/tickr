import { describe, expect, it } from "vitest";
import { backtest, summarize, type Rules } from "./backtest";
import { inOutSample, runOos, splitCandles, walkForward, walkRuns, windows, type Runner } from "./walkForward";
import type { Candle } from "../types";

const DAY = 86_400;
const flat = (t: number, p: number): Candle => ({ t, o: p, h: p, l: p, c: p, v: 1 });
const rising = (n: number) => Array.from({ length: n }, (_, i) => flat(i * DAY, 100 + i));
const rules = (entry: string): Rules => ({ entry, exit: "", stop_pct: null, target_pct: null });
const rulesRun = (entry: string): Runner => (c) => backtest(c, rules(entry));

describe("splitCandles", () => {
  it("splits on a bar boundary and keeps a bar on each side", () => {
    expect(splitCandles(rising(10)).at).toBe(7);
    expect(splitCandles(rising(10), 0).at).toBe(1);
    expect(splitCandles(rising(10), 100).at).toBe(9);
    const { is, oos } = splitCandles(rising(10), 50);
    expect([is.length, oos.length]).toEqual([5, 5]);
  });
});

describe("runOos", () => {
  it("counts only equity and trades from the split bar on", () => {
    const c = rising(20);
    const r = runOos(rulesRun("close > 0"), c, 10, 20);
    expect(r.total_return).toBeCloseTo((c[19].c / c[9].c - 1) * 100);
    expect(r.count).toBe(0);
    expect(r.curve[0].t).toBe(c[10].t);
  });

  it("warms indicators up on the bars before the split", () => {
    const c = rising(40);
    const warm = runOos(rulesRun("close > sma(10)"), c, 20, 40);
    const cold = runOos(rulesRun("close > sma(10)"), c, 20, 40, undefined, 0);
    expect(warm.total_return).toBeGreaterThan(cold.total_return);
  });
});

describe("inOutSample", () => {
  it("reports both halves and the efficiency ratios", () => {
    const s = inOutSample(rising(100), rulesRun("close > 0"))!;
    expect(s.at).toBe(70);
    expect(s.is.total_return).toBeGreaterThan(0);
    expect(s.oos.total_return).toBeGreaterThan(0);
    expect(s.efficiency.annual).toBeCloseTo(s.annual.oos! / s.annual.is!);
    expect(inOutSample(rising(2), rulesRun("close > 0"))).toBeNull();
  });
});

describe("windows", () => {
  it("rolls or anchors the in-sample window ahead of each out-of-sample window", () => {
    const w = windows(100, 5, 70);
    expect(w[0]).toEqual({ is: [0, 70], oos: [70, 76] });
    expect(w[4]).toEqual({ is: [24, 94], oos: [94, 100] });
    expect(windows(100, 5, 70, true).every((x) => x.is[0] === 0)).toBe(true);
    expect(windows(10, 5, 90)).toEqual([]);
  });
});

describe("walkForward", () => {
  const growth: Runner = (c, o = {}) => {
    const g = 1 + (o.x ?? 1) / 1000;
    return summarize("long", [], c.map((b, i) => ({ t: b.t, equity: g ** (i + 1), drawdown: 0 })), c, g ** c.length);
  };

  it("picks the best in-sample values per fold and stitches the out-of-sample curve", async () => {
    const c = rising(100);
    const wins = windows(100, 5, 70);
    const seen: number[] = [];
    const r = (await walkForward(c, growth, wins, { ids: ["x"], points: [[1], [3], [2]] }, (d) => seen.push(d)))!;
    expect(seen.at(-1)).toBe(walkRuns(5, { ids: ["x"], points: [[1], [3], [2]] }));
    expect(r.folds.map((f) => f.values)).toEqual(Array(5).fill([3]));
    expect(r.curve.length).toBe(30);
    expect(r.oos.total_return).toBeCloseTo((1.003 ** 30 - 1) * 100);
    expect(r.curve[r.curve.length - 1].equity).toBeCloseTo(1.003 ** 30);
  });

  it("runs the fixed strategy when no sweep parameters are chosen", async () => {
    const r = (await walkForward(rising(100), growth, windows(100, 5, 70, true), { ids: [], points: [] }))!;
    expect(r.folds.every((f) => f.values == null)).toBe(true);
    expect(r.oos.total_return).toBeCloseTo((1.001 ** 30 - 1) * 100);
    expect(walkRuns(5, { ids: [], points: [] })).toBe(10);
  });
});
