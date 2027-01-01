import { describe, expect, it } from "vitest";
import { grid, steps, type SweepRow } from "./backtest";
import { pineInputs } from "../pine/pine";
import { axisText, axisValue, bestRow, defaultRange, labelEvery, pineAxes, ruleAxes, spread } from "./sweepTune";

const SCRIPT = `//@version=5
strategy("Tune", overlay=true)
len = input.int(20, "Length", minval=5, maxval=30)
mult = input.float(2.5, "Multiplier", step=0.5)
legacy = input(14, "Legacy")
ratio = input(1.5, "Ratio")
show = input.bool(true, "Filter")
kind = input.string("EMA", "Type", options=["EMA", "SMA"])
pick = input.int(10, "Pick", options=[5, 10, 20])
src = input.source(close, "Source")
`;

const row = (values: number[], sharpe: number | null, total_return = 0, max_drawdown = 0): SweepRow => ({ values, total_return, profit_factor: null, sharpe, max_drawdown, win_rate: null, count: 3 });

describe("sweep tuning", () => {
  const axes = pineAxes(pineInputs(SCRIPT), { mult: 3 });

  it("sweeps every numeric Pine input and treats bool and options as discrete axes", () => {
    expect(axes.map((a) => a.id)).toEqual(["len", "mult", "legacy", "ratio", "show", "kind", "pick"]);
    expect(axes[0]).toMatchObject({ label: "Length", value: 20, int: true, min: 5, max: 30 });
    expect(axes[1]).toMatchObject({ value: 3, int: false, step: 0.5 });
    expect(axes[2]).toMatchObject({ value: 14, int: true });
    expect(axes[3]).toMatchObject({ value: 1.5, int: false });
    expect(axes[4]).toMatchObject({ value: 1, choices: [false, true] });
    expect(axes[5]).toMatchObject({ value: 0, choices: ["EMA", "SMA"] });
    expect(axes[6]).toMatchObject({ value: 1, choices: [5, 10, 20] });
  });

  it("picks default ranges inside minval and maxval with the input's step", () => {
    expect(defaultRange(axes[0])).toEqual({ from: 10, to: 30, step: 2 });
    expect(defaultRange(axes[1])).toEqual({ from: 0.5, to: 5.5, step: 0.5 });
    expect(defaultRange(axes[3])).toEqual({ from: 1, to: 2, step: 0.1 });
    expect(defaultRange(axes[5])).toEqual({ from: 0, to: 1, step: 1 });
    expect(defaultRange(ruleAxes([{ id: "entry:0", label: "SMA", value: 50 }])[0])).toEqual({ from: 25, to: 75, step: 5 });
  });

  it("spreads a range to 32 values so two axes make 1,024 runs", () => {
    const a = spread(defaultRange(axes[2]), 32, axes[2]);
    const b = spread(defaultRange(axes[1]), 32, axes[1]);
    expect(steps(a)).toHaveLength(32);
    expect(steps(b)).toHaveLength(32);
    expect(grid([a, b], 1024).points).toHaveLength(1024);
    expect(spread(defaultRange(axes[0]), 32, axes[0])).toEqual({ from: 10, to: 30, step: 1 });
    expect(spread(defaultRange(axes[4]), 32, axes[4])).toEqual({ from: 0, to: 1, step: 1 });
  });

  it("maps discrete axis indexes back to input values", () => {
    expect(axisValue(axes[5], 1)).toBe("SMA");
    expect(axisValue(axes[0], 12)).toBe(12);
    expect(axisText(axes[4], 0)).toBe("Off");
    expect(axisText(axes[6], 2)).toBe("20");
  });

  it("finds the best Sharpe, breaking ties on return then drawdown and skipping missing Sharpe", () => {
    expect(bestRow([row([1], null), row([2], 0.4), row([3], 1.2, 5, 9), row([4], 1.2, 5, 3), row([5], NaN), row([6], 1.2, 2)])!.values).toEqual([4]);
    expect(bestRow([row([1], null)])).toBeNull();
    expect(bestRow([row([1], -0.5), row([2], -0.2)])!.values).toEqual([2]);
  });

  it("thins axis labels to about eight", () => {
    expect(labelEvery(32)).toBe(4);
    expect(labelEvery(6)).toBe(1);
  });
});
