import { addDays } from "./calendar";

export type GridDay = { iso: string; day: number; inMonth: boolean; disabled: boolean };

const isoDay = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

export function addMonths(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return isoDay(y, m - 1 + n, Math.min(d, new Date(Date.UTC(y, m + n, 0)).getUTCDate()));
}

export const clampDay = (day: string, min?: string, max?: string) => (min && day < min ? min : max && day > max ? max : day);

export function monthGrid(month: string, min?: string, max?: string): GridDay[] {
  const first = `${month}-01`;
  const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  return Array.from({ length: 42 }, (_, i) => {
    const iso = addDays(start, i);
    return { iso, day: Number(iso.slice(8)), inMonth: iso.startsWith(month), disabled: clampDay(iso, min, max) !== iso };
  });
}
