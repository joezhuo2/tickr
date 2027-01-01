import type { Pixel } from "./drawing";
import type { Bounds } from "./drawShapes";
import type { Drawing, DrawingPoint } from "../types";

export function toggleId(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

export function removeIds(list: readonly Drawing[], ids: readonly number[], locked = (d: Drawing) => !!d.locked): Drawing[] {
  const drop = new Set(ids);
  return list.filter((d) => locked(d) || !drop.has(d.id));
}

export function moveGroup(list: readonly Drawing[], ids: readonly number[], move: (p: DrawingPoint) => DrawingPoint, locked = (d: Drawing) => !!d.locked, valid: (price: number) => boolean = Number.isFinite): Drawing[] | null {
  const moved: Drawing[] = [];
  for (const d of list) {
    if (locked(d) || !ids.includes(d.id)) continue;
    const points = d.points.map(move);
    if ([...d.points, ...points].some((p) => !valid(p.price))) return null;
    moved.push({ ...d, points });
  }
  return moved;
}

export function replaceDrawings(list: readonly Drawing[], moved: readonly Drawing[]): Drawing[] {
  const by = new Map(moved.map((d) => [d.id, d]));
  return list.map((d) => by.get(d.id) ?? d);
}

export function rectBetween(a: Pixel, b: Pixel): Bounds {
  return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
}

export function marqueeIds(items: readonly { id: number; box: Bounds }[], rect: Bounds): number[] {
  return items.filter(({ box }) => box.maxX >= rect.minX && box.minX <= rect.maxX && box.maxY >= rect.minY && box.minY <= rect.maxY).map((i) => i.id);
}
