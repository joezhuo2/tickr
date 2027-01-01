import { fxPairs, fxRate, majorUnit } from "../fx";

export type PairFetch = (pairs: string[]) => Promise<Record<string, number>>;

export interface RateCache {
  get(key: string): { rate: number; at: number } | undefined;
  set(key: string, v: { rate: number; at: number }): unknown;
}

export const FX_TTL_MS = 60_000;
const shared: RateCache = new Map();

export async function liveRate(from: string, to: string, fetchPairs: PairFetch, now = Date.now(), cache: RateCache = shared): Promise<number | null> {
  const unit = majorUnit(from);
  const target = majorUnit(to);
  if (!unit || !target) return null;
  if (unit.code === target.code) return 1 / unit.div;
  const key = `${unit.code}>${target.code}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < FX_TTL_MS) return hit.rate / unit.div;
  const rate = fxRate(unit.code, target.code, await fetchPairs(fxPairs(unit.code, target.code)).catch(() => ({})));
  if (rate == null) return null;
  cache.set(key, { rate, at: now });
  return rate / unit.div;
}
