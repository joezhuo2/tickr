import type { ScreenRow } from "../types";

export const sp500Bars = $state<{ rows: ScreenRow[]; total: number; at: number }>({ rows: [], total: 0, at: 0 });

export function publishSp500(rows: ScreenRow[], total: number) {
  sp500Bars.rows = rows;
  sp500Bars.total = total;
  sp500Bars.at = Date.now();
}
