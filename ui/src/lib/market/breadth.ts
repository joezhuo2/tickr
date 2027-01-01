import type { ScreenRow } from "../types";

export interface Breadth {
  advancers: number;
  decliners: number;
  unchanged: number;
  above50: number;
  with50: number;
  above200: number;
  with200: number;
}

type BreadthRow = Pick<ScreenRow, "price" | "change_pct" | "sma50" | "sma200" | "error">;

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

export function breadth(rows: BreadthRow[]): Breadth {
  const b: Breadth = { advancers: 0, decliners: 0, unchanged: 0, above50: 0, with50: 0, above200: 0, with200: 0 };
  for (const r of rows) {
    if (r.error) continue;
    if (finite(r.change_pct)) {
      if (r.change_pct > 0) b.advancers++;
      else if (r.change_pct < 0) b.decliners++;
      else b.unchanged++;
    }
    if (!finite(r.price)) continue;
    if (finite(r.sma50)) {
      b.with50++;
      if (r.price > r.sma50) b.above50++;
    }
    if (finite(r.sma200)) {
      b.with200++;
      if (r.price > r.sma200) b.above200++;
    }
  }
  return b;
}

export function share(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}
