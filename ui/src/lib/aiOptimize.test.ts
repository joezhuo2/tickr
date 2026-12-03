import { describe, expect, it } from "vitest";
import { GOALS, MAX_USER, bestStep, bounds, metric, normalise, optimizePrompt, parseStep, savedRuns, score, seen, type Metrics, type OptStep } from "./aiOptimize";
import type { Axis } from "./sweepTune";
import type { RunEntry } from "./runLog";

const axes: Axis[] = [
  { id: "p0", label: "SMA period", value: 20, int: true },
  { id: "stop", label: "Stop %", value: 2, int: false, min: 0.5, max: 10, step: 0.5 },
  { id: "kind", label: "MA type", value: 0, choices: ["SMA", "EMA", "WMA"] },
];
const m = (o: Partial<Metrics> = {}): Metrics => ({ total_return: 10, profit_factor: 1.5, sharpe: 1, max_drawdown: 5, win_rate: 50, count: 30, ...o });
const step = (n: number, values: Record<string, number>, o: Partial<Metrics> = {}): OptStep => ({ step: n, values, metrics: m(o), reason: "" });

describe("parseStep", () => {
  it("clamps, snaps, drops unknown ids and keeps missing axes", () => {
    const p = parseStep('Sure: {"values":{"p0":23.6,"stop":99,"nope":4},"reason":"  try longer  ","done":false}', axes);
    expect(p).toEqual({ values: { p0: 24, stop: 10, kind: 0 }, reason: "try longer", done: false });
  });
  it("snaps stops to the step and choices to a valid index", () => {
    const p = parseStep('{"values":{"stop":2.7,"kind":7.4}}', axes);
    expect(typeof p !== "string" && p.values).toEqual({ p0: 20, stop: 2.5, kind: 2 });
    const q = parseStep('{"values":{"kind":"EMA"}}', axes);
    expect(typeof q !== "string" && q.values.kind).toBe(1);
  });
  it("accepts done without values and rejects junk", () => {
    expect(parseStep('{"done":true,"reason":"flat"}', axes)).toEqual({ values: { p0: 20, stop: 2, kind: 0 }, reason: "flat", done: true });
    expect(typeof parseStep("no json here", axes)).toBe("string");
    expect(typeof parseStep('{"reason":"x"}', axes)).toBe("string");
  });
});

describe("score, bestStep and seen", () => {
  it("reads each goal's metric and ignores runs with no trades", () => {
    expect(metric(m(), "sharpe")).toBe(1);
    expect(metric(m(), "return_dd")).toBe(2);
    expect(metric(m({ max_drawdown: 0 }), "return_dd")).toBe(10);
    expect(metric(m({ count: 0 }), "total_return")).toBeNull();
    expect(score(m({ count: 0 }), { total_return: 1, max_drawdown: 1 })).toBeNull();
    expect(score(m(), {})).toBeNull();
  });
  it("scales metrics to 0..1, inverting drawdown", () => {
    expect(normalise(0, "sharpe")).toBe(0.5);
    expect(normalise(2, "sharpe")).toBe(0.75);
    expect(normalise(Infinity, "profit_factor")).toBe(1);
    expect(normalise(0, "max_drawdown")).toBe(0.5);
    expect(normalise(20, "max_drawdown")).toBe(0.25);
    for (const v of [-1e6, -50, 0, 50, 1e6]) expect(normalise(v, "total_return")).toBeGreaterThan(0), expect(normalise(v, "total_return")).toBeLessThan(1);
  });
  it("averages normalised metrics by weight", () => {
    expect(score(m({ sharpe: 2 }), { sharpe: 3 })).toBe(0.75);
    expect(score(m({ sharpe: 2, max_drawdown: 20 }), { sharpe: 1, max_drawdown: 1 })).toBe(0.5);
    expect(score(m({ sharpe: 2, max_drawdown: 20 }), { sharpe: 3, max_drawdown: 1 })).toBeCloseTo(0.625);
  });
  it("ranks a single goal the same way as its raw metric", () => {
    const vals = [-3, 0.2, 700, 1, 12, 0.5];
    for (const g of GOALS) {
      const field = g.key === "return_dd" ? "total_return" : g.key;
      const h = vals.map((v, i) => step(i, { p0: i }, { [field]: g.key === "count" || g.low ? Math.abs(v) + 1 : v }));
      const raw = h.map((s) => (g.low ? -1 : 1) * metric(s.metrics, g.key)!);
      const byRaw = [...h].sort((a, b) => raw[b.step] - raw[a.step]).map((s) => s.step);
      const byScore = [...h].sort((a, b) => score(b.metrics, { [g.key]: 1 })! - score(a.metrics, { [g.key]: 1 })!).map((s) => s.step);
      expect(byScore).toEqual(byRaw);
      expect(bestStep(h, { [g.key]: 1 })?.step).toBe(byRaw[0]);
    }
  });
  it("picks the best step and spots repeats", () => {
    const h = [step(0, { p0: 20 }), step(1, { p0: 24 }, { sharpe: 2, total_return: 5 }), step(2, { p0: 30 }, { sharpe: null })];
    expect(bestStep(h, { sharpe: 1 })?.step).toBe(1);
    expect(bestStep(h, { total_return: 1 })?.step).toBe(0);
    expect(bestStep([step(0, {}, { count: 0, sharpe: 99 }), step(1, {}, { sharpe: -5 })], { sharpe: 1 })?.step).toBe(1);
    expect(seen(h, { p0: 24 })).toBe(true);
    expect(seen(h, { p0: 25 })).toBe(false);
  });
});

describe("optimizePrompt", () => {
  it("lists axes, goal and history", () => {
    const { system, user } = optimizePrompt(axes, [step(0, { p0: 20, stop: 2, kind: 0 })], { profit_factor: 2, max_drawdown: 1 });
    expect(system).toContain('"done"');
    expect(user).toContain("weighted average of Profit factor weight 2, Max drawdown (lower is better) weight 1");
    expect(user).toContain(",trades,score\n");
    expect(user).toContain("stop (Stop %): current 2; number, min 0.5, max 10, step 0.5");
    expect(user).toContain("choices 0=SMA, 1=EMA, 2=WMA");
    expect(user).toContain("0,20,2,0,10,1,1.5,5,50,30");
    expect(bounds(axes[0])).toEqual({ min: 2, max: 60, step: 2 });
  });
  it("summarises saved runs best first and bounded", () => {
    const entry = (id: number, sharpe: number | null, count: number) => ({ id, metrics: { total_return: 5, profit_factor: 1.2, sharpe, max_drawdown: 4, win_rate: 50, count }, params: { p: id } }) as unknown as RunEntry;
    const text = savedRuns([entry(1, 0.5, 30), entry(2, 9, 0), entry(3, 2, 30), entry(4, 1, 30)], { sharpe: 1 }, (r) => `p=${r.params.p}`, 3);
    const lines = text.split("\n").slice(2);
    expect(lines.map((l) => l.split(",").pop())).toEqual(["p=3", "p=4", "p=1"]);
    expect(savedRuns([], { sharpe: 1 }, () => "")).toBe("");
    const { user } = optimizePrompt(axes, [], { sharpe: 1 }, "", text);
    expect(user).toContain("Saved runs on this symbol, best first");
  });
  it("trims long histories but keeps the best and latest steps", () => {
    const h = Array.from({ length: 400 }, (_, i) => step(i, { p0: i, stop: 2, kind: 0 }, { sharpe: i === 5 ? 9 : 0.1 }));
    const { user } = optimizePrompt(axes, h, { sharpe: 1 }, "Your last reply was rejected.");
    expect(user.length).toBeLessThanOrEqual(MAX_USER);
    expect(user).toContain("\n5,5,");
    expect(user).toContain("\n399,399,");
    expect(user).not.toContain("\n100,100,");
    expect(user).toContain("older steps omitted");
    expect(user.endsWith("Your last reply was rejected.")).toBe(true);
  });
});
