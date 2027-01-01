import type { Analysis } from "../types";

export const MTF_FRAMES = [
  { label: "5m", range: "5d", interval: "5m", ttl: 300 },
  { label: "1h", range: "1mo", interval: "60m", ttl: 900 },
  { label: "1D", range: "1y", interval: "1d", ttl: 3600 },
  { label: "1W", range: "5y", interval: "1wk", ttl: 6 * 3600 },
] as const;

export type MtfFrame = (typeof MTF_FRAMES)[number];
export type MtfRating = Pick<Analysis, "score" | "bias" | "confidence_label">;
export interface MtfEntry { at: number; rating: MtfRating | null; error: string | null }

const RETRY_SECS = 60;
const MAX_ENTRIES = 64;

export const mtfKey = (symbol: string, interval: string) => `${symbol.trim().toUpperCase()}|${interval}`;

export function mtfDue(cache: ReadonlyMap<string, MtfEntry>, symbol: string, now: number): MtfFrame[] {
  return MTF_FRAMES.filter((f) => {
    const e = cache.get(mtfKey(symbol, f.interval));
    return !e || now - e.at >= (e.error ? RETRY_SECS : f.ttl);
  });
}

export function mtfPut(cache: Map<string, MtfEntry>, symbol: string, interval: string, entry: MtfEntry): Map<string, MtfEntry> {
  const next = new Map(cache);
  const key = mtfKey(symbol, interval);
  next.delete(key);
  next.set(key, entry);
  while (next.size > MAX_ENTRIES) next.delete(next.keys().next().value!);
  return next;
}
