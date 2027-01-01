import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Trade } from "./chart/ticks";
import type { Quote } from "./types";

export type LiveKind = "chart" | "grid" | "list" | "tape";
export interface LiveView { chart: string; grid: string[]; list: string[]; tape: string[] }
export interface Want { kind: LiveKind; symbols: readonly string[]; onquotes?: (quotes: Quote[]) => void }

const SETTLE_MS = 50;
const wants = new Set<Want>();
let sent = "";
let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;

export function combineWants(all: Iterable<Want>): LiveView {
  const by = { chart: new Set<string>(), grid: new Set<string>(), list: new Set<string>(), tape: new Set<string>() };
  for (const w of all) for (const s of w.symbols) if (s) by[w.kind].add(s.toUpperCase());
  return { chart: [...by.chart][0] ?? "", grid: [...by.grid], list: [...by.list], tape: [...by.tape] };
}

function send() {
  const view = combineWants(document.hidden ? [] : wants);
  const text = JSON.stringify(view);
  if (text === sent) return;
  sent = text;
  invoke("live_watch", { view }).catch((e) => {
    sent = "";
    console.warn(e);
  });
}

function sync() {
  clearTimeout(timer);
  timer = setTimeout(send, SETTLE_MS);
}

function start() {
  if (started) return;
  started = true;
  document.addEventListener("visibilitychange", sync);
  void listen<Quote[]>("live-quotes", (e) => {
    if (document.hidden) return;
    for (const w of wants) {
      const hits = w.onquotes ? e.payload.filter((q) => w.symbols.includes(q.symbol)) : [];
      if (hits.length) w.onquotes!(hits);
    }
  }).catch(console.warn);
}

export function watchLive(kind: LiveKind, symbols: readonly string[], onquotes?: (quotes: Quote[]) => void): () => void {
  start();
  const want: Want = { kind, symbols, onquotes };
  wants.add(want);
  sync();
  return () => {
    wants.delete(want);
    sync();
  };
}

export function onLiveTrades(symbol: string, take: (trades: Trade[]) => void): () => void {
  const stop = listen<{ symbol: string; trades: Trade[] }>("live-trades", (e) => {
    if (!document.hidden && e.payload.symbol === symbol) take(e.payload.trades);
  });
  const unwatch = watchLive("tape", [symbol]);
  return () => {
    unwatch();
    void stop.then((f) => f()).catch(console.warn);
  };
}
