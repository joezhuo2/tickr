import { direction, price, signed } from "./format";
import type { TickerRow } from "./types";

export function tickerCell(row: TickerRow, percent: boolean): { price: string; change: string; tone: "up" | "down" | "flat" } {
  const move = percent ? row.change_pct : row.change;
  return {
    price: price(row.price, row.currency, row.symbol),
    change: move == null ? "—" : percent ? `${signed(move)}%` : signed(move),
    tone: direction(row.change),
  };
}

export const LIVE_STALE_MS = 60_000;
export const LIVE_REFRESH_MS = 300_000;

/** Chart windows poll only while the stream is not feeding them, plus a slow refresh for day stats. */
export function shouldPoll(streamLive: boolean, lastLiveAt: number, lastPollAt: number, now: number): boolean {
  return !streamLive || now - lastLiveAt > LIVE_STALE_MS || now - lastPollAt > LIVE_REFRESH_MS;
}
