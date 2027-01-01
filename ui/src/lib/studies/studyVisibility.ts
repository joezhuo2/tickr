import { INTERVAL_CLASSES, visibleOn } from "../drawing/drawing";
import type { IntervalClass } from "../types";

const KEY = /^([a-z_]+|pine:\d+)$/;

export function cleanVisible(v: unknown, extras: ReadonlySet<string>): Record<string, IntervalClass[]> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(o).flatMap(([key, list]) => {
    const on = INTERVAL_CLASSES.map((c) => c.cls).filter((c) => Array.isArray(list) && list.includes(c));
    const valid = KEY.test(key) || extras.has(key);
    return valid && on.length && on.length < INTERVAL_CLASSES.length ? [[key, on]] : [];
  }));
}

export const studyShown = (key: string, s: { visible: Record<string, IntervalClass[]> }, cls: IntervalClass | null) => visibleOn({ visible: s.visible[key] }, cls);

export function activeStudies<T extends Record<string, boolean>>(on: T, s: { visible: Record<string, IntervalClass[]> }, cls: IntervalClass | null): T {
  return Object.fromEntries(Object.entries(on).map(([k, x]) => [k, x && studyShown(k, s, cls)])) as T;
}
