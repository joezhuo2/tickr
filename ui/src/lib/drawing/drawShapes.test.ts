import { describe, expect, it } from "vitest";
import { DRAWING_NAMES, POINT_COUNT, SHAPE_LABELS, drawingSummary, patternRatios } from "./drawing";
import { BARS_PATTERN_MAX, SHAPE_KINDS, arcThrough, barsPatternLines, barsPatternPoints, circleThrough, curveThrough, drawingShape, fibArcs, fibChannelLines, fibCircles, gannBoxLines, hitShape, schiffHandle, trendAngle, type ShapeView } from "./drawShapes";
import { MORE_TOOLS } from "./drawTools";
import type { Candle, Drawing } from "../types";

const view: ShapeView = { left: 0, right: 1000, times: [0, 60, 120, 180, 240], measure: (t) => t.length * 6 };
const make = (kind: Drawing["kind"], prices: number[], t = 60): Drawing => ({ id: 1, kind, points: prices.map((price, i) => ({ t: i * t, price })), text: "" });

describe("new drawing tool geometry", () => {
  it("scales Fib circles around the first point by the distance to the second", () => {
    const c = fibCircles({ x: 0, y: 0 }, { x: 30, y: 40 });
    expect(c.find((f) => f.ratio === 1)!.r).toBe(50);
    expect(c.find((f) => f.ratio === 0.5)!.r).toBe(25);
  });

  it("opens Fib arcs from the second point toward the first", () => {
    const below = fibArcs({ x: 0, y: 100 }, { x: 100, y: 0 });
    expect(below.every((f) => f.path.every((p) => p.y >= -1e-9))).toBe(true);
    const above = fibArcs({ x: 0, y: 0 }, { x: 100, y: 100 });
    expect(above.every((f) => f.path.every((p) => p.y <= 100 + 1e-9))).toBe(true);
    expect(Math.hypot(below[3].path[24].x - 100, below[3].path[24].y)).toBeCloseTo(Math.hypot(100, 100));
  });

  it("spaces the Fib channel lines by ratio between the base line and the third point", () => {
    const lines = fibChannelLines({ x: 0, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 140 });
    expect(lines.find((l) => l.ratio === 0)!.line[0]).toEqual({ x: 0, y: 100 });
    expect(lines.find((l) => l.ratio === 1)!.line[0]).toEqual({ x: 0, y: 140 });
    expect(lines.find((l) => l.ratio === 0.5)!.line[1]).toEqual({ x: 100, y: 20 });
  });

  it("draws the Gann box grid and both diagonals", () => {
    const lines = gannBoxLines({ x: 0, y: 0 }, { x: 100, y: 200 });
    expect(lines).toContainEqual([{ x: 50, y: 0 }, { x: 50, y: 200 }]);
    expect(lines).toContainEqual([{ x: 0, y: 100 }, { x: 100, y: 100 }]);
    expect(lines).toContainEqual([{ x: 0, y: 200 }, { x: 100, y: 0 }]);
  });

  it("moves the Schiff handle halfway in price, and the modified one halfway in time too", () => {
    expect(schiffHandle({ x: 0, y: 0 }, { x: 40, y: 100 }, false)).toEqual({ x: 0, y: 50 });
    expect(schiffHandle({ x: 0, y: 0 }, { x: 40, y: 100 }, true)).toEqual({ x: 20, y: 50 });
  });

  it("measures the trend angle on screen, positive when rising, either direction", () => {
    expect(trendAngle({ x: 0, y: 100 }, { x: 100, y: 0 })).toBeCloseTo(45);
    expect(trendAngle({ x: 100, y: 100 }, { x: 0, y: 0 })).toBeCloseTo(45);
    expect(trendAngle({ x: 0, y: 0 }, { x: 100, y: 0 })).toBe(0);
    expect(trendAngle({ x: 0, y: 0 }, { x: 10, y: 10 })).toBeCloseTo(-45);
  });

  it("runs an arc from start to end through the third point, or a line when they are collinear", () => {
    const a = { x: -10, y: 0 }, b = { x: 10, y: 0 }, m = { x: 0, y: 10 };
    expect(circleThrough(a, b, m)!.r).toBeCloseTo(10);
    const arc = arcThrough(a, b, m);
    expect(arc[0].x).toBeCloseTo(-10);
    expect(arc[arc.length - 1].x).toBeCloseTo(10);
    expect(arc.every((p) => p.y >= -1e-9)).toBe(true);
    expect(arc[24].y).toBeCloseTo(10);
    expect(arcThrough(a, b, { x: 0, y: -10 }).every((p) => p.y <= 1e-9)).toBe(true);
    expect(arcThrough(a, b, { x: 0, y: 0 })).toEqual([a, b]);
  });

  it("bends the curve through the third point at its middle", () => {
    const path = curveThrough({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 40 });
    expect(path[0]).toEqual({ x: 0, y: 0 });
    expect(path[16].x).toBeCloseTo(50);
    expect(path[16].y).toBeCloseTo(40);
    expect(path[32]).toEqual({ x: 100, y: 0 });
  });

  it("copies the bars of the picked range and places them right after it", () => {
    const candles: Candle[] = [1, 2, 3, 4, 5].map((v, i) => ({ t: i * 60, o: v, h: v + 1, l: v - 0.5, c: v + 0.5, v: 1 }));
    const pts = barsPatternPoints(candles, view.times, 120, 60);
    expect(pts).toHaveLength(8);
    expect(pts.slice(0, 4)).toEqual([2, 3, 1.5, 2.5].map((price) => ({ t: 180, price })));
    expect(pts[4].t).toBe(240);
    expect(barsPatternPoints([], [], 0, 1)).toEqual([]);
    const many = Array.from({ length: 300 }, (_, i) => ({ t: i, o: 1, h: 2, l: 0.5, c: 1.5, v: 1 }));
    expect(barsPatternPoints(many, many.map((c) => c.t), 0, 299)).toHaveLength(BARS_PATTERN_MAX * 4);
  });

  it("draws each copied bar as a high-low line with open and close ticks", () => {
    const lines = barsPatternLines([{ x: 0, y: 5 }, { x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 7 }, { x: 9, y: 5 }, { x: 9, y: 0 }, { x: 9, y: 10 }, { x: 9, y: 7 }]);
    expect(lines).toHaveLength(6);
    expect(lines[0]).toEqual([{ x: 0, y: 0 }, { x: 0, y: 10 }]);
    expect(lines[1]).toEqual([{ x: -3, y: 5 }, { x: 0, y: 5 }]);
    expect(lines[2]).toEqual([{ x: 0, y: 7 }, { x: 3, y: 7 }]);
  });
});

describe("drawingShape and hitShape", () => {
  it("labels the info line with the move and hits its line and label", () => {
    const s = drawingShape(make("infoline", [100, 110]), [{ x: 0, y: 100 }, { x: 100, y: 0 }], view);
    expect(s.labels[0].text).toBe("+10.00 (+10.00%) · 1 bars · 1m");
    expect(hitShape({ x: 50, y: 50 }, s)).toBe(true);
    expect(hitShape({ x: 110, y: -8 }, s)).toBe(true);
    expect(hitShape({ x: 0, y: 0 }, s)).toBe(false);
  });

  it("labels the trend angle in degrees", () => {
    const s = drawingShape(make("trendangle", [1, 2]), [{ x: 0, y: 100 }, { x: 100, y: 0 }], view);
    expect(s.labels[0].text).toBe("45.0°");
  });

  it("shows the price in a box beside a price label and hits the box", () => {
    const s = drawingShape(make("pricelabel", [123.4]), [{ x: 50, y: 50 }], view);
    expect(s.labels[0].text).toBe("123.40");
    expect(hitShape({ x: 70, y: 35 }, s)).toBe(true);
    expect(hitShape({ x: 0, y: 100 }, s)).toBe(false);
  });

  it("hits the triangle outline but not its middle", () => {
    const s = drawingShape(make("triangle", [1, 2, 3]), [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }], view);
    expect(s.fills).toHaveLength(1);
    expect(hitShape({ x: 25, y: 50 }, s)).toBe(true);
    expect(hitShape({ x: 50, y: 30 }, s)).toBe(false);
  });

  it("hits Fib circles on a ring and the Schiff pitchfork on its median", () => {
    const circles = drawingShape(make("fibcircle", [1, 2]), [{ x: 0, y: 0 }, { x: 100, y: 0 }], view);
    expect(hitShape({ x: 0, y: 50 }, circles)).toBe(true);
    expect(hitShape({ x: 0, y: 70 }, circles)).toBe(false);
    const fork = drawingShape(make("schiff", [1, 2, 3]), [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 200 }], view);
    expect(hitShape({ x: 50, y: 100 }, fork)).toBe(true);
  });

  it("shows the picked range while a bars pattern is being placed", () => {
    const s = drawingShape(make("barspattern", [1, 2]), [{ x: 0, y: 0 }, { x: 50, y: 20 }], view);
    expect(hitShape({ x: 25, y: 0 }, s)).toBe(true);
  });
});

describe("new tool wiring", () => {
  it("gives every new tool a name, a point count and a renderer", () => {
    const added = ["fibcircle", "fibarc", "fibchannel", "gannbox", "schiff", "modschiff", "trendangle", "infoline", "triangle", "arc", "curve", "abcd", "threedrives", "barspattern", "pricelabel"] as const;
    for (const kind of added) {
      expect(DRAWING_NAMES[kind]).toBeTruthy();
      expect(POINT_COUNT[kind]).toBeGreaterThan(0);
      expect(SHAPE_KINDS.has(kind) || !!SHAPE_LABELS[kind]).toBe(true);
      expect(MORE_TOOLS.some((m) => m.tool === kind)).toBe(true);
    }
    expect(SHAPE_LABELS.abcd).toHaveLength(POINT_COUNT.abcd!);
    expect(SHAPE_LABELS.threedrives).toHaveLength(POINT_COUNT.threedrives!);
  });

  it("measures the ABCD legs and summarises a bars pattern by bar count", () => {
    expect(patternRatios("abcd", [10, 20, 15, 25])).toEqual([
      { from: 0, to: 2, label: "BC/AB", ratio: 0.5 },
      { from: 1, to: 3, label: "CD/BC", ratio: 2 },
    ]);
    expect(patternRatios("threedrives", [1, 2, 3, 4, 5, 6])).toEqual([]);
    expect(patternRatios("xabcd", [1, 2, 1.5, 1.8, 1.2])).toHaveLength(4);
    expect(drawingSummary(make("barspattern", [1, 2, 0.5, 1.5, 1, 2, 0.5, 1.5]))).toBe("2 bars");
  });
});
