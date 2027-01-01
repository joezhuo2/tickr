import { addDays, dayMs } from "../market/calendar";

export type GridDay = { iso: string; day: number; inMonth: boolean; disabled: boolean };

const isoDay = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

export function addMonths(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return isoDay(y, m - 1 + n, Math.min(d, new Date(Date.UTC(y, m + n, 0)).getUTCDate()));
}

const fit = (v: string, b: string) => (b.length >= v.length ? b.slice(0, v.length) : b + v.slice(b.length));

export const clampDay = (day: string, min?: string, max?: string) =>
  min && day.slice(0, min.length) < min.slice(0, day.length) ? fit(day, min) : max && day.slice(0, max.length) > max.slice(0, day.length) ? fit(day, max) : day;

export function parseDateText(s: string, withTime: boolean): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(s.trim());
  if (!m || dayMs(m[1]) === null || (m[2] && !withTime)) return null;
  if (!withTime) return m[1];
  if (!m[2]) return withDay("", m[1]);
  return Number(m[2]) < 24 && Number(m[3]) < 60 ? `${m[1]}T${m[2]}:${m[3]}` : null;
}

export const withDay = (value: string, day: string) => `${day}T${/T\d{2}:\d{2}/.test(value) ? value.slice(11, 16) : "09:30"}`;

export function monthGrid(month: string, min?: string, max?: string): GridDay[] {
  const first = `${month}-01`;
  const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  return Array.from({ length: 42 }, (_, i) => {
    const iso = addDays(start, i);
    return { iso, day: Number(iso.slice(8)), inMonth: iso.startsWith(month), disabled: clampDay(iso, min, max) !== iso };
  });
}
