import { num } from "../format";
import { FIB_RATIOS, channelLines, hitPolyline, inBounds, indexToTime, pitchforkLines, rulerMeasurement, timeToIndex, type Pixel } from "./drawing";
import type { Candle, Drawing, DrawingPoint } from "../types";

export interface Bounds { minX: number; maxX: number; minY: number; maxY: number }
export interface Label { x: number; y: number; text: string }
export interface Shape { lines: Pixel[][]; fills: Pixel[][]; labels: Label[]; boxes: Bounds[] }
export interface ShapeView { left: number; right: number; times: number[]; measure: (text: string) => number }

export const SHAPE_KINDS: ReadonlySet<Drawing["kind"]> = new Set([
  "fibcircle", "fibarc", "fibchannel", "gannbox", "schiff", "modschiff", "trendangle", "infoline", "triangle", "arc", "curve", "barspattern", "pricelabel",
] as const);

export const FIB_CIRCLE_RATIOS = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
export const FIB_ARC_RATIOS = [0.382, 0.5, 0.618, 1];
export const GANN_BOX_RATIOS = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1];
export const BARS_PATTERN_MAX = 120;

export function arcPath(c: Pixel, r: number, from: number, to: number, segments = 48): Pixel[] {
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / segments;
    return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
  });
}

export function fibCircles(a: Pixel, b: Pixel): { ratio: number; r: number }[] {
  const r = Math.hypot(b.x - a.x, b.y - a.y);
  return FIB_CIRCLE_RATIOS.map((ratio) => ({ ratio, r: r * ratio }));
}

export function fibArcs(a: Pixel, b: Pixel): { ratio: number; path: Pixel[] }[] {
  const r = Math.hypot(b.x - a.x, b.y - a.y);
  const down = a.y > b.y;
  return FIB_ARC_RATIOS.map((ratio) => ({ ratio, path: arcPath(b, r * ratio, down ? 0 : Math.PI, down ? Math.PI : Math.PI * 2) }));
}

export function fibChannelLines(a: Pixel, b: Pixel, c: Pixel): { ratio: number; line: [Pixel, Pixel] }[] {
  const [, [s]] = channelLines(a, b, c);
  const o = { x: s.x - a.x, y: s.y - a.y };
  return FIB_RATIOS.map((ratio) => ({ ratio, line: [{ x: a.x + o.x * ratio, y: a.y + o.y * ratio }, { x: b.x + o.x * ratio, y: b.y + o.y * ratio }] }));
}

export function gannBoxLines(a: Pixel, b: Pixel): [Pixel, Pixel][] {
  const grid = GANN_BOX_RATIOS.flatMap((r): [Pixel, Pixel][] => {
    const x = a.x + (b.x - a.x) * r, y = a.y + (b.y - a.y) * r;
    return [[{ x, y: a.y }, { x, y: b.y }], [{ x: a.x, y }, { x: b.x, y }]];
  });
  return [...grid, [a, b], [{ x: a.x, y: b.y }, { x: b.x, y: a.y }]];
}

export function schiffHandle(a: Pixel, b: Pixel, modified: boolean): Pixel {
  return { x: modified ? (a.x + b.x) / 2 : a.x, y: (a.y + b.y) / 2 };
}

export function trendAngle(a: Pixel, b: Pixel): number {
  return (Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180) / Math.PI;
}

export function circleThrough(a: Pixel, b: Pixel, c: Pixel): { c: Pixel; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const sa = a.x * a.x + a.y * a.y, sb = b.x * b.x + b.y * b.y, sc = c.x * c.x + c.y * c.y;
  const center = { x: (sa * (b.y - c.y) + sb * (c.y - a.y) + sc * (a.y - b.y)) / d, y: (sa * (c.x - b.x) + sb * (a.x - c.x) + sc * (b.x - a.x)) / d };
  return { c: center, r: Math.hypot(a.x - center.x, a.y - center.y) };
}

export function arcThrough(a: Pixel, b: Pixel, m: Pixel, segments = 48): Pixel[] {
  const circle = circleThrough(a, m, b);
  if (!circle) return [a, b];
  const angle = (p: Pixel) => Math.atan2(p.y - circle.c.y, p.x - circle.c.x);
  const turn = (v: number) => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const start = angle(a), toEnd = turn(angle(b) - start), toMid = turn(angle(m) - start);
  return arcPath(circle.c, circle.r, start, start + (toMid <= toEnd ? toEnd : toEnd - Math.PI * 2), segments);
}

export function curveThrough(a: Pixel, b: Pixel, m: Pixel, segments = 32): Pixel[] {
  const q = { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 };
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments, u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * q.x + t * t * b.x, y: u * u * a.y + 2 * u * t * q.y + t * t * b.y };
  });
}

export function barsPatternPoints(candles: readonly Candle[], times: number[], t0: number, t1: number): DrawingPoint[] {
  if (!candles.length) return [];
  const at = (t: number) => Math.max(0, Math.min(candles.length - 1, Math.round(timeToIndex(times, t))));
  const lo = at(Math.min(t0, t1)), hi = Math.min(at(Math.max(t0, t1)), lo + BARS_PATTERN_MAX - 1);
  const n = hi - lo + 1;
  return candles.slice(lo, hi + 1).flatMap((c, k) => {
    const t = Math.round(indexToTime(times, lo + k + n));
    return [c.o, c.h, c.l, c.c].map((price) => ({ t, price }));
  });
}

export function barsPatternLines(pts: Pixel[]): Pixel[][] {
  const tick = pts.length >= 8 ? Math.max(1, Math.abs(pts[4].x - pts[0].x) / 3) : 3;
  const lines: Pixel[][] = [];
  for (let i = 0; i + 3 < pts.length; i += 4) {
    const [o, h, l, c] = pts.slice(i, i + 4);
    lines.push([h, l], [{ x: o.x - tick, y: o.y }, o], [c, { x: c.x + tick, y: c.y }]);
  }
  return lines;
}

function boxed(x: number, y: number, text: string, measure: (text: string) => number): { label: Label; box: Bounds } {
  return { label: { x, y, text }, box: { minX: x - 3, maxX: x + measure(text) + 3, minY: y - 14, maxY: y + 2 } };
}

export function drawingShape(d: Drawing, pts: Pixel[], view: ShapeView): Shape {
  const s: Shape = { lines: [], fills: [], labels: [], boxes: [] };
  const [a, b = a, c = b] = pts;
  if (d.kind === "fibcircle") {
    for (const f of fibCircles(a, b)) {
      s.lines.push(arcPath(a, f.r, 0, Math.PI * 2, 64));
      s.labels.push({ x: a.x + f.r + 3, y: a.y - 2, text: String(f.ratio) });
    }
    s.lines.push([a, b]);
  } else if (d.kind === "fibarc") {
    for (const f of fibArcs(a, b)) {
      s.lines.push(f.path);
      s.labels.push({ x: f.path[24].x + 3, y: f.path[24].y - 2, text: String(f.ratio) });
    }
    s.lines.push([a, b]);
  } else if (d.kind === "fibchannel") {
    for (const f of fibChannelLines(a, b, c)) {
      s.lines.push(f.line);
      s.labels.push({ x: f.line[0].x + 3, y: f.line[0].y - 2, text: String(f.ratio) });
    }
  } else if (d.kind === "gannbox") {
    s.fills.push([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]);
    s.lines.push(...gannBoxLines(a, b));
    for (const r of GANN_BOX_RATIOS) s.labels.push({ x: a.x + (b.x - a.x) * r + 2, y: Math.min(a.y, b.y) - 2, text: String(r) });
  } else if (d.kind === "schiff" || d.kind === "modschiff") {
    const h = schiffHandle(a, b, d.kind === "modschiff");
    s.lines.push([a, h], ...pitchforkLines(h, b, c, view.left, view.right));
  } else if (d.kind === "trendangle") {
    const deg = trendAngle(a, b), side = b.x < a.x ? -1 : 1, r = 30, rad = (deg * Math.PI) / 180;
    s.lines.push([a, b], [a, { x: a.x + side * r * 1.5, y: a.y }], side > 0 ? arcPath(a, r, 0, -rad, 16) : arcPath(a, r, Math.PI, Math.PI + rad, 16));
    const text = `${deg.toFixed(1)}°`;
    s.labels.push({ x: side > 0 ? a.x + r + 6 : a.x - r - 6 - view.measure(text), y: a.y - 3, text });
  } else if (d.kind === "infoline") {
    s.lines.push([a, b]);
    const { label, box } = boxed(b.x + 6, b.y - 4, rulerMeasurement(d.points[0], d.points[1], view.times).label, view.measure);
    s.labels.push(label);
    s.boxes.push(box);
  } else if (d.kind === "triangle") {
    s.fills.push([a, b, c]);
    s.lines.push([a, b, c, a]);
  } else if (d.kind === "arc") {
    s.lines.push(arcThrough(a, b, c));
  } else if (d.kind === "curve") {
    s.lines.push(curveThrough(a, b, c));
  } else if (d.kind === "barspattern") {
    if (pts.length < 4) s.lines.push([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a]);
    else s.lines.push(...barsPatternLines(pts));
  } else if (d.kind === "pricelabel") {
    const { label, box } = boxed(a.x + 12, a.y - 10, num(d.points[0].price), view.measure);
    s.lines.push([a, { x: box.minX, y: box.maxY }]);
    s.labels.push(label);
    s.boxes.push(box);
  }
  return s;
}

export function hitShape(p: Pixel, s: Shape): boolean {
  return s.lines.some((l) => hitPolyline(p, l)) || s.boxes.some((b) => inBounds(p, b));
}
