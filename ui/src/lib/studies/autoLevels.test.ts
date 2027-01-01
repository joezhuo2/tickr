import { describe, expect, it } from "vitest";
import { autoTrendlines, divergences, swingLevels } from "./autoLevels";
import type { Candle } from "../types";

const bar = (i: number, p: number): Candle => ({ t: i * 86400, o: p, h: p + 0.5, l: p - 0.5, c: p, v: 1000 });
const wave = (i: number) => (10 / 6) * Math.min(i % 12, 12 - (i % 12));
const fromHighs = (hs: number[]): Candle[] => hs.map((h, i) => ({ t: i * 86400, o: h - 0.25, h, l: h - 0.5, c: h - 0.25, v: 1000 }));

describe("swingLevels", () => {
  it("clusters repeated swing highs and lows into levels with touch counts", () => {
    const cs = Array.from({ length: 60 }, (_, i) => bar(i, 100 + wave(i)));
    const levels = swingLevels(cs);
    expect(levels.map((l) => [Math.round(l.price * 10) / 10, l.touches, l.resistance])).toEqual([[110.5, 5, true], [99.5, 4, false]]);
  });

  it("caps the number of levels and needs two touches", () => {
    const cs = Array.from({ length: 60 }, (_, i) => bar(i, 100 + wave(i)));
    expect(swingLevels(cs, 1).map((l) => l.touches)).toEqual([5]);
    expect(swingLevels(cs, 4)).toEqual(swingLevels(cs));
    expect(swingLevels(cs.slice(0, 12))).toEqual([]);
    expect(swingLevels([])).toEqual([]);
  });

  it("merges levels within the merge distance into one band that sums touches", () => {
    const cs = Array.from({ length: 60 }, (_, i) => bar(i, 100 + wave(i)));
    expect(swingLevels(cs, 4, 3, 5)).toHaveLength(2);
    const [band] = swingLevels(cs, 4, 3, 12);
    expect([band.lo, band.hi, band.touches]).toEqual([99.5, 110.5, 9]);
  });

  it("adds swings from older history bars but not from bars the chart already has", () => {
    const all = Array.from({ length: 120 }, (_, i) => bar(i, 100 + wave(i)));
    const chart = all.slice(60);
    const alone = swingLevels(chart).map((l) => l.touches);
    const withHistory = swingLevels(chart, 4, 3, 0, all).map((l) => l.touches);
    expect(withHistory.reduce((a, b) => a + b, 0)).toBeGreaterThan(alone.reduce((a, b) => a + b, 0));
    expect(swingLevels(chart, 4, 3, 0, chart)).toEqual(swingLevels(chart));
  });

  const turns = [110, 120, 100, 120, 100, 120, 101, 112, 100, 112, 101, 109, 100, 111];
  const zig = Array.from({ length: (turns.length - 1) * 4 + 1 }, (_, i) => {
    const k = Math.min(Math.floor(i / 4), turns.length - 2);
    return bar(i, turns[k] + ((turns[k + 1] - turns[k]) * (i - k * 4)) / 4);
  });
  const px = (levels: { price: number }[]) => levels.map((l) => l.price);

  it("keeps Max levels by the chosen sort and draws every level at 0", () => {
    expect(swingLevels(zig, 0).map((l) => [l.price, l.touches, l.last / 86400])).toEqual([[120.5, 3, 20], [112.5, 2, 36], [100.5, 2, 40], [99.5, 4, 48]]);
    expect(px(swingLevels(zig, 2))).toEqual([120.5, 99.5]);
    expect(px(swingLevels(zig, 2, 3, 0, [], 0, "recent"))).toEqual([100.5, 99.5]);
    expect(px(swingLevels(zig, 2, 3, 0, [], 0, "closest"))).toEqual([120.5, 112.5]);
    expect(px(swingLevels(zig, 2, 3, 0, [], 0, "sides"))).toEqual([112.5, 100.5]);
    expect(px(swingLevels(zig, 3, 3, 0, [], 0, "sides"))).toEqual([120.5, 112.5, 100.5]);
  });

  it("drops levels whose latest touch is older than the max age but keeps their old touches", () => {
    expect(swingLevels(zig, 0, 3, 0, [], 10).map((l) => [l.price, l.touches])).toEqual([[99.5, 4]]);
    expect(px(swingLevels(zig, 0, 3, 0, [], 16))).toEqual([112.5, 100.5, 99.5]);
  });

  it("drops levels below the minimum retests before Max levels is applied", () => {
    expect(px(swingLevels(zig, 0, 3, 0, [], 0, "touches", 3))).toEqual([120.5, 99.5]);
    expect(px(swingLevels(zig, 2, 3, 0, [], 0, "recent", 3))).toEqual([120.5, 99.5]);
    expect(swingLevels(zig, 0, 3, 0, [], 0, "touches", 5)).toEqual([]);
  });
});

describe("autoTrendlines", () => {
  it("draws a rising support line through higher lows and no resistance when highs rise", () => {
    const cs = Array.from({ length: 60 }, (_, i) => bar(i, 100 + 0.5 * i + wave(i)));
    const lines = autoTrendlines(cs);
    expect(lines).toHaveLength(1);
    expect(lines[0].high).toBe(false);
    expect(lines[0].b.i).toBe(48);
    expect(lines[0].b.price).toBeGreaterThan(lines[0].a.price);
  });

  it("drops a line that later closes break", () => {
    const cs = Array.from({ length: 60 }, (_, i) => bar(i, 100 + 0.5 * i + wave(i)));
    cs.push(bar(60, 90));
    expect(autoTrendlines(cs).filter((l) => !l.high)).toEqual([]);
  });

  it("draws a falling resistance line through lower highs", () => {
    const cs = Array.from({ length: 60 }, (_, i) => bar(i, 200 - 0.5 * i + wave(i)));
    const lines = autoTrendlines(cs);
    expect(lines.map((l) => l.high)).toEqual([true]);
    expect(lines[0].b.price).toBeLessThan(lines[0].a.price);
  });
});

describe("divergences", () => {
  const highs = [1, 2, 3, 10, 3, 2, 1, 2, 3, 12, 3, 2, 1];
  it("flags a higher price high on a lower indicator high as bearish", () => {
    const values: (number | null)[] = highs.map(() => 50);
    values[3] = 70;
    values[9] = 60;
    expect(divergences(fromHighs(highs), values)).toEqual([{ a: 3, b: 9, bullish: false }]);
    values[9] = 80;
    expect(divergences(fromHighs(highs), values)).toEqual([]);
  });

  it("flags a lower price low on a higher indicator low as bullish", () => {
    const lows = [10, 9, 8, 1, 8, 9, 10, 9, 8, 0.5, 8, 9, 10];
    const cs = lows.map((l, i) => ({ t: i, o: l + 0.25, h: l + 0.5, l, c: l + 0.25, v: 1 }));
    const values: (number | null)[] = lows.map(() => 50);
    values[3] = 30;
    values[9] = 40;
    expect(divergences(cs, values)).toEqual([{ a: 3, b: 9, bullish: true }]);
    values[9] = null;
    expect(divergences(cs, values)).toEqual([]);
  });

  it("ignores swings further apart than the gap", () => {
    const values: (number | null)[] = highs.map(() => 50);
    values[3] = 70;
    values[9] = 60;
    expect(divergences(fromHighs(highs), values, 8, 5)).toEqual([]);
  });
});
