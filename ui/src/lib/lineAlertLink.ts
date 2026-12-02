import { num } from "./format";
import type { ChartAlert, LineSpec } from "./chartAlerts";
import type { Drawing } from "./types";

type Line = Pick<LineSpec, "a" | "b">;

export const ORPHANED = " (drawing deleted)";

export function lineOf(d: Pick<Drawing, "kind" | "points">): Line | null {
  if (d.kind === "trend" || d.kind === "ray") return d.points.length >= 2 ? { a: d.points[0], b: d.points[1] } : null;
  if (d.kind === "hline" || d.kind === "hray") return d.points.length >= 1 ? { a: d.points[0], b: d.points[0] } : null;
  return null;
}

export function lineName(line: Line): string {
  return line.a.price === line.b.price ? `level ${num(line.a.price)}` : `line ${num(line.a.price)} → ${num(line.b.price)}`;
}

export function lineLabel(direction: LineSpec["direction"], line: Line): string {
  return `Close crosses ${direction} ${lineName(line)}`;
}

function same(x: Line, y: Line): boolean {
  return x.a.t === y.a.t && x.a.price === y.a.price && x.b.t === y.b.t && x.b.price === y.b.price;
}

export function syncLinked(alerts: readonly ChartAlert[], drawings: Readonly<Record<string, readonly Drawing[]>>): ChartAlert[] | null {
  let changed = false;
  const next = alerts.map((a) => {
    if (a.drawing == null || !a.line) return a;
    const d = drawings[a.symbol]?.find((x) => x.id === a.drawing);
    const line = d ? lineOf(d) : null;
    if (!line) {
      changed = true;
      return { ...a, drawing: null, enabled: false, label: a.label + ORPHANED };
    }
    if (same(line, a.line)) return a;
    changed = true;
    return { ...a, line: { a: line.a, b: line.b, direction: a.line.direction }, label: lineLabel(a.line.direction, line) };
  });
  return changed ? next : null;
}
