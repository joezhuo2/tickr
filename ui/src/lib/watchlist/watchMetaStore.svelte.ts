import { invoke } from "@tauri-apps/api/core";
import { cachedChart } from "../chart/dailyBars";
import { emptyMeta, type WatchMeta } from "./watchMeta";

export const watchMeta = $state<{ value: WatchMeta }>({ value: emptyMeta() });

let started = false;
let seq = 0;

export function loadWatchMeta() {
  if (started) return;
  started = true;
  readWatchMeta();
  addEventListener("focus", readWatchMeta);
}

function readWatchMeta() {
  const at = seq;
  invoke<WatchMeta>("get_watch_meta").then((m) => {
    if (at === seq && m) watchMeta.value = m;
  }, console.warn);
}

export function saveWatchMeta(next: WatchMeta) {
  watchMeta.value = next;
  const at = ++seq;
  invoke<WatchMeta>("set_watch_meta", { meta: next }).then((m) => {
    if (at === seq && m) watchMeta.value = m;
  }, console.warn);
}

const SPARK_TTL_MS = 3_600_000;
const SPARK_RETRY_MS = 300_000;
const SPARK_WORKERS = 3;

export const sparks = $state<Record<string, number[]>>({});
const sparkAt = new Map<string, number>();

export async function wantSparks(symbols: readonly string[]) {
  const now = Date.now();
  const todo = symbols.filter((s) => now - (sparkAt.get(s) ?? -Infinity) >= SPARK_TTL_MS);
  for (const s of todo) sparkAt.set(s, now);
  const next = async () => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      try {
        const chart = await cachedChart(s, "1mo", "1d");
        sparks[s] = chart.candles.map((c) => c.c).filter(Number.isFinite);
      } catch {
        sparks[s] ??= [];
        sparkAt.set(s, Date.now() - SPARK_TTL_MS + SPARK_RETRY_MS);
      }
    }
  };
  await Promise.all(Array.from({ length: SPARK_WORKERS }, next));
}
