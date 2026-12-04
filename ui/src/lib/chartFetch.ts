import { invoke } from "@tauri-apps/api/core";
import { combineFormula, combineLegs, isCombo, markCombo, mayBeSymbol, parseFormula } from "./combo";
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

function legFetch<T>(leg: string, run: () => Promise<T>): Promise<T> {
  return run().catch((e) => {
    const msg = e instanceof Error ? e.message : String(e);
    throw msg.includes(leg) ? e : `${leg}: ${msg}`;
  });
}

export async function fetchChart(symbol: string, args: ChartArgs): Promise<Chart> {
  const formula = parseFormula(symbol);
  if (!formula) return invoke<Chart>("get_chart", { symbol, ...args });
  let whole: unknown = null;
  if (mayBeSymbol(symbol)) {
    try {
      const c = await invoke<Chart>("get_chart", { symbol, ...args });
      markCombo(symbol, false);
      return c;
    } catch (e) {
      whole = e;
    }
  }
  try {
    const charts = await Promise.all(formula.legs.map((leg) => legFetch(leg, () => invoke<Chart>("get_chart", { ...args, symbol: leg }))));
    markCombo(symbol, true);
    return combineFormula(symbol, formula, charts);
  } catch (e) {
    throw whole ?? e;
  }
}

export async function fetchOlder(symbol: string, args: { interval: string; start: number; end: number; extended: boolean }): Promise<Candle[]> {
  const formula = isCombo(symbol) ? parseFormula(symbol) : null;
  if (!formula) return invoke<Candle[]>("get_older", { symbol, ...args });
  const legs = await Promise.all(formula.legs.map((leg) => legFetch(leg, () => invoke<Candle[]>("get_older", { ...args, symbol: leg }))));
  return combineLegs(formula, legs);
}
