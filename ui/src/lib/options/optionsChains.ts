import { invoke } from "@tauri-apps/api/core";
import type { Options } from "../types";

const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; o: Options }>();

export function cachedChain(symbol: string, expiry: number): Options | undefined {
  const hit = cache.get(`${symbol}:${expiry}`);
  return hit && Date.now() - hit.at < TTL ? hit.o : undefined;
}

export async function loadChain(symbol: string, expiry: number): Promise<Options> {
  const hit = cachedChain(symbol, expiry);
  if (hit) return hit;
  const o = await invoke<Options>("get_options", { symbol, date: expiry });
  cache.set(`${symbol}:${expiry}`, { at: Date.now(), o });
  return o;
}
