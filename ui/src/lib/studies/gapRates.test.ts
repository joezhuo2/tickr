import { describe, expect, it } from "vitest";
import { MIN_TESTS, gapRateText, gapRatesFor, gapVerdicts } from "./gapRates";
import type { Candle } from "../types";

const bar = (l: number, h: number, c = (l + h) / 2) => ({ o: (l + h) / 2, h, l, c, v: 1 });
const at = (cs: Omit<Candle, "t">[]): Candle[] => cs.map((c, i) => ({ t: i, ...c }));
const calm = Array.from({ length: 20 }, () => bar(99, 100));
const gap = [bar(99, 102, 102), bar(101, 103)];
const mirror = (cs: Candle[]): Candle[] => cs.map((c) => ({ ...c, o: 200 - c.o, h: 200 - c.l, l: 200 - c.h, c: 200 - c.c }));
const short = (cs: Candle[]) => gapVerdicts(cs).map((v) => [v.kind, v.formed, v.at, v.held]);

function walk(n: number, seed: number): Candle[] {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let p = 1000;
  return Array.from({ length: n }, (_, t) => {
    const path = Array.from({ length: 12 }, () => (p += rnd() - 0.5));
    return { t, o: path[0], h: Math.max(...path), l: Math.min(...path), c: p, v: 1 };
  });
}

describe("gapVerdicts", () => {
  it("holds when a candle closes the gap's height back above it after a touch", () => {
    const cs = at([...calm, ...gap, bar(100.5, 101.6, 101.5), bar(101, 102.2, 102)]);
    expect(short(cs)).toEqual([["bullish_fvg", 21, 23, true]]);
    expect(short(cs.slice(0, -1))).toEqual([]);
  });

  it("does not test a gap price never came back to", () => {
    expect(short(at([...calm, ...gap, bar(102, 103), bar(102, 104)]))).toEqual([]);
  });

  it("does not fail on a wick through the gap that closes back inside", () => {
    expect(short(at([...calm, ...gap, bar(99.5, 101.5, 100.5)]))).toEqual([]);
  });

  it("fails on a close out the far side, then judges the inverse gap from the other side", () => {
    const broken = [...calm, ...gap, bar(99.5, 101.5, 99.8)];
    expect(short(at([...broken, bar(99, 100.4, 99)]))).toEqual([["bullish_fvg", 21, 22, false], ["bearish_ifvg", 21, 23, true]]);
    expect(short(at([...broken, bar(99.8, 101.4, 101.2)]))).toEqual([["bullish_fvg", 21, 22, false], ["bearish_ifvg", 21, 23, false]]);
  });

  it("reads bearish gaps as the mirror image", () => {
    const cs = at([...calm, ...gap, bar(99.5, 101.5, 99.8), bar(99, 100.4, 99)]);
    expect(short(mirror(cs))).toEqual([["bearish_fvg", 21, 22, false], ["bullish_ifvg", 21, 23, true]]);
  });

  it("never changes an earlier verdict when later candles are cut off", () => {
    const cs = walk(400, 7);
    const full = gapVerdicts(cs);
    expect(full.length).toBeGreaterThan(20);
    for (let n = 0; n <= cs.length; n++) expect(gapVerdicts(cs.slice(0, n))).toEqual(full.filter((v) => v.at < n));
  });
});

describe("gapRatesFor", () => {
  const cs = at([...calm, ...gap, bar(100.5, 101.6, 101.5), bar(101, 102.2, 102)]);

  it("leaves out the newest candle, which may still be forming", () => {
    expect(gapRatesFor(cs, ["bullish_fvg"])).toEqual([{ label: "Fair value gaps", held: 0, tested: 0 }]);
    expect(gapRatesFor([...cs, { t: 24, ...bar(101, 103) }], ["bullish_fvg"])).toEqual([{ label: "Fair value gaps", held: 1, tested: 1 }]);
  });

  it("shows only the gap patterns that are on", () => {
    expect(gapRatesFor(cs, ["double_top"])).toEqual([]);
    expect(gapRatesFor(cs, ["bearish_ifvg", "bearish_fvg"]).map((r) => r.label)).toEqual(["Fair value gaps", "Inverse gaps"]);
  });

  it("gives no rate below the minimum sample", () => {
    expect(gapRateText({ label: "", held: 9, tested: MIN_TESTS - 1 })).toBe("too few gaps to judge (19 tested, needs 20)");
    expect(gapRateText({ label: "", held: 13, tested: MIN_TESTS })).toBe("held 65%, failed 35% of 20 tested");
  });

  it("is about a coin flip on random candles", () => {
    const [fvg, ifvg] = gapRatesFor(walk(20_000, 11), ["bullish_fvg", "bullish_ifvg"]);
    for (const r of [fvg, ifvg]) expect(Math.abs(r.held / r.tested - 0.5)).toBeLessThan(0.06);
  });
});
