import { invoke } from "@tauri-apps/api/core";
import { TERM_MAX } from "../OptionsAnalytics.svelte";
import { gex, type Gex } from "./gex";
import { loadChain } from "./optionsChains";
import type { Options } from "./types";

const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; p: Promise<Gex | null> }>();

async function fetchPositioning(symbol: string): Promise<Gex | null> {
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
  } catch {
    return null;
  }
}

export function loadPositioning(symbol: string): Promise<Gex | null> {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < TTL) return hit.p;
  const p = fetchPositioning(symbol);
  const entry = { at: Date.now(), p };
  cache.set(symbol, entry);
  void p.then((g) => { if (!g) entry.at = Date.now() - TTL + 60_000; });
  return p;
}
