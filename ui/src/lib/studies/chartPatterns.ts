import { CHART_PATTERN_INFO, DEFAULT_CHART_PATTERN_KINDS, type Bias, type ChartPatternKind } from "./patternInfo";
import type { Candle } from "../types";

export interface Point {
  i: number;
  t: number;
  price: number;
}

export interface Pivot extends Point {
  high: boolean;
}

export interface ChartPattern {
  kind: ChartPatternKind;
  name: string;
  bias: Bias;
  start: number;
  end: number;
  points: Point[];
  lines: [Point, Point][];
  confirmed: boolean;
  quality: number;
  label?: string;
}

type Found = Pick<ChartPattern, "kind" | "start" | "end" | "points" | "lines" | "confirmed" | "quality" | "label">;

export const MIN_BARS = 20;
const SPANS = [3, 6];
const MIRROR: Partial<Record<ChartPatternKind, ChartPatternKind>> = {
  head_and_shoulders: "inverse_head_and_shoulders",
  triple_top: "triple_bottom",
  double_top: "double_bottom",
  bull_flag: "bear_flag",
  bull_pennant: "bear_pennant",
  bullish_fvg: "bearish_fvg",
  bearish_ifvg: "bullish_ifvg",
  bearish_sweep: "bullish_sweep",
  rounding_bottom: "rounding_top",
  diamond_top: "diamond_bottom",
  bearish_island: "bullish_island",
  breakaway_gap_up: "breakaway_gap_down",
  runaway_gap_up: "runaway_gap_down",
  exhaustion_gap_up: "exhaustion_gap_down",
  bullish_gartley: "bearish_gartley",
  bullish_bat: "bearish_bat",
  bullish_butterfly: "bearish_butterfly",
  bullish_crab: "bearish_crab",
};
const HARMONICS: [ChartPatternKind, [number, number], [number, number]][] = [
  ["bullish_gartley", [0.568, 0.668], [0.736, 0.836]],
  ["bullish_bat", [0.382, 0.5], [0.836, 0.936]],
  ["bullish_butterfly", [0.736, 0.836], [1.2, 1.68]],
  ["bullish_crab", [0.382, 0.618], [1.5, 1.72]],
];
const SHAPES: Record<string, ChartPatternKind> = {
  "0,1": "ascending_triangle",
  "-1,0": "descending_triangle",
  "-1,1": "symmetrical_triangle",
  "1,1": "rising_wedge",
  "-1,-1": "falling_wedge",
};
const CHANNELS: Record<string, ChartPatternKind> = { "0,0": "rectangle", "1,1": "rising_channel", "-1,-1": "falling_channel" };
const RANK: ChartPatternKind[][] = [
  ["head_and_shoulders", "inverse_head_and_shoulders"],
  ["diamond_top", "diamond_bottom"],
  ["triple_top", "triple_bottom"],
  ["double_top", "double_bottom"],
  ["cup_and_handle"],
  ["rounding_bottom", "rounding_top"],
  [...HARMONICS.map((h) => h[0]), ...HARMONICS.map((h) => MIRROR[h[0]]!)],
  ["bull_pennant", "bear_pennant"],
  [...Object.values(SHAPES), "broadening"],
  Object.values(CHANNELS),
  ["bull_flag", "bear_flag"],
  ["bearish_island", "bullish_island"],
  ["breakaway_gap_up", "breakaway_gap_down", "runaway_gap_up", "runaway_gap_down", "exhaustion_gap_up", "exhaustion_gap_down"],
  ["bullish_choch", "bearish_choch"],
  ["bullish_bos", "bearish_bos"],
  ["bullish_order_block", "bearish_order_block"],
  ["bullish_sweep", "bearish_sweep"],
  ["bullish_fvg", "bearish_fvg"],
  ["bullish_ifvg", "bearish_ifvg"],
  ["nr7", "nr4"],
  ["swing_high", "swing_low"],
];
export const SWING_KINDS: ReadonlySet<string> = new Set(["swing_high", "swing_low"]);
export const ZONE_KINDS: ReadonlySet<string> = new Set<ChartPatternKind>([
  "bullish_fvg", "bearish_fvg", "bullish_ifvg", "bearish_ifvg", "bullish_order_block", "bearish_order_block",
  "breakaway_gap_up", "breakaway_gap_down", "runaway_gap_up", "runaway_gap_down", "exhaustion_gap_up", "exhaustion_gap_down",
  "nr7", "nr4", "bull_flag", "bear_flag", "bull_pennant", "bear_pennant", "rectangle", "rising_channel", "falling_channel",
  "ascending_triangle", "descending_triangle", "symmetrical_triangle", "rising_wedge", "falling_wedge", "broadening",
]);

export function pivots(candles: readonly Candle[], span: number): Pivot[] {
  const out: Pivot[] = [];
  for (let i = span; i + span < candles.length; i++) {
    let high = true;
    let low = true;
    for (let j = i - span; j <= i + span; j++) {
      if (j === i) continue;
      if (j > i ? candles[j].h >= candles[i].h : candles[j].h > candles[i].h) high = false;
      if (j > i ? candles[j].l <= candles[i].l : candles[j].l < candles[i].l) low = false;
    }
    if (high === low) continue;
    const p: Pivot = { i, t: candles[i].t, price: high ? candles[i].h : candles[i].l, high };
    const last = out[out.length - 1];
    if (last?.high !== p.high) out.push(p);
    else if (high ? p.price > last.price : p.price < last.price) out[out.length - 1] = p;
  }
  return out;
}

const at = (cs: readonly Candle[], i: number, price: number): Point => ({ i, t: cs[i].t, price });
const through = (a: Point, b: Point) => (i: number) => a.price + ((b.price - a.price) * (i - a.i)) / (b.i - a.i);
const score = (...parts: number[]) => Math.round((parts.reduce((s, x) => s + Math.min(1, Math.max(0, x)), 0) / parts.length) * 100) / 100;

function settle(cs: readonly Candle[], from: number, limit: number, confirm: (c: Candle, i: number) => boolean, fail: (c: Candle, i: number) => boolean) {
  const last = Math.min(limit, cs.length - 1);
  for (let i = from; i <= last; i++) {
    if (fail(cs[i], i)) return null;
    if (confirm(cs[i], i)) return { end: i, to: i, confirmed: true };
  }
  return limit >= cs.length - 1 ? { end: from - 1, to: cs.length - 1, confirmed: false } : null;
}

function fit(ps: readonly Point[]) {
  const mi = ps.reduce((s, p) => s + p.i, 0) / ps.length;
  const mp = ps.reduce((s, p) => s + p.price, 0) / ps.length;
  const den = ps.reduce((s, p) => s + (p.i - mi) ** 2, 0);
  const slope = den ? ps.reduce((s, p) => s + (p.i - mi) * (p.price - mp), 0) / den : 0;
  const value = (i: number) => mp + slope * (i - mi);
  return { slope, value, err: Math.max(...ps.map((p) => Math.abs(p.price - value(p.i)))) };
}

function doubleTops(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 2 < ps.length; k++) {
    const [a, m, b] = [ps[k], ps[k + 1], ps[k + 2]];
    const prior = ps[k - 1];
    const top = Math.max(a.price, b.price);
    const diff = Math.abs(a.price - b.price);
    const depth = Math.min(a.price, b.price) - m.price;
    if (!a.high || diff > tol || depth < 3 * tol || (prior && prior.price > m.price)) continue;
    const s = settle(cs, b.i + 1, 2 * b.i - a.i, (c) => c.c < m.price, (c) => c.c > top + tol);
    if (!s) continue;
    out.push({ kind: "double_top", start: a.i, end: s.end, points: [a, m, b], lines: [[at(cs, a.i, m.price), at(cs, s.to, m.price)]], confirmed: s.confirmed, quality: score(1 - diff / tol / 2, depth / (6 * tol)) });
  }
  return out;
}

function headAndShoulders(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 4 < ps.length; k++) {
    const [ls, l1, hd, l2, rs] = ps.slice(k, k + 5);
    const prior = ps[k - 1];
    const neck = through(l1, l2);
    const top = Math.max(ls.price, hd.price, rs.price);
    const height = top - Math.max(l1.price, l2.price);
    const sides = (rs.i - hd.i) / (hd.i - ls.i);
    const lift = hd.price - Math.max(ls.price, rs.price);
    const spread = top - Math.min(ls.price, hd.price, rs.price);
    if (!ls.high || (prior && prior.price > Math.min(l1.price, l2.price))) continue;
    if (Math.abs(l1.price - l2.price) > height / 2 || sides < 0.4 || sides > 2.5) continue;
    const head = lift >= tol && Math.abs(ls.price - rs.price) <= height / 2 && Math.min(ls.price - l1.price, rs.price - l2.price) >= tol;
    const triple = !head && spread <= tol && height >= 3 * tol;
    if (!head && !triple) continue;
    const s = settle(cs, rs.i + 1, 2 * rs.i - ls.i, (c, i) => c.c < neck(i), (c) => c.c > top + (triple ? tol : 0));
    if (!s) continue;
    const symmetry = Math.min(sides, 1 / sides);
    const quality = head ? score(1 - Math.abs(ls.price - rs.price) / height, symmetry, 1 - Math.abs(l1.price - l2.price) / height) : score(1 - spread / tol / 2, height / (6 * tol), symmetry);
    out.push({ kind: head ? "head_and_shoulders" : "triple_top", start: ls.i, end: s.end, points: [ls, l1, hd, l2, rs], lines: [[at(cs, ls.i, neck(ls.i)), at(cs, s.to, neck(s.to))]], confirmed: s.confirmed, quality });
  }
  return out;
}

function bullFlags(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 3 < ps.length; k++) {
    const [p0, p1, l1, p2] = ps.slice(k, k + 4);
    const pole = p1.price - p0.price;
    const poleBars = p1.i - p0.i;
    const flagBars = p2.i - p1.i;
    const pullback = (p1.price - l1.price) / pole;
    if (p0.high || pole < 4 * tol || !(pullback > 0) || pullback > 0.5 || p2.price > p1.price + tol / 2 || flagBars > 3 * poleBars) continue;
    const slope = (p2.price - p1.price) / flagBars;
    const upper = (i: number) => p1.price + slope * (i - p1.i);
    const lower = (i: number) => l1.price + slope * (i - l1.i);
    const s = settle(cs, p2.i + 1, p2.i + flagBars, (c, i) => c.c > upper(i), (c) => c.c < p1.price - pole * 0.6);
    if (!s) continue;
    out.push({
      kind: "bull_flag",
      start: p0.i,
      end: s.end,
      points: [p0, p1, l1, p2],
      lines: [[at(cs, p1.i, p1.price), at(cs, s.to, upper(s.to))], [at(cs, p1.i, lower(p1.i)), at(cs, s.to, lower(s.to))]],
      confirmed: s.confirmed,
      quality: score(1 - pullback * 1.5, pole / (8 * tol)),
    });
  }
  return out;
}

function pennants(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 4 < ps.length; k++) {
    const [p0, p1, l1, p2, l2] = ps.slice(k, k + 5);
    const pole = p1.price - p0.price;
    const bars = l2.i - p1.i;
    const pullback = (p1.price - Math.min(l1.price, l2.price)) / pole;
    if (p0.high || pole < 4 * tol || !(pullback > 0) || pullback > 0.5 || bars > 3 * (p1.i - p0.i) || p2.price >= p1.price || l2.price <= l1.price) continue;
    const upper = through(p1, p2);
    const lower = through(l1, l2);
    const w0 = upper(p1.i) - lower(p1.i);
    const w1 = upper(l2.i) - lower(l2.i);
    if (w1 <= 0 || w1 > 0.75 * w0) continue;
    const s = settle(cs, l2.i + 1, Math.min(Math.floor(p1.i + (bars * w0) / (w0 - w1)), l2.i + bars), (c, i) => c.c > upper(i), (c, i) => c.c < lower(i));
    if (!s) continue;
    out.push({
      kind: "bull_pennant",
      start: p0.i,
      end: s.end,
      points: [p0, p1, l1, p2, l2],
      lines: [[at(cs, p1.i, p1.price), at(cs, s.to, upper(s.to))], [at(cs, p1.i, lower(p1.i)), at(cs, s.to, lower(s.to))]],
      confirmed: s.confirmed,
      quality: score(1 - pullback * 1.5, pole / (8 * tol), 1 - w1 / w0),
    });
  }
  return out;
}

function cups(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 3 < ps.length; k++) {
    const [a, m, b, h] = ps.slice(k, k + 4);
    const top = Math.max(a.price, b.price);
    const depth = Math.min(a.price, b.price) - m.price;
    const diff = Math.abs(a.price - b.price);
    const sides = (b.i - m.i) / (m.i - a.i);
    const handle = (b.price - h.price) / depth;
    if (!a.high || depth < 3 * tol || diff > Math.max(tol, depth / 10) || sides < 0.5 || sides > 2 || !(handle > 0) || handle > 0.5 || h.i - b.i > (b.i - a.i) / 2) continue;
    const round = cs.slice(a.i, b.i + 1).filter((c) => c.l <= m.price + depth / 3).length / (b.i - a.i + 1);
    if (round < 0.45) continue;
    const s = settle(cs, h.i + 1, h.i + Math.floor((b.i - a.i) / 2), (c) => c.c > top, (c) => c.c < m.price + depth / 2);
    if (!s) continue;
    out.push({ kind: "cup_and_handle", start: a.i, end: s.end, points: [a, m, b, h], lines: [[at(cs, a.i, top), at(cs, s.to, top)]], confirmed: s.confirmed, quality: score(1 - diff / depth, round, 1 - handle) });
  }
  return out;
}

export function gapZone(cs: readonly Candle[], i: number, tol: number): { lo: number; hi: number } | null {
  const lo = cs[i - 2].h;
  const hi = cs[i].l;
  return hi - lo < tol / 2 ? null : { lo, hi };
}

export const flipCandles = (cs: readonly Candle[]): Candle[] => cs.map((c) => ({ ...c, o: -c.o, h: -c.l, l: -c.h, c: -c.c }));

function gaps(cs: readonly Candle[], tol: number): Found[] {
  const out: Found[] = [];
  for (let i = 2; i < cs.length; i++) {
    const zone = gapZone(cs, i, tol);
    if (!zone) continue;
    const { lo, hi } = zone;
    if (cs.some((c, j) => j > i && c.l <= lo)) continue;
    const entry = cs.findIndex((c, j) => j > i && c.l < hi);
    const back = entry < 0 ? -1 : cs.findIndex((c, j) => j >= entry && c.c > hi);
    const to = cs.length - 1;
    out.push({ kind: "bullish_fvg", start: i - 2, end: back < 0 ? i : back, points: [at(cs, i - 2, lo), at(cs, i, hi)], lines: [[at(cs, i - 2, hi), at(cs, to, hi)], [at(cs, i - 2, lo), at(cs, to, lo)]], confirmed: back >= 0, quality: score((hi - lo) / tol) });
  }
  return out.slice(-3);
}

function inverseGaps(cs: readonly Candle[], tol: number): Found[] {
  const out: Found[] = [];
  for (let i = 2; i < cs.length; i++) {
    const zone = gapZone(cs, i, tol);
    if (!zone) continue;
    const { lo, hi } = zone;
    let flip = i + 1;
    while (flip < cs.length && cs[flip].c >= lo) flip++;
    if (flip >= cs.length) continue;
    let to = flip + 1;
    while (to < cs.length - 1 && cs[to].c <= hi) to++;
    to = Math.min(to, cs.length - 1);
    const entry = cs.findIndex((c, j) => j > flip && j <= to && c.h >= lo);
    const retest = entry < 0 ? -1 : cs.findIndex((c, j) => j >= entry && j <= to && c.c < lo);
    out.push({ kind: "bearish_ifvg", start: i - 2, end: retest < 0 ? flip : retest, points: [at(cs, i - 2, lo), at(cs, flip, hi)], lines: [[at(cs, flip, hi), at(cs, to, hi)], [at(cs, flip, lo), at(cs, to, lo)]], confirmed: retest >= 0, label: retest < 0 ? undefined : "retested", quality: score((hi - lo) / tol) });
  }
  return out.slice(-3);
}

function swings(cs: readonly Candle[], span: number): Found[] {
  const ps = pivots(cs, span);
  return ps.map((p, k) => {
    const prev = ps[k - 2];
    const label = p.high ? (!prev ? "SH" : p.price > prev.price ? "HH" : "LH") : !prev ? "SL" : p.price > prev.price ? "HL" : "LL";
    return { kind: p.high ? "swing_high" : "swing_low", start: p.i, end: p.i, points: [p], lines: [[p, at(cs, Math.min(cs.length - 1, p.i + span), p.price)]], confirmed: true, quality: 0.5, label };
  });
}

function sweeps(cs: readonly Candle[], ps: readonly Pivot[], look: number, tol: number): Found[] {
  const out: Found[] = [];
  for (const p of ps.filter((p) => p.high)) {
    for (let j = p.i + 1; j < Math.min(cs.length, p.i + look); j++) {
      if (cs[j].c > p.price) break;
      if (cs[j].h <= p.price + tol / 10) continue;
      const confirmed = j + 1 < cs.length && cs[j + 1].c < cs[j].c;
      out.push({ kind: "bearish_sweep", start: p.i, end: confirmed ? j + 1 : j, points: [p, at(cs, j, cs[j].h)], lines: [[at(cs, p.i, p.price), at(cs, j, p.price)]], confirmed, quality: score(1 - (j - p.i) / look) });
      break;
    }
  }
  return out;
}

function triangles(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 4 < ps.length; k++) {
    const w = ps.slice(k, k + 5);
    const up = fit(w.filter((p) => p.high));
    const lo = fit(w.filter((p) => !p.high));
    const first = w[0].i;
    const last = w[4].i;
    const bars = last - first;
    const w0 = up.value(first) - lo.value(first);
    const w1 = up.value(last) - lo.value(last);
    const conv = w1 <= 0.75 * w0;
    const wide = w0 > 0 && w1 >= 1.5 * w0;
    if (Math.max(up.err, lo.err) > tol / 2 || w1 <= 0 || (wide ? w1 < 3 * tol : w0 < (conv ? 2 : 3) * tol || (!conv && Math.abs(w1 - w0) > 0.25 * w0))) continue;
    const dir = (slope: number) => (slope * bars > tol ? 1 : slope * bars < -tol ? -1 : 0);
    const shape = `${dir(up.slope)},${dir(lo.slope)}`;
    const kind = wide ? (shape === "1,-1" ? "broadening" : undefined) : (conv ? SHAPES : CHANNELS)[shape];
    if (!kind) continue;
    const bias = CHART_PATTERN_INFO[kind].bias;
    const s = settle(
      cs,
      last + 1,
      conv ? Math.min(Math.floor(first + (bars * w0) / (w0 - w1)), last + bars) : last + bars,
      (c, i) => (bias !== "bearish" && c.c > up.value(i)) || (bias !== "bullish" && c.c < lo.value(i)),
      (c, i) => (bias === "bullish" && c.c < lo.value(i)) || (bias === "bearish" && c.c > up.value(i)),
    );
    if (!s) continue;
    out.push({
      kind,
      start: first,
      end: s.end,
      points: w,
      lines: [[at(cs, first, up.value(first)), at(cs, s.to, up.value(s.to))], [at(cs, first, lo.value(first)), at(cs, s.to, lo.value(s.to))]],
      confirmed: s.confirmed,
      quality: score(1 - (2 * Math.max(up.err, lo.err)) / tol, wide ? 1 - w0 / w1 : conv ? 1 - w1 / w0 : 1 - (4 * Math.abs(w1 - w0)) / w0),
    });
  }
  return out;
}

function rounds(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 2 < ps.length; k++) {
    const [a, m, b] = ps.slice(k, k + 3);
    const top = Math.max(a.price, b.price);
    const depth = Math.min(a.price, b.price) - m.price;
    const sides = (b.i - m.i) / (m.i - a.i);
    if (!a.high || b.i - a.i < 15 || depth < 3 * tol || Math.abs(a.price - b.price) > Math.max(tol, depth / 5) || sides < 0.5 || sides > 2) continue;
    const round = cs.slice(a.i, b.i + 1).filter((c) => c.l <= m.price + depth / 3).length / (b.i - a.i + 1);
    if (round < 0.45) continue;
    const s = settle(cs, b.i + 1, b.i + Math.floor((b.i - a.i) / 2), (c) => c.c > top, (c) => c.c < m.price + depth / 2);
    if (!s) continue;
    out.push({ kind: "rounding_bottom", start: a.i, end: s.end, points: [a, m, b], lines: [[at(cs, a.i, top), at(cs, s.to, top)]], confirmed: s.confirmed, quality: score(round, Math.min(sides, 1 / sides)) });
  }
  return out;
}

function diamonds(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 5 < ps.length; k++) {
    const w = ps.slice(k, k + 6);
    const hs = w.filter((p) => p.high);
    const ls = w.filter((p) => !p.high);
    const bars = w[5].i - w[0].i;
    if (hs[1].price < Math.max(hs[0].price, hs[2].price) + tol / 2 || ls[1].price > Math.min(ls[0].price, ls[2].price) - tol / 2) continue;
    if (cs[Math.max(0, w[0].i - bars)].c >= ls[1].price) continue;
    const support = through(ls[1], ls[2]);
    const cap = through(hs[1], hs[2]);
    const s = settle(cs, w[5].i + 1, w[5].i + Math.ceil(bars / 2), (c, i) => c.c < support(i), (c, i) => c.c > cap(i));
    if (!s) continue;
    out.push({ kind: "diamond_top", start: w[0].i, end: s.end, points: w, lines: [[ls[1], at(cs, s.to, support(s.to))], [ls[0], ls[1]], [hs[0], hs[1]], [hs[1], hs[2]]], confirmed: s.confirmed, quality: score((hs[1].price - ls[1].price) / (6 * tol)) });
  }
  return out;
}

function harmonics(cs: readonly Candle[], ps: readonly Pivot[], tol: number): Found[] {
  const out: Found[] = [];
  for (let k = 0; k + 4 < ps.length; k++) {
    const [x, a, b, c, d] = ps.slice(k, k + 5);
    const xa = a.price - x.price;
    if (x.high || xa < 4 * tol) continue;
    const ab = (a.price - b.price) / xa;
    const bc = (c.price - b.price) / (a.price - b.price);
    const ad = (a.price - d.price) / xa;
    const hit = bc >= 0.382 && bc <= 0.886 ? HARMONICS.find(([, r1, r2]) => ab >= r1[0] && ab <= r1[1] && ad >= r2[0] && ad <= r2[1]) : undefined;
    if (!hit) continue;
    const [lo, hi] = hit[2];
    out.push({ kind: hit[0], start: x.i, end: d.i, points: [x, a, b, c, d], lines: [[b, d], [x, b]], confirmed: true, quality: score(1 - Math.abs(ad - (lo + hi) / 2) / (hi - lo)) });
  }
  return out;
}

function islands(cs: readonly Candle[], tol: number): Found[] {
  const out: Found[] = [];
  for (let i = 1; i < cs.length; i++) {
    const base = cs[i - 1].h;
    if (cs[i].l - base < tol / 4) continue;
    let floor = cs[i].l;
    let peak = i;
    for (let j = i + 1; j < Math.min(cs.length, i + 11); j++) {
      if (cs[j].h < floor - tol / 4) {
        out.push({ kind: "bearish_island", start: i - 1, end: j, points: [at(cs, i - 1, base), at(cs, peak, cs[peak].h), at(cs, j, cs[j].h)], lines: [[at(cs, i - 1, floor), at(cs, j, floor)]], confirmed: true, quality: score((cs[i].l - base) / tol, (floor - cs[j].h) / tol) });
        break;
      }
      floor = Math.min(floor, cs[j].l);
      if (floor <= base) break;
      if (cs[j].h > cs[peak].h) peak = j;
    }
  }
  return out.slice(-3);
}

function gapTypes(cs: readonly Candle[], tol: number, look = 20, hold = 5): Found[] {
  const out: Found[] = [];
  for (let i = look; i < cs.length; i++) {
    const lo = cs[i - 1].h;
    const hi = cs[i].l;
    if (hi - lo < tol / 2) continue;
    const before = cs.slice(i - look, i);
    const top = Math.max(...before.map((c) => c.h));
    const range = top - Math.min(...before.map((c) => c.l));
    const to = Math.min(cs.length - 1, i + hold);
    const fill = cs.findIndex((c, j) => j > i && j <= to && c.c < lo);
    const trending = cs[i - 1].c - cs[i - look].c > 4 * tol;
    const kind = trending ? (fill >= 0 ? "exhaustion_gap_up" : "runaway_gap_up") : fill < 0 && hi > top && range <= 8 * tol ? "breakaway_gap_up" : null;
    if (!kind) continue;
    out.push({ kind, start: i - 1, end: fill >= 0 ? fill : to, points: [at(cs, i - 1, lo), at(cs, i, hi)], lines: [[at(cs, i - 1, hi), at(cs, to, hi)], [at(cs, i - 1, lo), at(cs, to, lo)]], confirmed: fill >= 0 || to === i + hold, quality: score((hi - lo) / tol) });
  }
  return out.slice(-4);
}

function structure(cs: readonly Candle[], ps: readonly Pivot[], span: number, tol: number): Found[] {
  const breaks: Found[] = [];
  const blocks: Found[] = [];
  const last = cs.length - 1;
  let trend = 0;
  let next = 0;
  let high: Pivot | null = null;
  let low: Pivot | null = null;
  for (let i = 0; i < cs.length; i++) {
    for (; next < ps.length && ps[next].i + span <= i; next++) {
      if (ps[next].high) high = ps[next];
      else low = ps[next];
    }
    const dir = high && cs[i].c > high.price ? 1 : low && cs[i].c < low.price ? -1 : 0;
    if (!dir) continue;
    const p = (dir > 0 ? high : low)!;
    if (dir > 0) high = null;
    else low = null;
    const turn = trend === -dir;
    trend = dir;
    breaks.push({ kind: dir > 0 ? (turn ? "bullish_choch" : "bullish_bos") : turn ? "bearish_choch" : "bearish_bos", start: p.i, end: i, points: [p, at(cs, i, cs[i].c)], lines: [[at(cs, p.i, p.price), at(cs, i, p.price)]], confirmed: true, quality: score(Math.abs(cs[i].c - p.price) / tol) });
    let ext = i;
    for (let j = p.i + 1; j <= i; j++) if (dir > 0 ? cs[j].l < cs[ext].l : cs[j].h > cs[ext].h) ext = j;
    let ob = ext;
    while (ob > Math.max(p.i, ext - 5) && dir * (cs[ob].c - cs[ob].o) >= 0) ob--;
    const { h, l } = cs[ob];
    if (dir * (cs[ob].c - cs[ob].o) >= 0 || cs.some((c, j) => j > i && (dir > 0 ? c.c < l : c.c > h))) continue;
    blocks.push({ kind: dir > 0 ? "bullish_order_block" : "bearish_order_block", start: ob, end: i, points: [at(cs, ob, h)], lines: [[at(cs, ob, h), at(cs, last, h)], [at(cs, ob, l), at(cs, last, l)]], confirmed: true, quality: score((h - l) / tol) });
  }
  return [...breaks.slice(-6), ...blocks.filter((b) => b.kind === "bullish_order_block").slice(-3), ...blocks.filter((b) => b.kind === "bearish_order_block").slice(-3)];
}

function narrow(cs: readonly Candle[], both: boolean): Found[] {
  const out: Found[] = [];
  const range = (i: number) => cs[i].h - cs[i].l;
  for (let i = 6; i < cs.length; i++) {
    const least = (n: number) => Array.from({ length: n - 1 }, (_, j) => range(i - 1 - j)).every((r) => range(i) < r);
    const seven = least(7);
    const to = Math.min(cs.length - 1, i + 3);
    const found = (kind: ChartPatternKind): Found => ({ kind, start: i, end: i, points: [at(cs, i, cs[i].h)], lines: [[at(cs, i, cs[i].h), at(cs, to, cs[i].h)], [at(cs, i, cs[i].l), at(cs, to, cs[i].l)]], confirmed: true, quality: 0.5 });
    if (seven) out.push(found("nr7"));
    if (least(4) && !(seven && both)) out.push(found("nr4"));
  }
  return [...out.filter((f) => f.kind === "nr7").slice(-2), ...out.filter((f) => f.kind === "nr4").slice(-2)];
}

const rank = (k: ChartPatternKind) => RANK.findIndex((r) => r.includes(k));

function finish(f: Found, sign: number): ChartPattern {
  const kind = sign < 0 ? (MIRROR[f.kind] ?? f.kind) : f.kind;
  const flip = (p: Point): Point => ({ i: p.i, t: p.t, price: sign * p.price });
  const { name, bias } = CHART_PATTERN_INFO[kind];
  return { ...f, kind, name, bias, points: f.points.map(flip), lines: f.lines.map(([a, b]): [Point, Point] => [flip(a), flip(b)]) };
}

export function detectChartPatterns(candles: readonly Candle[], kinds: readonly ChartPatternKind[] = DEFAULT_CHART_PATTERN_KINDS, minBars = MIN_BARS): ChartPattern[] {
  if (!kinds.length || candles.length < minBars) return [];
  const tol = candles.reduce((s, c) => s + c.h - c.l, 0) / candles.length;
  if (!(tol > 0)) return [];
  const flipped = flipCandles(candles);
  const tops = (cs: readonly Candle[], ps: Pivot[], span: number) => [...headAndShoulders(cs, ps, tol), ...doubleTops(cs, ps, tol), ...bullFlags(cs, ps, tol), ...pennants(cs, ps, tol), ...sweeps(cs, ps, 10 * span, tol), ...diamonds(cs, ps, tol), ...rounds(cs, ps, tol), ...harmonics(cs, ps, tol)];
  const found = SPANS.flatMap((span) => {
    const up = pivots(candles, span);
    return [...[...tops(candles, up, span), ...triangles(candles, up, tol), ...cups(candles, up, tol), ...structure(candles, up, span, tol)].map((f) => finish(f, 1)), ...tops(flipped, pivots(flipped, span), span).map((f) => finish(f, -1))];
  });
  const bars = (cs: readonly Candle[]) => [...gaps(cs, tol), ...inverseGaps(cs, tol), ...islands(cs, tol), ...gapTypes(cs, tol)];
  const swingsOn = kinds.includes("swing_high") || kinds.includes("swing_low");
  found.push(...[...bars(candles), ...narrow(candles, kinds.includes("nr7")), ...(swingsOn ? swings(candles, SPANS[0]) : [])].map((f) => finish(f, 1)), ...bars(flipped).map((f) => finish(f, -1)));
  const kept: ChartPattern[] = [];
  const shared = (a: ChartPattern, b: ChartPattern) => a.points.filter((p) => b.points.some((q) => q.i === p.i)).length;
  for (const p of found.filter((p) => kinds.includes(p.kind)).sort((a, b) => rank(a.kind) - rank(b.kind) || b.quality - a.quality || a.start - b.start)) {
    if (kept.every((q) => shared(p, q) < 2)) kept.push(p);
  }
  return kept.sort((a, b) => a.start - b.start || a.end - b.end);
}

export function patternHistory(patterns: readonly ChartPattern[]): ChartPattern[] {
  return [...patterns].sort((a, b) => b.end - a.end || b.start - a.start);
}
