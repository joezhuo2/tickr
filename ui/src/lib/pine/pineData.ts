import { invoke } from "@tauri-apps/api/core";
import { setPineContext } from "../alerts/chartAlerts";
import { pineLibraryName, pineSecurityRequests, type PineContext, type PineInputs, type PineSecurityRequest } from "./pine";
import type { PineScript } from "./pineScripts";
import { pineScripts } from "./pineStore.svelte";
import type { Candle } from "../types";

type Entry = { start: number; end: number; bars: readonly Candle[]; pending: Promise<void> | null };

const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
const UNIT: Record<string, number> = { m: 60, h: 3_600, d: 86_400, wk: 604_800, mo: 2_678_400 };

export function pineLibraries(list: readonly PineScript[] = pineScripts.list): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of list) {
    const name = pineLibraryName(s.source);
    if (name && !(name in out)) out[name] = s.source;
  }
  return out;
}

export function intervalOf(timeframe: string): string | null {
  const m = /^(\d+)([DWM]?)$/.exec(timeframe);
  if (!m) return null;
  const n = +m[1];
  return m[2] === "D" ? `${n}d` : m[2] === "W" ? `${n}wk` : m[2] === "M" ? `${n}mo` : n % 60 === 0 ? `${n / 60}h` : `${n}m`;
}

export function onPineData(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

function ensure(r: PineSecurityRequest, candles: readonly Candle[], extended: boolean): Entry | null {
  const iv = intervalOf(r.timeframe);
  if (!iv || !candles.length) return null;
  const m = /^(\d+)(\D+)$/.exec(iv)!;
  const pad = +m[1] * UNIT[m[2]] * 2;
  const start = candles[0].t - pad;
  const end = Math.min(candles[candles.length - 1].t + pad, Math.floor(Date.now() / 1000) + 86_400);
  const key = `${r.symbol}|${iv}|${extended}`;
  const e = cache.get(key) ?? { start: Infinity, end: -Infinity, bars: [], pending: null };
  cache.set(key, e);
  if ((e.start <= start && e.end >= end) || e.pending) return e;
  const want = { start: Math.min(start, e.start), end: Math.max(end, e.end) };
  e.pending = invoke<Candle[]>("get_bars", { symbol: r.symbol, interval: iv, start: want.start, end: want.end, extended })
    .then((bars) => {
      if (bars.length) e.bars = bars;
    })
    .catch(() => {})
    .finally(() => {
      Object.assign(e, want, { pending: null });
      for (const f of listeners) f();
    });
  return e;
}

function requests(src: string, inputs: PineInputs, ctx: PineContext): PineSecurityRequest[] {
  try {
    return pineSecurityRequests(src, inputs, ctx);
  } catch {
    return [];
  }
}

export function pineContextNow(src: string, inputs: PineInputs, base: PineContext, candles: readonly Candle[], extended = false): PineContext {
  const ctx: PineContext = { ...base, libraries: pineLibraries() };
  const reqs = requests(src, inputs, ctx);
  if (!reqs.length) return ctx;
  const security: Record<string, readonly Candle[]> = { ...base.security };
  for (const r of reqs) {
    const e = ensure(r, candles, extended);
    if (e?.bars.length) security[`${r.symbol}|${r.timeframe}`] = e.bars;
  }
  return { ...ctx, security };
}

export async function pineContextFor(src: string, inputs: PineInputs, base: PineContext, candles: readonly Candle[], extended = false): Promise<PineContext> {
  const ctx: PineContext = { ...base, libraries: pineLibraries() };
  await Promise.all(requests(src, inputs, ctx).map((r) => ensure(r, candles, extended)?.pending));
  return pineContextNow(src, inputs, base, candles, extended);
}

setPineContext(pineContextNow);
