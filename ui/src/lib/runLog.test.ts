import { describe, expect, it } from "vitest";
import type { Report } from "./backtest";
import { addRun, baselineOf, cleanRuns, compareValues, makeRun, sortValue, metricDelta, paramDiff, paramsFutures, paramsInputs, paramsRules, pinRun, pineParams, pointAt, rulesParams, scriptName, MAX_RUNS_KEPT, type RunEntry } from "./runLog";

const report = (total: number, dd = 5): Report => ({
  side: "long",
  trades: [],
  count: 3,
  win_rate: 50,
  total_return: total,
  max_drawdown: dd,
  buy_hold: 0,
  avg_trade: null,
  profit_factor: Infinity,
  sharpe: 1,
  curve: Array.from({ length: 1000 }, (_, i) => ({ t: i * 60, equity: 1 + i / 1000, drawdown: 0 })),
});
const candles = [{ t: 0, o: 1, h: 1, l: 1, c: 1, v: 0 }, { t: 600, o: 1, h: 1, l: 1, c: 1, v: 0 }];
const run = (id: number, params = { a: 1 }, total = 10) => makeRun({ id, time: id, symbol: "AAPL", mode: "rules", params, report: report(total), candles });

describe("runLog", () => {
  it("builds an entry with a thinned curve and finite metrics", () => {
    const r = run(1);
    expect(r.curve.length).toBeLessThanOrEqual(301);
    expect(r.metrics.profit_factor).toBeNull();
    expect([r.bars, r.from, r.to]).toEqual([2, 0, 600]);
  });

  it("diffs only changed keys", () => {
    expect(paramDiff({ a: 1, b: "x" }, { a: 2, b: "x", c: true })).toEqual([{ key: "a", from: 1, to: 2 }, { key: "c", from: undefined, to: true }]);
  });

  it("round-trips rules through the parameter map", () => {
    const rules = { entry: "close > 1", exit: "", entry_stop: "", short_entry: "", short_exit: "", side: "both" as const, stop_pct: 5, target_pct: null, capital: 1000, sizing: { mode: "cash" as const, value: 50 }, costs: { commission: 1, commission_bps: 2, slippage_bps: 3 } };
    expect(paramsRules(rulesParams(rules))).toEqual(rules);
  });

  it("restores the futures setup of a saved run", () => {
    const run = { entry: "close > 1", exit: "", stop_pct: null, target_pct: null, contract: { tick: 0.25, point: 50 }, stop_ticks: 8, target_ticks: null, sizing: { mode: "risk" as const, value: 500 } };
    expect(paramsFutures(rulesParams(run))).toEqual({ on: true, tick: 0.25, point: 50, stop_ticks: 8, target_ticks: null, sizing: "risk", size: 500 });
    expect(paramsFutures(rulesParams({ ...run, contract: undefined }))).toBeNull();
  });

  it("keeps the inputs of a script that imports a library", () => {
    const libraries = { my: '//@version=6\nlibrary("my")\nexport f(float x) => x * 2\n' };
    const src = '//@version=6\nstrategy("t")\nimport me/my/1 as m\nlen = input.int(5, "Len")\nplot(m.f(close) + len)\n';
    const id = Object.keys(pineParams(src, {}, libraries)).find((x) => x !== "script" && x !== "hash")!;
    expect(paramsInputs(src, pineParams(src, { [id]: 9 }, libraries), libraries)).toEqual({ [id]: 9 });
  });

  it("maps pine inputs and names scripts", () => {
    const src = `//@version=5\nstrategy("Cross", overlay=true)\nlen = input.int(20, "Length")\nif close > ta.sma(close, len)\n    strategy.entry("L", strategy.long)\n`;
    const p = pineParams(src, {});
    expect(p.script).toBe("Cross");
    expect(Object.values(p)).toContain(20);
    const id = Object.keys(p).find((k) => p[k] === 20)!;
    expect(paramsInputs(src, { ...p, [id]: 30 })).toEqual({ [id]: 30 });
    expect(paramsInputs(src, p)).toEqual({});
    expect(scriptName("// c\nfoo = 1")).toBe("foo = 1");
  });

  it("skips a duplicate of the newest run and keeps the pinned baseline", () => {
    let list: RunEntry[] = [run(1)];
    expect(addRun(list, run(2))).toBe(list);
    list = pinRun(list, 1);
    for (let i = 2; i < MAX_RUNS_KEPT + 10; i++) list = addRun(list, run(i, { a: i }));
    expect(list.length).toBe(MAX_RUNS_KEPT);
    expect(list.some((r) => r.id === 1 && r.pinned)).toBe(true);
    expect(baselineOf(list)?.id).toBe(1);
    expect(baselineOf([run(3), run(2)])?.id).toBe(2);
  });

  it("colours drawdown deltas inverted", () => {
    const base = makeRun({ id: 1, time: 1, symbol: "A", mode: "rules", params: {}, report: report(10, 5), candles });
    const worse = makeRun({ id: 2, time: 2, symbol: "A", mode: "rules", params: {}, report: report(12, 8), candles });
    expect(metricDelta("total_return", worse, base)).toEqual({ delta: 2, tone: "up" });
    expect(metricDelta("max_drawdown", worse, base)).toEqual({ delta: 3, tone: "down" });
  });

  it("reads points by position or time", () => {
    const c = [{ t: 0, equity: 1, drawdown: 0 }, { t: 10, equity: 2, drawdown: 0 }, { t: 100, equity: 3, drawdown: 0 }];
    expect(pointAt(c, 0.5)?.equity).toBe(2);
    expect(pointAt(c, 0, 70)?.equity).toBe(3);
  });

  it("cleans stored runs", () => {
    const a = { ...run(1), pinned: true };
    const b = { ...run(2), pinned: true, params: { a: 1, bad: {} } };
    const out = cleanRuns([a, b, null, { id: "x" }]);
    expect(out.map((r) => r.pinned)).toEqual([true, false]);
    expect(out[1].params).toEqual({ a: 1 });
    expect(cleanRuns("nope")).toEqual([]);
  });

  it("compares sort values: numbers numerically, text by locale, missing last", () => {
    const sortNums = (v: (number | null)[], desc = false) => [...v].sort((a, b) => compareValues(a, b, desc));
    expect(sortNums([10, null, 2, 33, NaN])).toEqual([2, 10, 33, null, NaN]);
    expect(sortNums([10, null, 2, Infinity], true)).toEqual([Infinity, 10, 2, null]);
    expect(["b", "", "a", undefined, "C"].sort((a, b) => compareValues(a, b))).toEqual(["a", "b", "C", "", undefined]);
    const r = { ...run(5), label: "x" };
    expect([sortValue(r, "time"), sortValue(r, "symbol"), sortValue(r, "label"), sortValue(r, "total_return")]).toEqual([5, "AAPL", "x", 10]);
  });

  it("keeps the AI source tag and loads runs without one", () => {
    const ai = makeRun({ id: 3, time: 3, symbol: "AAPL", mode: "rules", params: {}, report: report(1), candles, source: "ai" });
    const out = cleanRuns([ai, run(1), { ...run(2), source: "robot" }]);
    expect(out.map((r) => r.source)).toEqual(["ai", undefined, undefined]);
    expect("source" in run(1)).toBe(false);
  });
});
