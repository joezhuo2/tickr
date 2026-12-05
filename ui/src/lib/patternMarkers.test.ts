import { describe, expect, it } from "vitest";
import { PATTERN_KINDS } from "./patternInfo";
import { DEFAULT_MARKER, MARKER_SHAPES, allMarkers, cleanMarkers, markerGeometry, markerHeight, markerStyle, withMarker } from "./patternMarkers";

describe("cleanMarkers", () => {
  it("keeps valid non-default entries and drops the rest", () => {
    expect(cleanMarkers({
      hammer: { shape: "circle", size: 2 },
      doji: { shape: "triangle", size: 1 },
      nope: { shape: "circle", size: 2 },
      bullish_engulfing: { shape: "star", size: 1 },
      bearish_engulfing: { shape: "square", size: 4 },
      head_and_shoulders: { shape: "square", size: 2 },
    })).toEqual({ hammer: { shape: "circle", size: 2 } });
    expect(cleanMarkers(null)).toEqual({});
    expect(cleanMarkers([1])).toEqual({});
  });
});

describe("withMarker and allMarkers", () => {
  it("stores only non-default styles", () => {
    const m = withMarker({}, "hammer", { shape: "diamond", size: 1.5 });
    expect(markerStyle(m, "hammer")).toEqual({ shape: "diamond", size: 1.5 });
    expect(markerStyle(m, "doji")).toEqual(DEFAULT_MARKER);
    expect(withMarker(m, "hammer", DEFAULT_MARKER)).toEqual({});
    expect(allMarkers(DEFAULT_MARKER)).toEqual({});
    expect(Object.keys(allMarkers({ shape: "cross", size: 3 }))).toHaveLength(PATTERN_KINDS.length);
  });
});

describe("markerGeometry", () => {
  it("draws today's triangle by default, pointing at the candle", () => {
    expect(markerGeometry("triangle", 1, true, 10, 20).polys[0]).toEqual([[10, 20], [6, 26.4], [14, 26.4]]);
    expect(markerGeometry("triangle", 1, false, 10, 20).polys[0]).toEqual([[10, 20], [6, 13.6], [14, 13.6]]);
  });

  it("keeps every shape inside its scaled height on the right side of the anchor", () => {
    for (const shape of MARKER_SHAPES) {
      for (const up of [true, false]) {
        const ys = markerGeometry(shape, 2, up, 0, 100).polys.flat().map((p) => p[1]);
        const h = markerHeight(2);
        expect(Math.min(...ys)).toBeCloseTo(up ? 100 : 100 - h);
        expect(Math.max(...ys)).toBeCloseTo(up ? 100 + h : 100);
      }
    }
    expect(markerGeometry("cross", 1, true, 0, 0).stroke).toBe(true);
  });
});
