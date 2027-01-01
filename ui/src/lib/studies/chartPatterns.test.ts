import { describe, expect, it } from "vitest";
import { MIN_BARS, detectChartPatterns, patternHistory, pivots, type ChartPattern } from "./chartPatterns";
import { DEFAULT_CHART_PATTERN_KINDS as CHART_PATTERN_KINDS, type ChartPatternKind } from "./patternInfo";
import type { Candle } from "../types";

function series(waypoints: number[], seg = 8): Candle[] {
  const closes = [waypoints[0]];
  for (let k = 1; k < waypoints.length; k++) for (let j = 1; j <= seg; j++) closes.push(waypoints[k - 1] + ((waypoints[k] - waypoints[k - 1]) * j) / seg);
  return closes.map((c, i) => {
    const o = i ? closes[i - 1] : c;
    return { t: 1000 + i * 60, o, h: Math.max(o, c) + 0.2, l: Math.min(o, c) - 0.2, c, v: 1000 };
  });
}

const mirror = (cs: Candle[]): Candle[] => cs.map((c) => ({ ...c, o: 200 - c.o, h: 200 - c.l, l: 200 - c.h, c: 200 - c.c }));
const SHAPED = CHART_PATTERN_KINDS.filter((k) => !/fvg|sweep/.test(k));
const detect = (cs: Candle[]) => detectChartPatterns(cs, SHAPED);
const kinds = (cs: Candle[]) => detect(cs).map((p) => `${p.kind}${p.confirmed ? "" : "?"}`);

const SHAPES: [string, string, number[]][] = [
  ["head_and_shoulders", "inverse_head_and_shoulders", [80, 100, 90, 110, 90, 100, 84]],
  ["double_top", "double_bottom", [80, 100, 88, 100.5, 84]],
  ["triple_top", "triple_bottom", [80, 100, 89, 100.4, 89.2, 99.8, 84]],
  ["ascending_triangle", "descending_triangle", [85, 100, 90, 100, 94, 100, 97, 104]],
  ["rising_wedge", "falling_wedge", [80, 100, 90, 104, 97, 107, 102, 94]],
  ["bull_flag", "bear_flag", [85, 80, 100, 95, 98, 94, 104]],
  ["bull_pennant", "bear_pennant", [85, 80, 100, 92, 98, 94, 104]],
  ["rising_channel", "falling_channel", [80, 90, 86, 96, 92, 102, 98, 108, 104, 114]],
  ["rectangle", "rectangle", [95, 90.4, 100, 90, 99.7, 90.2, 93, 84]],
];

describe("chart patterns", () => {
  it.each(SHAPES)("finds a %s and its mirror %s", (top, bottom, waypoints) => {
    const cs = series(waypoints);
    expect(kinds(cs)).toEqual([top]);
    expect(kinds(mirror(cs))).toEqual([bottom]);
  });

  it("finds a symmetrical triangle", () => {
    expect(kinds(series([80, 110, 86, 105, 91, 100, 94, 88]))).toEqual(["symmetrical_triangle"]);
  });

  it("finds a cup and handle", () => {
    const [p] = detect(series([80, 100, 92, 88, 87, 88, 92, 100, 96, 104]));
    expect(p).toMatchObject({ kind: "cup_and_handle", bias: "bullish", confirmed: true });
    expect(p.lines[0].map((q) => q.price)).toEqual([100.2, 100.2]);
  });

  it("finds a fair value gap that price respects, and its mirror", () => {
    const cs = series([...Array(20).fill(100), 104, 105, 106, 105, 103, 102.5, 104.5, 106], 1);
    const gap = (list: Candle[], kind: "bullish_fvg" | "bearish_fvg") => detectChartPatterns(list, [kind]).find((p) => p.start === 19);
    expect(gap(cs, "bullish_fvg")).toMatchObject({ confirmed: true, end: 26 });
    expect(gap(cs, "bullish_fvg")!.lines.map((l) => l.map((q) => q.price))).toEqual([[103.8, 103.8], [100.2, 100.2]]);
    expect(gap(mirror(cs), "bearish_fvg")).toMatchObject({ confirmed: true, end: 26 });
    expect(gap(series([...Array(20).fill(100), 104, 105, 106, 105, 103, 99], 1), "bullish_fvg")).toBeUndefined();
  });

  it("finds a liquidity sweep above a swing high, and its mirror below a swing low", () => {
    const cs = series([90, 100, 94, 100.1, 92]);
    expect(detectChartPatterns(cs, ["bearish_sweep"])).toHaveLength(0);
    cs[24].h = 100.8;
    const [p] = detectChartPatterns(cs, ["bearish_sweep"]);
    expect(p).toMatchObject({ kind: "bearish_sweep", confirmed: true, start: 9 });
    expect(p.points.map((q) => q.price)).toEqual([100.2, 100.8]);
    expect(detectChartPatterns(mirror(cs), ["bullish_sweep"])).toHaveLength(1);
  });

  it("returns anchors, a neckline and a quality score", () => {
    const [p] = detect(series([80, 100, 90, 110, 90, 100, 84]));
    expect(p).toMatchObject({ kind: "head_and_shoulders", name: "Head and shoulders", bias: "bearish", confirmed: true });
    expect(p.points.map((q) => q.price)).toEqual([100.2, 89.8, 110.2, 89.8, 100.2]);
    expect(p.points.every((q, k) => k === 0 || q.i > p.points[k - 1].i)).toBe(true);
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0].map((q) => q.price)).toEqual([89.8, 89.8]);
    expect(p.end).toBeGreaterThan(p.points[4].i);
    expect(p.quality).toBeGreaterThan(0.9);
    expect(p.quality).toBeLessThanOrEqual(1);
  });

  it("leaves a pattern unconfirmed until a candle closes through the neckline", () => {
    const cs = series([80, 100, 88, 100.5, 84]);
    const [done] = detect(cs);
    const early = detect(cs.slice(0, done.end));
    expect(early).toHaveLength(1);
    expect(early[0]).toMatchObject({ kind: "double_top", confirmed: false });
    expect(early[0].end).toBeLessThan(done.end);
    expect(early[0].lines[0][1].i).toBe(done.end - 1);
  });

  it("drops a top that price later breaks above", () => {
    expect(kinds(series([80, 100, 88, 100.5, 95, 110]))).not.toContain("double_top");
  });

  it("only detects the kinds asked for", () => {
    const cs = series([80, 100, 90, 110, 90, 100, 84]);
    expect(detectChartPatterns(cs, ["double_top", "bull_flag"])).toEqual([]);
    expect(detectChartPatterns(cs, [])).toEqual([]);
  });

  it("is deterministic", () => {
    const cs = series([80, 100, 90, 110, 90, 100, 84]);
    expect(detectChartPatterns(cs)).toEqual(detectChartPatterns(cs));
  });

  it("finds nothing in noise or a short series", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const noise = series(Array.from({ length: 30 }, () => 100 + rand() - 0.5), 4);
    expect(kinds(noise)).toEqual([]);
    expect(detectChartPatterns(series([80, 100, 90], 5))).toEqual([]);
    expect(detectChartPatterns(series([80, 100, 90, 110, 90, 100, 84]).slice(0, MIN_BARS - 1))).toEqual([]);
  });

  it("alternates pivot highs and lows without looking past the last candle", () => {
    const cs = series([80, 100, 90, 110, 90, 100, 84]);
    const ps = pivots(cs, 3);
    expect(ps.every((p, k) => k === 0 || p.high !== ps[k - 1].high)).toBe(true);
    expect(ps.every((p) => p.i + 3 < cs.length)).toBe(true);
    expect(pivots(cs.slice(0, 20), 3).every((p) => p.i < 17)).toBe(true);
  });
});

describe("patternHistory", () => {
  const at = (start: number, end: number) => ({ start, end }) as ChartPattern;

  it("lists the most recently completed pattern first", () => {
    const list = [at(0, 10), at(5, 30), at(2, 30), at(8, 20)];
    expect(patternHistory(list).map((p) => [p.start, p.end])).toEqual([[5, 30], [2, 30], [8, 20], [0, 10]]);
    expect(list[0]).toEqual(at(0, 10));
  });

  const only = (cs: Candle[], ...ks: ChartPatternKind[]) => detectChartPatterns(cs, ks).map((p) => `${p.kind}${p.confirmed ? "" : "?"}`);
  const flat = (n: number, price: number, from = 0): Candle[] => Array.from({ length: n }, (_, i) => ({ t: 1000 + (from + i) * 60, o: price, h: price + 0.5, l: price - 0.5, c: price, v: 1000 }));

  it("leaves the added patterns out unless they are asked for", () => {
    const cs = series([90, 80, 100, 87.64, 95, 84.28, 96]);
    expect(detectChartPatterns(cs).every((p) => (CHART_PATTERN_KINDS as readonly string[]).includes(p.kind))).toBe(true);
  });

  it("finds a Gartley from its XABCD ratios, and its mirror", () => {
    const cs = series([90, 80, 100, 87.64, 95, 84.28, 96]);
    expect(only(cs, "bullish_gartley", "bearish_gartley", "bullish_bat", "bullish_butterfly", "bullish_crab")).toEqual(["bullish_gartley"]);
    expect(only(mirror(cs), "bullish_gartley", "bearish_gartley")).toEqual(["bearish_gartley"]);
  });

  it("finds an island reversal between two gaps", () => {
    const cs = [...flat(25, 100), ...flat(3, 106, 25), ...flat(4, 100, 28)];
    expect(only(cs, "bearish_island", "bullish_island")).toEqual(["bearish_island"]);
    expect(only(mirror(cs), "bearish_island", "bullish_island")).toEqual(["bullish_island"]);
    expect(only([...flat(25, 100), ...flat(7, 106, 25)], "bearish_island", "bullish_island")).toEqual([]);
  });

  it("flips a fair value gap that price closes through into an inverse gap, ending its zone when price closes back through", () => {
    const cs = series([...Array(20).fill(100), 104, 105, 106, 105, 103, 99, 101, 105], 1);
    const p = detectChartPatterns(cs, ["bearish_ifvg", "bullish_ifvg"]).find((q) => q.start === 19)!;
    expect(p).toMatchObject({ kind: "bearish_ifvg", bias: "bearish", start: 19, end: 25, confirmed: false });
    expect(p.lines.map((l) => l.map((q) => [q.i, q.price]))).toEqual([[[25, 103.8], [27, 103.8]], [[25, 100.2], [27, 100.2]]]);
    const retested = detectChartPatterns(series([...Array(20).fill(100), 104, 105, 106, 105, 103, 99, 101, 99], 1), ["bearish_ifvg"]).find((q) => q.start === 19)!;
    expect(retested).toMatchObject({ end: 27, confirmed: true, label: "retested" });
    expect(detectChartPatterns(mirror(cs), ["bearish_ifvg", "bullish_ifvg"]).find((q) => q.start === 19)?.kind).toBe("bullish_ifvg");
    expect(detectChartPatterns(series([...Array(20).fill(100), 104, 105, 106, 105, 103, 102.5, 104.5, 106], 1), ["bearish_ifvg"]).some((q) => q.start === 19)).toBe(false);
  });

  it("marks swing highs and lows with HH, LH, HL and LL against the last swing on the same side", () => {
    const cs = series([90, 100, 94, 104, 96, 102, 92]);
    const swings = detectChartPatterns(cs, ["swing_high", "swing_low"]);
    expect(swings.map((p) => `${p.kind === "swing_high" ? "H" : "L"}:${p.label}`)).toEqual(["H:SH", "L:SL", "H:HH", "L:HL", "H:LH"]);
    expect(swings.every((p) => p.points.length === 1 && p.lines.length === 1)).toBe(true);
    expect(detectChartPatterns(cs, ["swing_low"]).map((p) => p.kind)).toEqual(["swing_low", "swing_low"]);
  });

  it("marks the narrowest bar of seven as NR7, or NR4 when only NR4 is on", () => {
    const cs = flat(30, 100);
    cs[29] = { ...cs[29], h: 100.1, l: 99.9 };
    expect(only(cs, "nr7", "nr4")).toEqual(["nr7"]);
    expect(only(cs, "nr4")).toEqual(["nr4"]);
    expect(only(flat(30, 100), "nr7", "nr4")).toEqual([]);
  });

  it("names structure breaks by the trend they continue or end, with the order block behind a turn", () => {
    const found = only(series([80, 100, 90, 110, 100, 120, 95, 85]), "bullish_bos", "bearish_bos", "bullish_choch", "bearish_choch", "bearish_order_block");
    expect(found).toContain("bullish_bos");
    expect(found).toContain("bearish_choch");
    expect(found).toContain("bearish_order_block");
    expect(found).not.toContain("bullish_choch");
  });

  it("finds a broadening formation, a filled exhaustion gap and a held runaway gap", () => {
    expect(only(series([100, 104, 96, 108, 92, 112, 88, 100]), "broadening").some((x) => x.startsWith("broadening"))).toBe(true);
    const rise = Array.from({ length: 24 }, (_, i) => flat(1, 100 + i, i)[0]);
    expect(only([...rise, ...flat(6, 127, 24)], "runaway_gap_up", "exhaustion_gap_up")).toEqual(["runaway_gap_up"]);
    expect(only([...rise, ...flat(2, 127, 24), ...flat(4, 120, 26)], "runaway_gap_up", "exhaustion_gap_up")).toEqual(["exhaustion_gap_up"]);
  });
});
