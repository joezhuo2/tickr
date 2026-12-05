import { PATTERN_KINDS, isPatternKind } from "./patternInfo";

export const MARKER_SHAPES = ["triangle", "arrow", "circle", "square", "diamond", "cross"] as const;
export type MarkerShape = (typeof MARKER_SHAPES)[number];
export const MARKER_SIZES = [0.5, 0.75, 1, 1.5, 2, 3] as const;
export type MarkerSize = (typeof MARKER_SIZES)[number];
export interface MarkerStyle { shape: MarkerShape; size: MarkerSize }
export type MarkerMap = Record<string, MarkerStyle>;

export const DEFAULT_MARKER: MarkerStyle = { shape: "triangle", size: 1 };
export const MARKER_GAP = 2;

const HALF = 4;
const HEIGHT = 6.4;

const isDefault = (s: MarkerStyle) => s.shape === DEFAULT_MARKER.shape && s.size === DEFAULT_MARKER.size;

function cleanStyle(raw: unknown): MarkerStyle | null {
  if (!raw || typeof raw !== "object") return null;
  const { shape, size } = raw as Record<string, unknown>;
  return (MARKER_SHAPES as readonly unknown[]).includes(shape) && (MARKER_SIZES as readonly unknown[]).includes(size) ? { shape: shape as MarkerShape, size: size as MarkerSize } : null;
}

export function cleanMarkers(raw: unknown): MarkerMap {
  const out: MarkerMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const s = cleanStyle(v);
    if (s && isPatternKind(k) && !isDefault(s)) out[k] = s;
  }
  return out;
}

export const markerStyle = (map: MarkerMap, kind: string): MarkerStyle => map[kind] ?? DEFAULT_MARKER;

export function withMarker(map: MarkerMap, kind: string, style: MarkerStyle): MarkerMap {
  const { [kind]: _, ...rest } = map;
  return isDefault(style) ? rest : { ...rest, [kind]: style };
}

export const allMarkers = (style: MarkerStyle): MarkerMap => (isDefault(style) ? {} : Object.fromEntries(PATTERN_KINDS.map((k) => [k, { ...style }])));

export const markerHeight = (size: number) => HEIGHT * size;

export interface MarkerGeometry { polys: [number, number][][]; stroke: boolean }

export function markerGeometry(shape: MarkerShape, size: number, up: boolean, x: number, y: number): MarkerGeometry {
  const w = HALF * size;
  const h = HEIGHT * size;
  const r = h / 2;
  const at = (k: number) => y + (up ? 1 : -1) * k * h;
  const cy = at(0.5);
  switch (shape) {
    case "arrow": {
      const s = w * 0.4;
      return { stroke: false, polys: [[[x, at(0)], [x + w, at(0.5)], [x + s, at(0.5)], [x + s, at(1)], [x - s, at(1)], [x - s, at(0.5)], [x - w, at(0.5)]]] };
    }
    case "circle":
      return { stroke: false, polys: [Array.from({ length: 16 }, (_, i): [number, number] => [x + r * Math.cos((i * Math.PI) / 8), cy + r * Math.sin((i * Math.PI) / 8)])] };
    case "square":
      return { stroke: false, polys: [[[x - r, at(0)], [x + r, at(0)], [x + r, at(1)], [x - r, at(1)]]] };
    case "diamond":
      return { stroke: false, polys: [[[x, at(0)], [x + r, cy], [x, at(1)], [x - r, cy]]] };
    case "cross":
      return { stroke: true, polys: [[[x - r, at(0)], [x + r, at(1)]], [[x + r, at(0)], [x - r, at(1)]]] };
    default:
      return { stroke: false, polys: [[[x, at(0)], [x - w, at(1)], [x + w, at(1)]]] };
  }
}
