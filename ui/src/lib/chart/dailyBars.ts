import { fetchChart } from "./chartFetch";
import type { Chart } from "../types";

const TTL_MS = 3_600_000;
const MAX = 32;
const cache = new Map<string, { at: number; chart: Promise<Chart> }>();

export function cachedChart(symbol: string, range: string, interval: string, now = Date.now()): Promise<Chart> {
  const key = `${symbol.trim().toUpperCase()}|${range}|${interval}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.chart;
  const chart = fetchChart(symbol, { range, interval, extended: false, secondary: true });
  cache.delete(key);
  cache.set(key, { at: now, chart });
  chart.catch(() => {
    if (cache.get(key)?.chart === chart) cache.delete(key);
  });
  while (cache.size > MAX) cache.delete(cache.keys().next().value!);
  return chart;
}

export const dailyChart = (symbol: string) => cachedChart(symbol, "5y", "1d");
export const HOURLY = { range: "6mo", interval: "60m", secs: 3600, label: "60-minute bars, last 6 months" };
export const hourlyChart = (symbol: string) => cachedChart(symbol, HOURLY.range, HOURLY.interval);
