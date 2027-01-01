import type { Drawing, DrawingPoint } from "../types";
import { POINT_COUNT, type Pixel, SHAPE_LABELS, anchoredVwap, channelLines, fibExtLevels, fibFanRays, fibLevels, fibTimeZones, gannFanRays, hitBox, hitBrush, hitCallout, hitEllipse, hitPolyline, hitTest, iconBounds, inBounds, markerPath, measuredMoveEnd, pathBounds, pitchforkLines, positionPoints, rayEnd, segmentDistance, shapeSegments, timeToIndex, visibleOn } from "./drawing";
import { SHAPE_KINDS, type ShapeView, drawingShape, hitShape } from "./drawShapes";
import { drawingFlag } from "./drawGroupStore.svelte";
import { rr } from "./drawingDefaults.svelte";
import type { Scene } from "../chart/paint/scene";

export const multi = (kind: string) => (POINT_COUNT[kind as Drawing["kind"]] ?? 0) >= 2;
export const handles = (kind: string) => (multi(kind) && kind !== "barspattern") || kind === "polyline";
export const stroked = (kind: string) => kind === "pen" || kind === "brush";

export function screen(scene: Scene, p: DrawingPoint): Pixel {
  const { geo } = scene;
  return { x: geo.x(timeToIndex(scene.axisTimes, p.t)), y: geo.y(p.price) };
}

export function avwapPath(scene: Scene, d: Drawing): Pixel[] {
  const { candles, geo } = scene;
  return anchoredVwap(candles, d.points[0].t).flatMap((val, i) => (val == null ? [] : [{ x: geo.x(i), y: geo.y(val) }]));
}

export function positionTargetY(scene: Scene, d: Drawing): number {
  return scene.geo.y(positionPoints(d.points, rr.reward)[2].price);
}

export function positionRight(a: Pixel, b: Pixel): number {
  return Math.max(a.x, b.x, Math.min(a.x, b.x) + 90);
}

export function onAxis(scene: Scene, p: Pixel) {
  const { width, PAD, geo } = scene;
  return !geo.hidePrice && p.x > width - PAD.r && p.y >= PAD.t && p.y <= PAD.t + geo.priceH;
}

export function inPlot(scene: Scene, p: Pixel) {
  const { PAD, width, geo } = scene;
  return !geo.hidePrice && p.x >= PAD.l && p.x <= width - PAD.r && p.y >= PAD.t && p.y <= PAD.t + geo.mainH;
}

export function shapeView(scene: Scene, ctx: CanvasRenderingContext2D | null | undefined): ShapeView {
  const { PAD, width } = scene;
  return { left: PAD.l, right: width - PAD.r, times: scene.axisTimes, measure: (text) => ctx?.measureText(text).width ?? 0 };
}

export function hitDrawing(scene: Scene, p: Pixel, skip: readonly number[] = []) {
  const { width, PAD, geo, tools, axisTimes, intervalCls } = scene;
  if (tools.hideDrawings) return null;
  const ctx = scene.canvas?.getContext("2d");
  if (ctx) ctx.font = `11px ${getComputedStyle(scene.canvas!).getPropertyValue("--font")}`;
  for (const d of [...tools.list].reverse()) {
    if (drawingFlag(tools.drawingSymbol, d, "hidden") || drawingFlag(tools.drawingSymbol, d, "locked") || !visibleOn(d, intervalCls) || skip.includes(d.id)) continue;
    if (!handles(d.kind) && SHAPE_KINDS.has(d.kind)) {
      if (hitShape(p, drawingShape(d, d.points.map((p) => screen(scene, p)), shapeView(scene, ctx)))) return { drawing: d, endpoint: -1 };
      continue;
    }
    if (stroked(d.kind)) {
      if (d.kind === "brush" ? hitBrush(p, d.points.map((p) => screen(scene, p)), d.width) : hitPolyline(p, d.points.map((p) => screen(scene, p)))) return { drawing: d, endpoint: -1 };
      continue;
    }
    const a = screen(scene, d.points[0]);
    if (d.kind === "hline" && hitTest(p, a)) return { drawing: d, endpoint: -1 };
    if (d.kind === "text" && inPlot(scene, a) && p.x >= a.x - 6 && p.x <= a.x + (ctx?.measureText(d.text).width ?? 0) + 6 && Math.abs(p.y - a.y) <= 12) return { drawing: d, endpoint: -1 };
    if (d.kind === "avwap" && hitPolyline(p, avwapPath(scene, d))) return { drawing: d, endpoint: -1 };
    if (d.kind === "vline" && Math.abs(p.x - a.x) <= 6) return { drawing: d, endpoint: -1 };
    if (d.kind === "hray" && p.x >= a.x - 6 && Math.abs(p.y - a.y) <= 6) return { drawing: d, endpoint: -1 };
    if ((d.kind === "arrowup" || d.kind === "arrowdown") && inBounds(p, pathBounds(markerPath(a, d.kind === "arrowup")), 3)) return { drawing: d, endpoint: -1 };
    if (d.kind === "icon" && inBounds(p, iconBounds(a), 3)) return { drawing: d, endpoint: -1 };
    if (handles(d.kind)) {
      const pts = (d.kind === "position" ? positionPoints(d.points, rr.reward).slice(0, 3) : d.points).map((p) => screen(scene, p));
      const b = pts[1];
      const c = pts[2] ?? b;
      const right = width - PAD.r;
      if (d.id === tools.selected) {
        for (const [i, point] of pts.entries()) if (segmentDistance(p, point, point) <= 6) return { drawing: d, endpoint: i };
      }
      const left = Math.min(a.x, b.x);
      const hit =
        d.kind === "trend" || d.kind === "arrow" ? hitTest(p, a, b)
        : d.kind === "prange" || d.kind === "drange" || d.kind === "vprofile" ? hitBox(p, a, b)
        : d.kind === "channel" ? channelLines(a, b, c).some(([s, e]) => hitTest(p, s, e))
        : d.kind === "pitchfork" ? pitchforkLines(a, b, c, PAD.l, right).some(([s, e]) => hitTest(p, s, e))
        : d.kind === "measuredmove" ? [[a, b], [b, c], [c, measuredMoveEnd(a, b, c)]].some(([s, e]) => hitTest(p, s, e))
        : d.kind === "fibext" ? p.x >= c.x - 6 && fibExtLevels(d.points[0].price, d.points[1].price, d.points[2].price).some((l) => Math.abs(p.y - geo.y(l.price)) <= 6)
        : SHAPE_LABELS[d.kind] ? shapeSegments(d.kind, pts).some(([s, e]) => hitTest(p, s, e))
        : d.kind === "callout" ? hitCallout(p, a, b, ctx?.measureText(d.text).width ?? 0)
        : d.kind === "ray" ? hitTest(p, a, rayEnd(a, b, PAD.l, right))
        : d.kind === "rect" ? hitBox(p, a, b)
        : d.kind === "gannfan" ? gannFanRays(a, b).some((r) => hitTest(p, a, rayEnd(a, r.through, PAD.l, right)))
        : d.kind === "fibfan" ? fibFanRays(a, b).some((r) => hitTest(p, a, rayEnd(a, r.through, PAD.l, right)))
        : d.kind === "fibtime" ? fibTimeZones(timeToIndex(axisTimes, d.points[0].t), timeToIndex(axisTimes, d.points[1].t)).some((z) => Math.abs(p.x - geo.x(z.index)) <= 6)
        : d.kind === "ellipse" ? hitEllipse(p, a, b)
        : d.kind === "polyline" ? hitPolyline(p, pts)
        : SHAPE_KINDS.has(d.kind) ? hitShape(p, drawingShape(d, pts, shapeView(scene, ctx)))
        : d.kind === "fib" ? p.x >= left - 6 && fibLevels(d.points[0].price, d.points[1].price).some((l) => Math.abs(p.y - geo.y(l.price)) <= 6)
        : p.x >= left - 6 && p.x <= positionRight(a, b) + 6 && p.y >= Math.min(b.y, positionTargetY(scene, d)) - 6 && p.y <= Math.max(b.y, positionTargetY(scene, d)) + 6;
      if (hit) return { drawing: d, endpoint: -1 };
    }
  }
  return null;
}
