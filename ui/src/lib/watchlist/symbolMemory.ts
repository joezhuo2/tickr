import { CHART_MODES } from "../chart/charttypes";
import { intervalSpec, type ChartMode } from "../types";

export interface SymbolView {
  interval: string;
  mode: ChartMode;
}

export type SymbolMemory = [string, SymbolView][];

export const MAX_REMEMBERED = 200;
const KEY = "tickr.symbolMemory";

type Store = Pick<Storage, "getItem" | "setItem">;

function validView(v: unknown): v is SymbolView {
  const o = v as SymbolView | null;
  return !!o && typeof o.interval === "string" && (o.interval === "auto" || !!intervalSpec(o.interval)) && CHART_MODES.some((m) => m.id === o.mode);
}

export function cleanMemory(v: unknown): SymbolMemory {
  if (!Array.isArray(v)) return [];
  const ok = v.filter((e): e is [string, SymbolView] => Array.isArray(e) && typeof e[0] === "string" && validView(e[1]));
  return ok.map(([s, view]): [string, SymbolView] => [s, { interval: view.interval, mode: view.mode }]).slice(-MAX_REMEMBERED);
}

export function remember(memory: SymbolMemory, symbol: string, view: SymbolView, max = MAX_REMEMBERED): SymbolMemory {
  return [...memory.filter(([s]) => s !== symbol), [symbol, view] as [string, SymbolView]].slice(-max);
}

export function recall(memory: SymbolMemory, symbol: string): SymbolView | null {
  return memory.find(([s]) => s === symbol)?.[1] ?? null;
}

function load(store: Store): SymbolMemory {
  try { return cleanMemory(JSON.parse(store.getItem(KEY) ?? "null")); } catch { return []; }
}

export function storedView(store: Store, symbol: string): SymbolView | null {
  return recall(load(store), symbol.toUpperCase());
}

export function storeView(store: Store, symbol: string, view: SymbolView) {
  const memory = load(store);
  const key = symbol.toUpperCase();
  const last = memory.at(-1);
  if (last?.[0] === key && last[1].interval === view.interval && last[1].mode === view.mode) return;
  try { store.setItem(KEY, JSON.stringify(remember(memory, key, view))); } catch { /* storage unavailable */ }
}
