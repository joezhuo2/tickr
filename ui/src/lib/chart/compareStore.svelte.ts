import { invoke } from "@tauri-apps/api/core";
import { aggregateChart } from "./aggregate";
import { cleanCompare } from "./compare";
import { prefs } from "../ui/prefsStore.svelte";
import { baseFor, type Candle, type Chart } from "../types";
import { perWindow } from "./windowStore";

const KEY = "tickr.compare";

export const compare = $state({ symbols: cleanCompare(perWindow.load(KEY)) });

function save(next: string[]) {
  compare.symbols = cleanCompare(next);
  perWindow.save(KEY, compare.symbols);
}

export function addCompare(symbol: string) {
  const sym = cleanCompare([symbol])[0];
  if (sym && compare.symbols.length < prefs.compare_max) save([...compare.symbols, sym]);
}

export function removeCompare(symbol: string) {
  save(compare.symbols.filter((s) => s !== symbol));
}

export async function fetchCandles(symbol: string, range: string, interval: string, extended: boolean): Promise<Candle[]> {
  const c = await invoke<Chart>("get_chart", { symbol, range, interval: baseFor(interval, range) ?? interval, extended });
  return aggregateChart(c, interval).candles;
}
