import { describe, expect, it } from "vitest";
import { runPine } from "./pine";
import type { Candle } from "./types";

const bar = (t: number, o: number, h: number, l: number, c: number): Candle => ({ t, o, h, l, c, v: 1 });
const flat = (t: number, p: number) => bar(t, p, p, p, p);
const script = (body: string) => `//@version=5\nstrategy("t", overlay=true)\n${body}\n`;
const body = 'if bar_index == 0\n    strategy.entry("L", strategy.long)\nstrategy.exit("x", "L", stop=95, limit=105)';
const chart = [flat(0, 100), flat(600, 100), bar(1200, 100, 106, 94, 100), flat(1800, 100)];

describe("pine intrabar fills", () => {
  it("keeps the chart-bar result without lower bars", () => {
    const r = runPine(chart, script(body));
    expect(r.trades[0]).toMatchObject({ exit_price: 95, reason: "stop" });
    expect(r.intrabar).toBeUndefined();
  });

  it("lets the lower bars decide whether the stop or the limit fills first", () => {
    const targetFirst = runPine(chart, script(body), {}, { intrabar: [bar(1200, 100, 106, 100, 105), bar(1500, 105, 105, 94, 100)] });
    expect(targetFirst.trades[0]).toMatchObject({ exit_time: 1200, exit_price: 105, reason: "target" });
    expect(targetFirst.intrabar).toEqual({ covered: 1, total: 4 });
    const stopFirst = runPine(chart, script(body), {}, { intrabar: [bar(1200, 100, 100, 94, 95), bar(1500, 95, 106, 95, 100)] });
    expect(stopFirst.trades[0]).toMatchObject({ exit_price: 95, reason: "stop" });
  });

  it("fills at the lower bar's open on a gap and orders a trailing stop by time", () => {
    const gap = runPine(chart, script(body), {}, { intrabar: [bar(1200, 100, 101, 99, 100), bar(1500, 90, 91, 89, 90)] });
    expect(gap.trades[0]).toMatchObject({ exit_price: 90, reason: "stop" });
    const trail = 'if bar_index == 0\n    strategy.entry("L", strategy.long)\nstrategy.exit("x", "L", trail_price=103, trail_offset=200)';
    const wide = [flat(0, 100), flat(600, 100), bar(1200, 100, 108, 100, 100), flat(1800, 100)];
    const rise = runPine(wide, script(trail), {}, { intrabar: [bar(1200, 100, 108, 100, 107), bar(1500, 107, 107, 100, 100)] });
    expect(rise.trades[0]).toMatchObject({ exit_time: 1200, reason: "stop" });
    expect(rise.trades[0].exit_price).toBeCloseTo(106, 9);
  });
});
