import { num } from "../format";
import type { ChartAlert, LineSpec, ZoneSpec } from "./chartAlerts";
import type { Drawing } from "../types";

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

type Zone = Pick<ZoneSpec, "kind" | "points">;

export function zoneOf(d: Pick<Drawing, "kind" | "points">): Zone | null {
  if (d.kind === "rect") return d.points.length >= 2 ? { kind: "box", points: d.points.slice(0, 2) } : null;
  if (d.kind === "channel") return d.points.length >= 3 ? { kind: "channel", points: d.points.slice(0, 3) } : null;
  return null;
}

export function zoneName(zone: Zone): string {
  if (zone.kind === "channel") return "channel";
  const [a, b] = zone.points;
  return `box ${num(Math.min(a.price, b.price))} – ${num(Math.max(a.price, b.price))}`;
}

export function zoneLabel(on: ZoneSpec["on"], zone: Zone): string {
  return `Close ${on === "enter" ? "enters" : "exits"} ${zoneName(zone)}`;
}

function samePoints(x: Zone, y: Zone): boolean {
  return x.points.length === y.points.length && x.points.every((p, i) => p.t === y.points[i].t && p.price === y.points[i].price);
}

function same(x: Line, y: Line): boolean {
  return x.a.t === y.a.t && x.a.price === y.a.price && x.b.t === y.b.t && x.b.price === y.b.price;
}

export function syncLinked(alerts: readonly ChartAlert[], drawings: Readonly<Record<string, readonly Drawing[]>>): ChartAlert[] | null {
  let changed = false;
  const next = alerts.map((a) => {
    if (a.drawing == null || (!a.line && !a.zone)) return a;
    const d = drawings[a.symbol]?.find((x) => x.id === a.drawing);
    if (a.zone) {
      const zone = d ? zoneOf(d) : null;
      if (!zone || zone.kind !== a.zone.kind) {
        changed = true;
        return { ...a, drawing: null, enabled: false, label: a.label + ORPHANED };
      }
      if (samePoints(zone, a.zone)) return a;
      changed = true;
      return { ...a, zone: { ...zone, on: a.zone.on }, label: zoneLabel(a.zone.on, zone) };
    }
    if (!a.line) return a;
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
