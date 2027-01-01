import { invoke } from "@tauri-apps/api/core";
import { convertPrice, converts, fxPairs, majorUnit } from "./fx";
import { num } from "./format";
import { prefs } from "./ui/prefsStore.svelte";
import type { WatchQuote } from "./types";

const rates = $state<Record<string, number>>({});
const asked = new Map<string, number>();
const queued = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const symbols = [...queued];
  queued.clear();
  try {
    const got = await invoke<WatchQuote[]>("get_watch_quotes", { symbols });
    for (const w of got) {
      const p = w.quote?.price;
      if (typeof p === "number" && Number.isFinite(p) && p > 0) rates[w.symbol] = p;
    }
  } catch {
    /* offline: keep the last rates */
  }
}

function request(pairs: string[]) {
  const now = Date.now();
  const ttl = prefs.refresh_secs * 1000;
  for (const p of pairs) {
    if (now - (asked.get(p) ?? -Infinity) < ttl) continue;
    asked.set(p, now);
    queued.add(p);
  }
  if (queued.size && !timer) timer = setTimeout(flush, 0);
}

export function homePrice(value: number | null | undefined, currency: string, symbol?: string | null): string | null {
  const home = prefs.home_currency;
  if (value == null || !converts(currency, home, symbol)) return null;
  request(fxPairs(majorUnit(currency)!.code, home));
  const v = convertPrice(value, currency, home, rates);
  return v == null ? null : `≈ ${num(v, home === "JPY" || home === "KRW" ? 0 : undefined)} ${home}`;
}
