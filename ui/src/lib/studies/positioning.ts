import { invoke } from "@tauri-apps/api/core";
import { TERM_MAX } from "../../options/OptionsAnalytics.svelte";
import { gex, type Gex } from "../options/gex";
import { loadChain } from "../options/optionsChains";
import type { Options } from "../types";

const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; p: Promise<Gex | null>; error?: string }>();

async function fetchPositioning(symbol: string, onerror: (e: string) => void): Promise<Gex | null> {
  try {
    const first = await invoke<Options>("get_options", { symbol, date: null });
    const chains: Options[] = [];
    for (const e of [...first.expirations].sort((a, b) => a - b).slice(0, TERM_MAX)) {
      if (e === first.expiry) chains.push(first);
      else {
        try { chains.push(await loadChain(symbol, e)); }
        catch { break; }
      }
    }
    return gex(chains.length ? chains : [first]);
  } catch (e) {
    if (String(e) !== "no options") onerror(String(e));
    return null;
  }
}

export const positioningError = (symbol: string) => cache.get(symbol)?.error ?? null;

export function loadPositioning(symbol: string, fresh = false): Promise<Gex | null> {
  const hit = cache.get(symbol);
  if (hit && !fresh && Date.now() - hit.at < TTL) return hit.p;
  const p = fetchPositioning(symbol, (e) => (entry.error = e));
  const entry: { at: number; p: Promise<Gex | null>; error?: string } = { at: Date.now(), p };
  cache.set(symbol, entry);
  void p.then((g) => { if (!g) entry.at = Date.now() - TTL + 60_000; });
  return p;
}
