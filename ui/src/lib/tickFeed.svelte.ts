import { invoke } from "@tauri-apps/api/core";
import { fetchJson } from "./webFetch";
import { MAX_TRADES, barSize, barsFromTrades, coinbasePages, mergeTrades, tradeVenue, type Trade } from "./ticks";
import { intervalLabel, type Chart, type Meta } from "./types";

const ALPACA_BACK_SECS = 4 * 86_400;
const META_SECS = 600;
const KEEP = 4;

export const tickLoad = $state({ symbol: "", trades: 0, busy: false });

interface Feed {
  trades: Trade[];
  meta: Meta | null;
  metaAt: number;
}

const feeds = new Map<string, Feed>();
const running = new Map<string, Promise<Feed>>();

function maxId(trades: readonly Trade[]): number {
  return trades.reduce((m, x) => Math.max(m, x.i), 0);
}

async function newTrades(symbol: string, feed: Feed, first: boolean): Promise<{ trades: Trade[]; joined: boolean }> {
  if (tradeVenue(symbol) === "coinbase") {
    return coinbasePages(symbol, first ? null : maxId(feed.trades), fetchJson, first ? (n) => (tickLoad.trades = n) : undefined);
  }
  const end = Math.ceil(Date.now() / 1000);
  const last = feed.trades[feed.trades.length - 1];
  const start = last ? Math.floor(last.t / 1000) : end - ALPACA_BACK_SECS;
  const trades = await invoke<Trade[]>("get_trades", { symbol, start, end: Math.max(end, start + 1) });
  return { trades, joined: first || trades.length < MAX_TRADES };
}

async function refresh(symbol: string, extended: boolean): Promise<Feed> {
  const feed = feeds.get(symbol) ?? { trades: [], meta: null, metaAt: 0 };
  const first = !feed.trades.length;
  if (first) Object.assign(tickLoad, { symbol, trades: 0, busy: true });
  try {
    const now = Date.now() / 1000;
    const [got, meta] = await Promise.all([
      newTrades(symbol, feed, first),
      feed.meta && now - feed.metaAt < META_SECS ? feed.meta : invoke<Chart>("get_chart", { symbol, range: "1d", interval: "5m", extended, secondary: true }).then((c) => c.meta),
    ]);
    if (meta !== feed.meta) Object.assign(feed, { meta, metaAt: now });
    feed.trades = mergeTrades(got.joined ? feed.trades : [], got.trades);
    feeds.delete(symbol);
    feeds.set(symbol, feed);
    if (feeds.size > KEEP) feeds.delete(feeds.keys().next().value!);
    return feed;
  } finally {
    if (first && tickLoad.symbol === symbol) tickLoad.busy = false;
  }
}

export async function tradeChart(symbol: string, interval: string, extended: boolean): Promise<Chart> {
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
  const last = feed.trades[feed.trades.length - 1];
  const candles = barsFromTrades(feed.trades, size);
  if (!last || !feed.meta) throw `No recent trades for ${symbol}`;
  return {
    source: venue,
    meta: { ...feed.meta, price: last.p, market_time: Math.floor(last.t / 1000) },
    range: "1d",
    interval,
    extended,
    candles,
    dividends: [],
    splits: [],
    last_bar_time: candles[candles.length - 1].t,
    delay_secs: 0,
  };
}
