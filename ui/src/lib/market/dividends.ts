import type { Candle } from "../types";

const YEAR = 365 * 86_400;

export interface DividendBar { t: number; amount: number; yield: number | null }

export function dividendHistory(dividends: readonly { t: number; amount: number }[], daily: readonly Candle[]): DividendBar[] {
  const paid = dividends.filter((d) => Number.isFinite(d.t) && d.amount > 0).sort((a, b) => a.t - b.t);
  return paid.map((d) => {
    const trailing = paid.filter((x) => x.t > d.t - YEAR && x.t <= d.t).reduce((s, x) => s + x.amount, 0);
    let lo = 0;
    let hi = daily.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (daily[mid].t <= d.t) lo = mid + 1;
      else hi = mid;
    }
    const close = lo ? daily[lo - 1].c : 0;
    return { t: d.t, amount: d.amount, yield: close > 0 && daily[0].t <= d.t - YEAR ? (trailing / close) * 100 : null };
  });
}
