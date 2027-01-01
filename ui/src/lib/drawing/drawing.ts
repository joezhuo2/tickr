import { num } from "../format";
import { intervalSpec, type Candle, type Drawing, type DrawingIcon, type DrawingPoint, type IntervalClass } from "../types";

function spacing(times: number[]): number {
  return times.length > 1 ? (times[times.length - 1] - times[0]) / (times.length - 1) || 1 : 1;
}

export function timeToIndex(times: number[], t: number): number {
  if (!times.length) return 0;
  const last = times.length - 1;
  if (t <= times[0]) return (t - times[0]) / spacing(times);
  if (t >= times[last]) return last + (t - times[last]) / spacing(times);
  let lo = 0, hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t) lo = mid; else hi = mid;
  }
  return lo + (t - times[lo]) / (times[hi] - times[lo]);
}

export function indexToTime(times: number[], i: number): number {
  if (!times.length) return 0;
  const last = times.length - 1;
  if (i <= 0) return times[0] + i * spacing(times);
  if (i >= last) return times[last] + (i - last) * spacing(times);
  const lo = Math.floor(i);
  return times[lo] + (i - lo) * (times[lo + 1] - times[lo]);
}

export interface Pixel { x: number; y: number }
export function segmentDistance(p: Pixel, a: Pixel, b: Pixel): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const f = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - a.x - f * dx, p.y - a.y - f * dy);
}
export function hitTest(p: Pixel, a: Pixel, b?: Pixel): boolean {
  return (b ? segmentDistance(p, a, b) : Math.abs(p.y - a.y)) <= 6;
}

export const PEN_MAX_POINTS = 500;

export function simplifyPath<T>(points: T[], pos: (p: T) => Pixel, tolerance = 1.5, max = PEN_MAX_POINTS): T[] {
  if (points.length < 3) return points.slice();
  let min = tolerance;
  for (;;) {
    const kept = [points[0]];
    let last = pos(points[0]);
    for (let i = 1; i < points.length - 1; i++) {
      const p = pos(points[i]);
      if (Math.hypot(p.x - last.x, p.y - last.y) >= min) { kept.push(points[i]); last = p; }
    }
    kept.push(points[points.length - 1]);
    if (kept.length <= max || min > 1e6) return kept;
    min *= 1.5;
  }
}

export function polylineDistance(p: Pixel, path: Pixel[]): number {
  if (!path.length) return Infinity;
  if (path.length === 1) return segmentDistance(p, path[0], path[0]);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, segmentDistance(p, path[i - 1], path[i]));
  return best;
}

export function hitPolyline(p: Pixel, path: Pixel[]): boolean {
  return polylineDistance(p, path) <= 6;
}

export function pathBounds(path: Pixel[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of path) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

export interface History { past: Drawing[][]; present: Drawing[]; future: Drawing[][] }
export function undoReducer(state: History, action: Drawing[] | "undo" | "redo"): History {
  if (action === "undo") return state.past.length ? { past: state.past.slice(0, -1), present: state.past[state.past.length - 1], future: [state.present, ...state.future] } : state;
  if (action === "redo") return state.future.length ? { past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) } : state;
  return { past: [...state.past, state.present], present: action, future: [] };
}

export function rebaseHistory(state: History, list: Drawing[]): History {
  const was = new Map(state.present.map((d) => [d.id, JSON.stringify(d)]));
  const now = new Map(list.map((d) => [d.id, d]));
  const changed = list.filter((d) => was.get(d.id) !== JSON.stringify(d));
  if (!changed.length && was.size === now.size) return { ...state, present: list };
  const added = new Set(changed.filter((d) => !was.has(d.id)).map((d) => d.id));
  const steps = [...state.past, ...state.future];
  const used = [...list, ...steps.flat()];
  const moved = new Map<number, number>();
  for (const id of added) {
    if (!steps.some((s) => s.some((d) => d.id === id))) continue;
    const free = nextDrawingId(used);
    moved.set(id, free);
    used.push({ ...now.get(id)!, id: free });
  }
  const rebase = (step: Drawing[]) => [
    ...step.flatMap((d) => {
      if (moved.has(d.id)) return [{ ...d, id: moved.get(d.id)! }];
      if (!was.has(d.id)) return [d];
      const next = now.get(d.id);
      return next ? [was.get(d.id) === JSON.stringify(next) ? d : next] : [];
    }),
    ...changed.filter((d) => added.has(d.id)),
  ];
  return { past: state.past.map(rebase), present: list, future: state.future.map(rebase) };
}

export function rulerMeasurement(a: DrawingPoint, b: DrawingPoint, times: number[]) {
  const delta = b.price - a.price;
  const percent = a.price ? delta / Math.abs(a.price) * 100 : 0;
  const bars = Math.round(Math.abs(timeToIndex(times, b.t) - timeToIndex(times, a.t)));
  const seconds = Math.abs(b.t - a.t);
  const elapsed = seconds >= 86400 ? `${+(seconds / 86400).toFixed(1)}d` : seconds >= 3600 ? `${+(seconds / 3600).toFixed(1)}h` : seconds >= 60 ? `${+(seconds / 60).toFixed(1)}m` : `${Math.round(seconds)}s`;
  const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
  return { delta, percent, bars, elapsed, label: `${signed(delta)}${a.price ? ` (${signed(percent)}%)` : ""} · ${bars} bars · ${elapsed}` };
}

/** Kinds drawn from two anchor points. */
export const TWO_POINT: ReadonlySet<Drawing["kind"]> = new Set(["trend", "rect", "ray", "fib", "position"] as const);

export const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

/** Retracement levels of the move from `from` to `to`: 0 sits at `to`, 1 back at `from`. */
export function fibLevels(from: number, to: number): { ratio: number; price: number }[] {
  return FIB_RATIOS.map((ratio) => ({ ratio, price: to - (to - from) * ratio }));
}

export function clampReward(v: number): number {
  return Number.isFinite(v) && v > 0 ? Math.min(20, Math.max(0.1, Math.round(v * 10) / 10)) : 2;
}

/** A long (stop below entry) or short trade with its target `reward` times the risk away. */
export function positionLevels(entry: number, stop: number, reward = 2) {
  const risk = Math.abs(entry - stop);
  return { long: stop < entry, risk, riskPct: entry ? (risk / Math.abs(entry)) * 100 : 0, target: entry + (entry - stop) * reward, reward };
}

export function positionPoints(points: DrawingPoint[], reward: number): DrawingPoint[] {
  if (points.length >= 4) return points;
  const [entry, stop] = points;
  const { target } = positionLevels(entry.price, stop.price, reward);
  return [entry, stop, { t: stop.t, price: entry.price > 0 && stop.price > 0 ? Math.max(target, Number.EPSILON) : target }, { t: entry.t, price: stop.price }];
}

export function positionR(points: DrawingPoint[]): { stop: number; target: number } {
  const [entry, stop, target, unit] = points.map((p) => p.price);
  const risk = entry - unit;
  return risk ? { stop: (stop - entry) / risk, target: (target - entry) / risk } : { stop: 0, target: 0 };
}

/** VWAP of typical price from the first candle at or after `from`; null before it or until volume trades. */
export function anchoredVwap(candles: readonly Candle[], from: number): (number | null)[] {
  let pv = 0;
  let vol = 0;
  return candles.map((c) => {
    if (c.t < from) return null;
    pv += ((c.h + c.l + c.c) / 3) * c.v;
    vol += c.v;
    return vol > 0 ? pv / vol : null;
  });
}

/** Where the ray from `a` through `b` leaves the span left..right; `b` itself when vertical. */
export function rayEnd(a: Pixel, b: Pixel, left: number, right: number): Pixel {
  const dx = b.x - a.x;
  if (!dx) return b;
  const k = ((dx > 0 ? right : left) - a.x) / dx;
  return k > 1 ? { x: a.x + dx * k, y: a.y + (b.y - a.y) * k } : b;
}

/** True within 6px of the outline of the box spanned by `a` and `b`. */
export function hitBox(p: Pixel, a: Pixel, b: Pixel): boolean {
  const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a];
  return hitPolyline(p, corners);
}

export function pressAction(hit: { id: number; endpoint: number } | null, selected: number | null, group: readonly number[]): "pan" | "move" | "handle" {
  if (!hit || (hit.id !== selected && !group.includes(hit.id))) return "pan";
  return hit.endpoint >= 0 ? "handle" : "move";
}

export function clickSelects(pressed: { id: number; start: Pixel } | null, end: Pixel): number | null {
  return pressed && Math.hypot(end.x - pressed.start.x, end.y - pressed.start.y) <= 3 ? pressed.id : null;
}

export const DRAWING_COLORS = ["", "#ef4444", "#22c55e", "#3b82f6", "#f59e0b", "#a855f7"];

export function snapPrice(price: number, candle: Pick<Candle, "o" | "h" | "l" | "c"> | undefined, tolerance: number): number {
  if (!candle) return price;
  let best = price;
  let gap = tolerance;
  for (const v of [candle.o, candle.h, candle.l, candle.c]) {
    if (Math.abs(v - price) <= gap) { best = v; gap = Math.abs(v - price); }
  }
  return best;
}

export const POINT_COUNT: Partial<Record<Drawing["kind"], number>> = {
  hline: 1, text: 1, avwap: 1, vline: 1, hray: 1, note: 1, arrowup: 1, arrowdown: 1, icon: 1, pricelabel: 1,
  trend: 2, rect: 2, ray: 2, fib: 2, position: 2, arrow: 2, prange: 2, drange: 2, vprofile: 2, callout: 2,
  gannfan: 2, fibfan: 2, fibtime: 2, ellipse: 2, fibcircle: 2, fibarc: 2, gannbox: 2, trendangle: 2, infoline: 2, barspattern: 2,
  channel: 3, fibext: 3, pitchfork: 3, measuredmove: 3, fibchannel: 3, schiff: 3, modschiff: 3, triangle: 3, arc: 3, curve: 3,
  corrective: 4, abcd: 4, xabcd: 5, headshoulders: 5, impulse: 6, threedrives: 6,
};

export const FIB_EXT_RATIOS = [0, 0.618, 1, 1.618, 2.618];

export function fibExtLevels(a: number, b: number, c: number): { ratio: number; price: number }[] {
  return FIB_EXT_RATIOS.map((ratio) => ({ ratio, price: c + (b - a) * ratio }));
}

export function channelLines(a: Pixel, b: Pixel, c: Pixel): [Pixel, Pixel][] {
  const dx = b.x - a.x;
  const o = dx ? { x: 0, y: c.y - (a.y + ((b.y - a.y) * (c.x - a.x)) / dx) } : { x: c.x - a.x, y: 0 };
  return [[a, b], [{ x: a.x + o.x, y: a.y + o.y }, { x: b.x + o.x, y: b.y + o.y }]];
}

export function pitchforkLines(a: Pixel, b: Pixel, c: Pixel, left: number, right: number): [Pixel, Pixel][] {
  const mid = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
  const d = { x: mid.x - a.x, y: mid.y - a.y };
  const tine = (p: Pixel): [Pixel, Pixel] => [p, rayEnd(p, { x: p.x + d.x, y: p.y + d.y }, left, right)];
  return [[a, rayEnd(a, mid, left, right)], tine(b), tine(c), [b, c]];
}

export function measuredMoveEnd(a: Pixel, b: Pixel, c: Pixel): Pixel {
  return { x: c.x + b.x - a.x, y: c.y + b.y - a.y };
}

export const GANN_RATIOS: [number, number][] = [[1, 8], [1, 4], [1, 3], [1, 2], [1, 1], [2, 1], [3, 1], [4, 1], [8, 1]];

export function gannFanRays(a: Pixel, b: Pixel): { label: string; through: Pixel }[] {
  return GANN_RATIOS.map(([price, time]) => ({ label: `${price}x${time}`, through: { x: b.x, y: a.y + ((b.y - a.y) * price) / time } }));
}

export const FIB_FAN_RATIOS = [0.236, 0.382, 0.5, 0.618, 0.786];

export function fibFanRays(a: Pixel, b: Pixel): { ratio: number; through: Pixel }[] {
  return FIB_FAN_RATIOS.map((ratio) => ({ ratio, through: { x: b.x, y: b.y + (a.y - b.y) * ratio } }));
}

export const FIB_TIME_STEPS = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

export function fibTimeZones(from: number, to: number): { step: number; index: number }[] {
  return FIB_TIME_STEPS.map((step) => ({ step, index: from + (to - from) * step }));
}

export function ellipsePath(a: Pixel, b: Pixel, segments = 64): Pixel[] {
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
  return Array.from({ length: segments + 1 }, (_, i) => ({ x: cx + rx * Math.cos((i / segments) * Math.PI * 2), y: cy + ry * Math.sin((i / segments) * Math.PI * 2) }));
}

export function hitEllipse(p: Pixel, a: Pixel, b: Pixel): boolean {
  return hitPolyline(p, ellipsePath(a, b));
}

export function dropRepeats<T>(points: T[], pos: (p: T) => Pixel, min = 3): T[] {
  const kept: T[] = [];
  for (const q of points) {
    const last = kept.length ? pos(kept[kept.length - 1]) : null;
    const at = pos(q);
    if (!last || Math.hypot(at.x - last.x, at.y - last.y) >= min) kept.push(q);
  }
  return kept;
}

export const brushWidth = (width = 1) => width * 4 + 6;

export function hitBrush(p: Pixel, path: Pixel[], width?: number): boolean {
  return polylineDistance(p, path) <= brushWidth(width) / 2 + 2;
}

export const ICONS: { icon: DrawingIcon; label: string; glyph: string }[] = [
  { icon: "check", label: "Check", glyph: "✓" },
  { icon: "cross", label: "Cross", glyph: "✕" },
  { icon: "star", label: "Star", glyph: "★" },
  { icon: "flag", label: "Flag", glyph: "⚑" },
  { icon: "question", label: "Question", glyph: "?" },
  { icon: "exclamation", label: "Exclamation", glyph: "!" },
  { icon: "up", label: "Up triangle", glyph: "▲" },
  { icon: "down", label: "Down triangle", glyph: "▼" },
];

export const ICON_SIZE = 16;

export function iconBounds(p: Pixel, size = ICON_SIZE) {
  return { minX: p.x - size / 2, maxX: p.x + size / 2, minY: p.y - size / 2, maxY: p.y + size / 2 };
}

export function iconShape(icon: DrawingIcon | undefined, p: Pixel, size = ICON_SIZE): { fill: Pixel[][]; stroke: Pixel[][]; text: string } {
  const r = size / 2;
  const at = (x: number, y: number) => ({ x: p.x + x * r, y: p.y + y * r });
  if (icon === "check") return { fill: [], stroke: [[at(-0.8, 0), at(-0.25, 0.6), at(0.8, -0.6)]], text: "" };
  if (icon === "cross") return { fill: [], stroke: [[at(-0.7, -0.7), at(0.7, 0.7)], [at(0.7, -0.7), at(-0.7, 0.7)]], text: "" };
  if (icon === "star") return { fill: [Array.from({ length: 10 }, (_, i) => { const k = i % 2 ? 0.42 : 1, angle = -Math.PI / 2 + (i * Math.PI) / 5; return at(k * Math.cos(angle), k * Math.sin(angle)); })], stroke: [], text: "" };
  if (icon === "flag") return { fill: [[at(-0.6, -0.9), at(0.8, -0.55), at(-0.6, -0.2)]], stroke: [[at(-0.6, -0.9), at(-0.6, 0.9)]], text: "" };
  if (icon === "up") return { fill: [[at(0, -0.8), at(0.85, 0.7), at(-0.85, 0.7)]], stroke: [], text: "" };
  if (icon === "down") return { fill: [[at(0, 0.8), at(0.85, -0.7), at(-0.85, -0.7)]], stroke: [], text: "" };
  return { fill: [], stroke: [], text: icon === "exclamation" ? "!" : "?" };
}

export function arrowHead(a: Pixel, b: Pixel, size = 9): [Pixel, Pixel] {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const wing = (turn: number) => ({ x: b.x - size * Math.cos(angle + turn), y: b.y - size * Math.sin(angle + turn) });
  return [wing(0.45), wing(-0.45)];
}

export const SHAPE_LABELS: Partial<Record<Drawing["kind"], string[]>> = {
  impulse: ["0", "1", "2", "3", "4", "5"],
  corrective: ["0", "A", "B", "C"],
  xabcd: ["X", "A", "B", "C", "D"],
  headshoulders: ["LS", "", "H", "", "RS"],
  abcd: ["A", "B", "C", "D"],
  threedrives: ["0", "1", "A", "2", "B", "3"],
};

export function pointLabel(path: Pixel[], i: number, gap = 6): { x: number; y: number; above: boolean } {
  const p = path[i];
  const near = [path[i - 1], path[i + 1]].filter((q): q is Pixel => !!q);
  const above = near.reduce((s, q) => s + q.y, 0) >= p.y * near.length;
  return { x: p.x, y: above ? p.y - gap : p.y + gap, above };
}

const legRatio = (n: number, m: number) => (m ? Math.abs(n / m) : 0);

export function harmonicRatios([x, a, b, c, d]: number[]): { from: number; to: number; label: string; ratio: number }[] {
  const r = legRatio;
  return [
    { from: 0, to: 2, label: "AB/XA", ratio: r(b - a, a - x) },
    { from: 1, to: 3, label: "BC/AB", ratio: r(c - b, b - a) },
    { from: 2, to: 4, label: "CD/BC", ratio: r(d - c, c - b) },
    { from: 0, to: 4, label: "AD/XA", ratio: r(d - a, a - x) },
  ];
}

export function patternRatios(kind: Drawing["kind"], prices: number[]): { from: number; to: number; label: string; ratio: number }[] {
  if (kind === "xabcd") return harmonicRatios(prices);
  if (kind !== "abcd") return [];
  const [a, b, c, d] = prices;
  return [
    { from: 0, to: 2, label: "BC/AB", ratio: legRatio(c - b, b - a) },
    { from: 1, to: 3, label: "CD/BC", ratio: legRatio(d - c, c - b) },
  ];
}

export function necklineEnds(pts: Pixel[]): [Pixel, Pixel] {
  const [n1, n2] = [pts[1], pts[3]];
  const dx = n2.x - n1.x;
  if (!dx) return [n1, n2];
  const xs = pts.map((p) => p.x);
  const at = (x: number) => ({ x, y: n1.y + ((n2.y - n1.y) * (x - n1.x)) / dx });
  return [at(Math.min(...xs)), at(Math.max(...xs))];
}

export function shapeSegments(kind: Drawing["kind"], pts: Pixel[]): [Pixel, Pixel][] {
  const legs = pts.slice(1).map((p, i): [Pixel, Pixel] => [pts[i], p]);
  if (kind === "xabcd") return [...legs, ...[[0, 2], [1, 3], [2, 4], [0, 4]].map(([i, j]): [Pixel, Pixel] => [pts[i], pts[j]])];
  if (kind === "headshoulders") return [...legs, necklineEnds(pts)];
  return legs;
}

export function inBounds(p: Pixel, b: { minX: number; maxX: number; minY: number; maxY: number }, pad = 0): boolean {
  return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
}

export function markerPath(p: Pixel, up: boolean, size = 12): Pixel[] {
  const s = up ? 1 : -1;
  const head = p.y + s * (2 + size / 2), tail = p.y + s * (2 + size * 1.4), w = size / 2, stem = size / 5;
  return [{ x: p.x, y: p.y + s * 2 }, { x: p.x + w, y: head }, { x: p.x + stem, y: head }, { x: p.x + stem, y: tail }, { x: p.x - stem, y: tail }, { x: p.x - stem, y: head }, { x: p.x - w, y: head }];
}

export function calloutGeometry(a: Pixel, b: Pixel, textWidth: number) {
  const box = { minX: b.x, maxX: b.x + textWidth + 12, minY: b.y - 10, maxY: b.y + 10 };
  const tail = { x: Math.max(box.minX, Math.min(box.maxX, a.x)), y: Math.max(box.minY, Math.min(box.maxY, a.y)) };
  return { box, tail };
}

export function hitCallout(p: Pixel, a: Pixel, b: Pixel, textWidth: number): boolean {
  const { box, tail } = calloutGeometry(a, b, textWidth);
  return inBounds(p, box, 3) || hitTest(p, a, tail);
}

export const DRAWING_NAMES: Record<Drawing["kind"], string> = {
  hline: "Level", trend: "Trend line", text: "Text", pen: "Pen", rect: "Box", ray: "Ray", fib: "Fib retracement",
  position: "Long / short position", avwap: "Anchored VWAP", vline: "Vertical line", hray: "Horizontal ray", arrow: "Arrow",
  prange: "Price range", drange: "Date range", channel: "Channel", fibext: "Fib extension", pitchfork: "Pitchfork", measuredmove: "Measured move",
  vprofile: "Volume profile", note: "Note", arrowup: "Arrow up", arrowdown: "Arrow down", callout: "Callout",
  impulse: "Elliott impulse (1-5)", corrective: "Elliott correction (A-B-C)", xabcd: "XABCD pattern", headshoulders: "Head and shoulders",
  gannfan: "Gann fan", fibfan: "Fib fan", fibtime: "Fib time zones", ellipse: "Ellipse", polyline: "Polyline", brush: "Brush", icon: "Icon",
  fibcircle: "Fib circles", fibarc: "Fib arcs", fibchannel: "Fib channel", gannbox: "Gann box", schiff: "Schiff pitchfork",
  modschiff: "Modified Schiff pitchfork", trendangle: "Trend angle", infoline: "Info line", triangle: "Triangle", arc: "Arc", curve: "Curve",
  abcd: "ABCD pattern", threedrives: "Three drives pattern", barspattern: "Bars pattern", pricelabel: "Price label",
};

export function drawingSummary(d: Drawing): string {
  if (d.text) {
    const line = d.text.split("\n")[0].trim();
    return line.length > 40 ? `${line.slice(0, 39)}…` : line;
  }
  if (d.kind === "pen" || d.kind === "polyline" || d.kind === "brush") return `${d.points.length} points`;
  if (d.kind === "barspattern") return `${d.points.length / 4} bars`;
  if (d.kind === "icon") return `${ICONS.find((i) => i.icon === d.icon)?.label ?? ""} ${num(d.points[0].price)}`.trim();
  const first = num(d.points[0].price);
  return d.points.length > 1 ? `${first} → ${num(d.points[d.points.length - 1].price)}` : first;
}

export interface DrawingStyle { color: string; width: number; dashed: boolean }
export interface StyleTemplate extends DrawingStyle { name: string }
export interface DrawingStyles { defaults: Partial<Record<Drawing["kind"], DrawingStyle>>; templates: StyleTemplate[] }
export const MAX_TEMPLATES = 20;
export const MAX_WIDTH = 8;
export const WIDTHS = Array.from({ length: MAX_WIDTH }, (_, i) => i + 1);

export function clampWidth(v: number): number {
  return Number.isFinite(v) ? Math.min(MAX_WIDTH, Math.max(1, Math.round(v))) : 1;
}

export function nextDrawingId(list: readonly Drawing[]): number {
  const ids = new Set(list.map((d) => d.id));
  let id = 0;
  while (ids.has(id)) id++;
  return id;
}

export function copyDrawing(d: Drawing, list: readonly Drawing[], times: number[], bars = 3, priceShift = 0.01, drop = 0): Drawing {
  const points = d.points.map((p) => ({ t: Math.round(indexToTime(times, timeToIndex(times, p.t) + bars)), price: p.price * (1 - priceShift) - drop }));
  return { ...d, id: nextDrawingId(list), points, locked: false, hidden: false };
}

export const INTERVAL_CLASSES: { cls: IntervalClass; label: string }[] = [
  { cls: "minutes", label: "Minutes" },
  { cls: "hours", label: "Hours" },
  { cls: "days", label: "Days" },
  { cls: "weeks", label: "Weeks/Months" },
];

export function intervalClass(interval: string): IntervalClass | null {
  const s = intervalSpec(interval)?.seconds;
  return s == null ? null : s < 3600 ? "minutes" : s < 86_400 ? "hours" : s < 604_800 ? "days" : "weeks";
}

export function visibleOn(d: Pick<Drawing, "visible">, cls: IntervalClass | null): boolean {
  return !cls || !d.visible?.length || d.visible.includes(cls);
}

export function toggleVisible(visible: readonly IntervalClass[] | undefined, cls: IntervalClass): IntervalClass[] | undefined {
  const has = new Set(visible);
  if (has.has(cls)) has.delete(cls); else has.add(cls);
  const next = INTERVAL_CLASSES.map((c) => c.cls).filter((c) => has.has(c));
  return next.length && next.length < INTERVAL_CLASSES.length ? next : undefined;
}

export function cleanStyle(v: unknown): DrawingStyle {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    color: typeof o.color === "string" && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color : "",
    width: typeof o.width === "number" && Number.isInteger(o.width) && o.width >= 1 && o.width <= MAX_WIDTH ? o.width : 1,
    dashed: o.dashed === true,
  };
}

export function cleanDrawingStyles(v: unknown): DrawingStyles {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const raw = o.defaults && typeof o.defaults === "object" ? o.defaults : {};
  const defaults = Object.fromEntries(Object.entries(raw).filter(([k]) => Object.hasOwn(DRAWING_NAMES, k)).map(([k, s]) => [k, cleanStyle(s)]));
  let templates: StyleTemplate[] = [];
  for (const t of Array.isArray(o.templates) ? o.templates : []) templates = saveTemplate(templates, typeof t?.name === "string" ? t.name : "", cleanStyle(t), false);
  return { defaults, templates };
}

export function saveTemplate(list: StyleTemplate[], name: string, style: DrawingStyle, replace = true): StyleTemplate[] {
  const n = name.trim().slice(0, 40);
  const i = list.findIndex((t) => t.name === n);
  if (!n || (i >= 0 && !replace) || (i < 0 && list.length >= MAX_TEMPLATES)) return list;
  const next = { name: n, color: style.color, width: style.width, dashed: style.dashed };
  return i >= 0 ? list.map((t, k) => (k === i ? next : t)) : [...list, next];
}
