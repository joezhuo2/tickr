import type { Chart } from "../types";

export interface DaySummary {
  symbol: string;
  name: string;
  currency: string;
  price: number;
  change: number | null;
  pct: number | null;
  closes: number[];
}

export function daySummary(chart: Chart): DaySummary {
  const closes = chart.candles.map((c) => c.c).filter(Number.isFinite);
  const price = Number.isFinite(chart.meta.price) && chart.meta.price > 0 ? chart.meta.price : (closes.at(-1) ?? NaN);
  if (!Number.isFinite(price)) throw new Error(`No prices for ${chart.meta.symbol}`);
  const prev = closes.length >= 2 ? closes[closes.length - 2] : null;
  const change = prev != null ? price - prev : null;
  return {
    symbol: chart.meta.symbol,
    name: chart.meta.name,
    currency: chart.meta.currency,
    price,
    change,
    pct: change != null && prev ? (change / prev) * 100 : null,
    closes,
  };
}

export function sparkPoints(values: readonly number[], w: number, h: number, pad = 2): string {
  if (values.length < 2) return "";
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const dy = hi - lo || 1;
  const dx = (w - pad * 2) / (values.length - 1);
  return values.map((v, i) => `${(pad + i * dx).toFixed(1)},${(h - pad - ((v - lo) / dy) * (h - pad * 2)).toFixed(1)}`).join(" ");
}
