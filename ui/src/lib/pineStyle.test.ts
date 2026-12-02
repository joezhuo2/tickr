import { describe, expect, it } from "vitest";
import { pineInputs, runIndicator, runPine } from "./pine";
import { record, rows, SAMPLE, shown, styleItems, sweepable, tint, valueOf } from "./pineStyle";

const SCRIPT = `//@version=6
indicator("Demo", overlay=true)
len = input.int(10, "Length", minval=1, group="Average")
src = input.source(close, "Source", group="Average")
mult = input.float(2.0, "Multiplier", step=0.5, inline="band")
show = input.bool(true, "Show band", inline="band")
kind = input.string("EMA", "Type", options=["EMA", "SMA"])
avg = kind == "EMA" ? ta.ema(src, len) : ta.sma(src, len)
a = plot(avg, "Average", color=color.orange)
b = plot(show ? avg + mult : na, "Upper")
fill(a, b, color=color.new(color.orange, 80))
hline(100, "Par")
plotshape(ta.crossover(close, avg), title="Cross", style=shape.triangleup, location=location.belowbar)
bgcolor(close > avg ? color.new(color.green, 90) : na)
`;

describe("pine settings model", () => {
  const inputs = pineInputs(SCRIPT, "indicator");

  it("lists every input with its type and default", () => {
    expect(inputs.map((x) => [x.id, x.type, x.defval])).toEqual([
      ["len", "int", 10],
      ["src", "source", "close"],
      ["mult", "float", 2],
      ["show", "bool", true],
      ["kind", "string", "EMA"],
    ]);
    expect(inputs[0]).toMatchObject({ title: "Length", minval: 1, group: "Average" });
    expect(inputs[4].options).toEqual(["EMA", "SMA"]);
  });

  it("groups inputs and keeps inline ones on a row", () => {
    const g = rows(inputs);
    expect(g.map((x) => x.group)).toEqual(["Average", ""]);
    expect(g[0].rows.map((r) => r.map((x) => x.id))).toEqual([["len"], ["src"]]);
    expect(g[1].rows.map((r) => r.map((x) => x.id))).toEqual([["mult", "show"], ["kind"]]);
  });

  it("reads overrides of the right type and falls back to the default", () => {
    expect(valueOf(inputs[0], { len: 25 })).toBe(25);
    expect(valueOf(inputs[0], { len: "25" })).toBe(10);
    expect(valueOf(inputs[3], {})).toBe(true);
  });

  it("offers plain numeric inputs for sweeps at their current value", () => {
    expect(sweepable(inputs, { mult: 3 })).toEqual([
      { id: "len", label: "Length", value: 10 },
      { id: "mult", label: "Multiplier", value: 3 },
    ]);
  });

  it("applies input overrides when the script runs", () => {
    const base = runIndicator(SAMPLE, SCRIPT);
    const slow = runIndicator(SAMPLE, SCRIPT, { len: 40, kind: "SMA" });
    expect(slow.plots[0].values[100]).not.toBeCloseTo(base.plots[0].values[100]!, 6);
    const mean = SAMPLE.slice(61, 101).reduce((s, c) => s + c.c, 0) / 40;
    expect(slow.plots[0].values[100]).toBeCloseTo(mean, 6);
    expect(runIndicator(SAMPLE, SCRIPT, { show: false }).plots[1].values.every((v) => v == null)).toBe(true);
  });

  it("lists what the script draws for the Style tab", () => {
    const items = styleItems(runIndicator(SAMPLE, SCRIPT));
    expect(items.map((x) => x.key)).toEqual(["plot:0", "plot:1", "line:0", "mark:0", "fill:0", "bg"]);
    expect(items.map((x) => x.label)).toEqual(["Average", "Upper", "Par", "Cross", "Fill 1", "Background"]);
    expect(items[5].tint).toBe(false);
  });

  it("lists labels, lines and boxes as one switch each", () => {
    const items = styleItems(runIndicator(SAMPLE, '//@version=6\nindicator("d", overlay=true)\nif barstate.islast\n    label.new(bar_index, close, "x")\n    box.new(bar_index - 5, high, bar_index, low)\n'));
    expect(items.map((x) => [x.key, x.label, x.tint])).toEqual([["draw:label", "Labels", false], ["draw:box", "Boxes", false]]);
  });

  it("reads visibility and tint overrides", () => {
    const styles = { "plot:0": { hidden: true }, "plot:1": { color: "#112233" } };
    expect([shown(styles, "plot:0"), shown(styles, "plot:1"), shown(styles, "bg")]).toEqual([false, true, true]);
    expect([tint(styles, "plot:0"), tint(styles, "plot:1")]).toEqual([null, "#112233"]);
    expect(record(null)).toEqual({});
    expect(record([1])).toEqual({});
    expect(record({ a: 1 })).toEqual({ a: 1 });
  });

  it("passes strategy inputs to a backtest", () => {
    const strategy = `//@version=6
strategy("Hold")
bar = input.int(5, "Entry bar")
if bar_index == bar
    strategy.entry("L", strategy.long)
`;
    expect(runPine(SAMPLE, strategy).trades[0].entry_time).toBe(SAMPLE[6].t);
    expect(runPine(SAMPLE, strategy, { bar: 20 }).trades[0].entry_time).toBe(SAMPLE[21].t);
  });
});
