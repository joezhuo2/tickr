import { describe, expect, it } from "vitest";
import { MAX_USER, bestStep, bounds, optimizePrompt, parseStep, score, seen, type Metrics, type OptStep } from "./aiOptimize";
import type { Axis } from "./sweepTune";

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
  it("scores each goal and ignores runs with no trades", () => {
    expect(score(m(), "sharpe")).toBe(1);
    expect(score(m(), "return_dd")).toBe(2);
    expect(score(m({ max_drawdown: 0 }), "return_dd")).toBe(10);
    expect(score(m({ count: 0 }), "total_return")).toBeNull();
  });
  it("picks the best step and spots repeats", () => {
    const h = [step(0, { p0: 20 }), step(1, { p0: 24 }, { sharpe: 2, total_return: 5 }), step(2, { p0: 30 }, { sharpe: null })];
    expect(bestStep(h, "sharpe")?.step).toBe(1);
    expect(bestStep(h, "total_return")?.step).toBe(0);
    expect(seen(h, { p0: 24 })).toBe(true);
    expect(seen(h, { p0: 25 })).toBe(false);
  });
});

describe("optimizePrompt", () => {
  it("lists axes, goal and history", () => {
    const { system, user } = optimizePrompt(axes, [step(0, { p0: 20, stop: 2, kind: 0 })], "profit_factor");
    expect(system).toContain('"done"');
    expect(user).toContain("maximise Profit factor");
    expect(user).toContain("stop (Stop %): current 2; number, min 0.5, max 10, step 0.5");
    expect(user).toContain("choices 0=SMA, 1=EMA, 2=WMA");
    expect(user).toContain("0,20,2,0,10,1,1.5,5,50,30");
    expect(bounds(axes[0])).toEqual({ min: 2, max: 60, step: 2 });
  });
  it("trims long histories but keeps the best and latest steps", () => {
    const h = Array.from({ length: 400 }, (_, i) => step(i, { p0: i, stop: 2, kind: 0 }, { sharpe: i === 5 ? 9 : 0.1 }));
    const { user } = optimizePrompt(axes, h, "sharpe", "Your last reply was rejected.");
    expect(user.length).toBeLessThanOrEqual(MAX_USER);
    expect(user).toContain("\n5,5,");
    expect(user).toContain("\n399,399,");
    expect(user).not.toContain("\n100,100,");
    expect(user).toContain("older steps omitted");
    expect(user.endsWith("Your last reply was rejected.")).toBe(true);
  });
});
