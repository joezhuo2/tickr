import { invoke } from "@tauri-apps/api/core";
import { combineCandles, combineChart, isCombo, markCombo, parseCombo } from "./combo";
import type { Candle, Chart } from "./types";

export interface ChartArgs {
  range: string;
  interval: string;
  extended: boolean;
  overnight?: boolean;
  secondary?: boolean;
}

export function chartCacheKey(symbol: string, range: string, interval: string, extended: boolean, overnight: boolean): string {
  const prepost = extended && range === "1d";
  return `${symbol}|${range}|${interval}|${prepost}|${prepost && overnight}`;
}

export async function fetchChart(symbol: string, args: ChartArgs): Promise<Chart> {
  const combo = parseCombo(symbol);
  if (!combo) return invoke<Chart>("get_chart", { symbol, ...args });
  let whole: unknown = null;
  if (combo.op === "-") {
    try {
      const c = await invoke<Chart>("get_chart", { symbol, ...args });
      markCombo(symbol, false);
      return c;
    } catch (e) {
      whole = e;
    }
  }
  try {
    const [a, b] = await Promise.all([invoke<Chart>("get_chart", { ...args, symbol: combo.a }), invoke<Chart>("get_chart", { ...args, symbol: combo.b })]);
    markCombo(symbol, true);
    return combineChart(symbol, combo, a, b);
  } catch (e) {
    throw whole ?? e;
  }
}

export async function fetchOlder(symbol: string, args: { interval: string; start: number; end: number; extended: boolean }): Promise<Candle[]> {
  const combo = isCombo(symbol) ? parseCombo(symbol) : null;
  if (!combo) return invoke<Candle[]>("get_older", { symbol, ...args });
  const [a, b] = await Promise.all([invoke<Candle[]>("get_older", { ...args, symbol: combo.a }), invoke<Candle[]>("get_older", { ...args, symbol: combo.b })]);
  return combineCandles(a, b, combo.op);
}
