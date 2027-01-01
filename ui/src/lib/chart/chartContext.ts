import { invoke } from "@tauri-apps/api/core";
import { anchoredVwap } from "../drawing/drawing";
import { candleAt } from "../format";
import { atmIv, straddle } from "../options/optionsStats";
import type { Candle, Insider, Ownership, Options } from "../types";

const DAY = 86400;
const YEAR = 365 * DAY;

export const AUTO_NOTES: Record<string, string> = {
  auto_sr: "Horizontal levels where swing highs and lows cluster, labeled with how many swings touched them. Max levels keeps the top levels by Sort by (0 draws them all), Min retests hides levels touched fewer than that many times, and Max age hides levels not touched in that many days. Levels within the merge distance become one band showing its price range. Intraday charts also use the last month of hourly bars.",
  liquidity: "Prior week, prior day and premarket highs and lows, equal highs and lows, and the nearest swing highs and lows. Untouched means price has not traded past it, swept means it traded past and closed back, broken means a candle closed past it. The current candle counts, so a mark can change until it closes. Intraday charts only.",
  liq_draw: "Shows which side price is more likely to reach for next, from four facts: 1h and daily structure, the last sweep today, distance to untouched levels, and open 1h and daily gaps. In a backtest it did not reliably beat picking the nearest level; the call is yours. Never changes the Technicals score. Intraday charts only.",
  htf_fvg: "The nearest open fair value gaps from closed 1h and daily candles, up to two above and two below price for each. A gap goes away once price fills it. Intraday charts only; 1h gaps need candles shorter than 1h.",
  auto_trend: "The most recent rising line through swing lows and falling line through swing highs that later bars have respected.",
  divergence: "Regular RSI and MACD divergences between the last swing highs or lows, using the RSI and MACD settings.",
  em_cone: "Options implied move to the next two expirations: one and two standard deviations from at-the-money IV, or the straddle price when IV is missing. Only for symbols with options; hidden in replay.",
  gex_levels: "Gamma flip, call wall and put wall from options gamma exposure over the nearest eight expirations, drawn as horizontal lines. Only for symbols with options; hidden in replay.",
  insiders: "Insider buys (green) and sells (red) from Ownership, sized by value. Hidden in replay.",
  auto_avwap: "VWAP anchored at the last earnings report and at the 52-week high, when the loaded bars reach that far.",
};

export interface ConeStep { t: number; one: number; two: number | null }

export function expectedMove(chains: readonly Options[], from: number, price: number): ConeStep[] {
  if (!(price > 0)) return [];
  return chains
    .flatMap((o): ConeStep[] => {
      if (o.expiry == null || o.expiry <= from) return [];
      const iv = atmIv(o);
      if (iv != null) {
        const one = price * iv * Math.sqrt(Math.max(o.expiry - from, DAY) / YEAR);
        return [{ t: o.expiry, one, two: one * 2 }];
      }
      const s = straddle(o);
      return s ? [{ t: o.expiry, one: s.cost, two: null }] : [];
    })
    .sort((a, b) => a.t - b.t)
    .slice(0, 2);
}

export async function loadChains(symbol: string): Promise<Options[]> {
  const first = await invoke<Options>("get_options", { symbol, date: null });
  const next = [...first.expirations].sort((a, b) => a - b).find((e) => first.expiry != null && e > first.expiry);
  const second = next == null ? null : await invoke<Options>("get_options", { symbol, date: next }).catch(() => null);
  return second ? [first, second] : [first];
}

export async function loadInsiders(symbol: string): Promise<Insider[]> {
  return (await invoke<Ownership | null>("get_ownership", { symbol }))?.insiders ?? [];
}

export interface InsiderMark { i: number; buy: boolean; r: number; name: string; shares: number | null; value: number | null }

export function insiderSide(text: string): "buy" | "sell" | null {
  return /^(purchase|buy)/i.test(text.trim()) ? "buy" : /^sale/i.test(text.trim()) ? "sell" : null;
}

export function insiderRadius(value: number | null): number {
  return value == null || value < 1e5 ? 3 : value < 1e6 ? 4.5 : value < 1e7 ? 6 : 8;
}

export function insiderMarks(insiders: readonly Insider[], times: number[]): InsiderMark[] {
  return insiders.flatMap((x): InsiderMark[] => {
    const side = insiderSide(x.text);
    if (!side || x.date == null) return [];
    const i = candleAt(times, x.date + DAY - 1);
    return i < 0 ? [] : [{ i, buy: side === "buy", r: insiderRadius(x.value), name: x.name, shares: x.shares, value: x.value }];
  });
}

export interface AutoVwap { label: string; i: number; values: (number | null)[] }

export function autoVwaps(candles: readonly Candle[], reported: readonly number[]): AutoVwap[] {
  const n = candles.length;
  if (!n) return [];
  const times = candles.map((c) => c.t);
  const out: { label: string; i: number }[] = [];
  const last = Math.max(-1, ...reported.map((t) => candleAt(times, t)));
  if (last >= 0) out.push({ label: "Earnings", i: last });
  const end = times[n - 1];
  if (end - times[0] >= YEAR - 2 * DAY) {
    let hi = -1;
    for (let i = 0; i < n; i++) if (times[i] >= end - YEAR && (hi < 0 || candles[i].h > candles[hi].h)) hi = i;
    out.push({ label: "52W high", i: hi });
  }
  return out.map((a) => ({ ...a, values: anchoredVwap(candles, times[a.i]) }));
}
