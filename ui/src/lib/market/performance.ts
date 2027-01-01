import { exchangeOffset, type Clock } from "../session";
import type { Candle } from "../types";

export type PerfPeriod = "1W" | "1M" | "YTD" | "1Y";
export const PERF_PERIODS: PerfPeriod[] = ["1W", "1M", "YTD", "1Y"];

const DAY_MS = 86_400_000;

function back(day: number, months: number): number {
  const d = new Date(day * DAY_MS);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() - months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), last)) / DAY_MS;
}

export function trailingReturns(daily: readonly Candle[], clock: Clock, last?: number | null): Record<PerfPeriod, number | null> {
  const days = daily.map((c) => Math.floor((c.t + exchangeOffset(c.t, clock)) / 86_400));
  const now = days.at(-1);
  const price = last ?? daily.at(-1)?.c;
  const out: Record<PerfPeriod, number | null> = { "1W": null, "1M": null, YTD: null, "1Y": null };
  if (now == null || !(price! > 0)) return out;
  const yearStart = Date.UTC(new Date(now * DAY_MS).getUTCFullYear(), 0, 1) / DAY_MS;
  const targets: Record<PerfPeriod, number> = { "1W": now - 7, "1M": back(now, 1), YTD: yearStart - 1, "1Y": back(now, 12) };
  for (const p of PERF_PERIODS) {
    let i = -1;
    for (let k = 0; k < days.length && days[k] <= targets[p]; k++) i = k;
    const base = i >= 0 ? daily[i].c : 0;
    if (base > 0) out[p] = (price! / base - 1) * 100;
  }
  return out;
}

export function rangeChange(range: string, candles: readonly Candle[], price: number | null | undefined): { change: number; change_pct: number } | null {
  const base = candles[0]?.o;
  if (range === "1d" || base == null || !(base > 0) || price == null || !Number.isFinite(price)) return null;
  const change = price - base;
  return { change, change_pct: (change / base) * 100 };
}
