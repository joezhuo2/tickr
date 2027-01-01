import { invoke } from "@tauri-apps/api/core";
import { fetchJson } from "../webFetch";
import { onLiveTrades } from "../live";
import { MAX_TRADES, barSize, barsFromTrades, coinbasePages, mergeTrades, tradeVenue, type Trade } from "./ticks";
import { intervalLabel, type Candle, type Chart, type Meta } from "../types";

const ALPACA_BACK_SECS = 4 * 86_400;
const META_SECS = 600;
const KEEP = 4;
const MAX_LOADED = 200_000;
const OLDER_PAGES = 10;
const REBUILD_MS = 250;

export const tickLoad = $state({ symbol: "", trades: 0, busy: false });

interface Feed {
  trades: Trade[];
  meta: Meta | null;
  metaAt: number;
  solid: Trade | null;
  cap: number;
}

const feeds = new Map<string, Feed>();
const running = new Map<string, Promise<Feed>>();

async function newTrades(symbol: string, feed: Feed, first: boolean): Promise<{ trades: Trade[]; joined: boolean }> {
  if (tradeVenue(symbol) === "coinbase") {
    return coinbasePages(symbol, feed.solid?.i ?? null, fetchJson, first ? (n) => (tickLoad.trades = n) : undefined);
  }
  const end = Math.ceil(Date.now() / 1000);
  const start = feed.solid ? Math.floor(feed.solid.t / 1000) : end - ALPACA_BACK_SECS;
  const trades = await invoke<Trade[]>("get_trades", { symbol, start, end: Math.max(end, start + 1) });
  return { trades, joined: first || trades.length < MAX_TRADES };
}

async function refresh(symbol: string, extended: boolean): Promise<Feed> {
  const feed = feeds.get(symbol) ?? { trades: [], meta: null, metaAt: 0, solid: null, cap: MAX_TRADES };
  const first = !feed.solid;
  if (first) Object.assign(tickLoad, { symbol, trades: 0, busy: true });
  try {
    const now = Date.now() / 1000;
    const [got, meta] = await Promise.all([
      newTrades(symbol, feed, first),
      feed.meta && now - feed.metaAt < META_SECS ? feed.meta : invoke<Chart>("get_chart", { symbol, range: "1d", interval: "5m", extended, secondary: true }).then((c) => c.meta),
    ]);
    if (meta !== feed.meta) Object.assign(feed, { meta, metaAt: now });
    const newest = got.trades.reduce<Trade | null>((m, x) => (!m || x.t > m.t || (x.t === m.t && x.i > m.i) ? x : m), null);
    const from = got.trades.reduce((m, x) => Math.min(m, x.t), Infinity);
    feed.trades = mergeTrades(got.joined ? feed.trades : feed.trades.filter((x) => x.t >= from), got.trades, feed.cap);
    feed.solid = newest ?? feed.solid;
    feeds.delete(symbol);
    feeds.set(symbol, feed);
    if (feeds.size > KEEP) feeds.delete(feeds.keys().next().value!);
    return feed;
  } finally {
    if (first && tickLoad.symbol === symbol) tickLoad.busy = false;
  }
}

export async function tradeChart(symbol: string, interval: string, extended: boolean, range = "1d"): Promise<Chart> {
  const size = barSize(interval);
  const venue = tradeVenue(symbol);
  if (!size || !venue) throw `${intervalLabel(interval)} candles need real trades, and there is no trade source for ${symbol}`;
  let job = running.get(symbol);
  if (!job) {
    job = refresh(symbol, extended).finally(() => running.delete(symbol));
    running.set(symbol, job);
  }
  const feed = await job.catch((e) => {
    throw `${venue === "coinbase" ? "Coinbase" : "Alpaca"} trades: ${e instanceof Error ? e.message : String(e)}`;
  });
  const chart = chartOf(symbol, interval, extended, range);
  if (!chart || !feed.trades.length) throw `No recent trades for ${symbol}`;
  return chart;
}

function chartOf(symbol: string, interval: string, extended: boolean, range: string): Chart | null {
  const size = barSize(interval);
  const feed = feeds.get(symbol);
  const last = feed?.trades[feed.trades.length - 1];
  if (!size || !feed?.meta || !last) return null;
  const candles = barsFromTrades(feed.trades, size);
  return {
    source: tradeVenue(symbol)!,
    meta: { ...feed.meta, price: last.p, market_time: Math.floor(last.t / 1000) },
    range,
    interval,
    extended,
    candles,
    dividends: [],
    splits: [],
    last_bar_time: candles[candles.length - 1].t,
    delay_secs: 0,
  };
}

export function followTrades(symbol: string, interval: string, range: string, extended: () => boolean, show: (chart: Chart) => void): () => void {
  let waiting: Trade[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rebuild = () => {
    timer = undefined;
    const feed = feeds.get(symbol);
    if (!feed?.solid) return;
    feed.trades = mergeTrades(feed.trades, waiting, feed.cap);
    waiting = [];
    const chart = chartOf(symbol, interval, extended(), range);
    if (chart) show(chart);
  };
  const stop = onLiveTrades(symbol, (trades) => {
    waiting = waiting.concat(trades).slice(-MAX_TRADES);
    timer ??= setTimeout(rebuild, REBUILD_MS);
  });
  return () => {
    clearTimeout(timer);
    stop();
  };
}

export async function olderTradeBars(symbol: string, interval: string, before: number): Promise<Candle[]> {
  const size = barSize(interval);
  const feed = feeds.get(symbol);
  const first = feed?.trades[0];
  if (!size || !("seconds" in size) || !feed || !first || feed.trades.length >= MAX_LOADED) return [];
  const end = Math.ceil(first.t / 1000);
  const got = tradeVenue(symbol) === "coinbase"
    ? (await coinbasePages(symbol, null, fetchJson, undefined, OLDER_PAGES, first.i)).trades
    : await invoke<Trade[]>("get_trades", { symbol, start: end - ALPACA_BACK_SECS, end });
  const older = got.filter((x) => x.t < first.t || (x.t === first.t && x.i < first.i));
  if (!older.length) return [];
  feed.cap = Math.min(MAX_LOADED, Math.max(feed.cap, feed.trades.length + older.length));
  feed.trades = mergeTrades(older, feed.trades, feed.cap);
  return barsFromTrades(feed.trades, size).filter((b) => b.t < before);
}
