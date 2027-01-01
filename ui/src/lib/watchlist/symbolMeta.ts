import { invoke } from "@tauri-apps/api/core";
import type { Rules } from "../backtest/backtest";
import { clockFor, DERIVED, type SessionClock } from "../options/strategy";
import type { Chart, Meta } from "../types";

const metas = new Map<string, Promise<Meta>>();

export function symbolMeta(symbol: string): Promise<Meta> {
  let meta = metas.get(symbol);
  if (!meta) {
    meta = invoke<Chart>("get_chart", { symbol, range: "1d", interval: "5m", extended: false, secondary: true }).then((c) => c.meta);
    metas.set(symbol, meta);
    meta.catch(() => metas.delete(symbol));
  }
  return meta;
}

const SESSION = new RegExp(`\\b(or_high|or_low|${DERIVED.join("|")})\\b`);

export async function symbolClock(symbol: string, rules: Rules | string, fallback: SessionClock): Promise<SessionClock> {
  try {
    return clockFor(await symbolMeta(symbol));
  } catch {
    if (typeof rules !== "string" && ![rules.entry, rules.entry_stop, rules.exit, rules.short_entry, rules.short_exit].some((e) => e && SESSION.test(e))) return fallback;
    throw new Error(`Could not load the trading hours of ${symbol}. Run it again.`);
  }
}
