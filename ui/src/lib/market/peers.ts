import type { Candle } from "../types";

export const SECTOR_ETF: Record<string, string> = {
  "Information Technology": "XLK",
  Financials: "XLF",
  "Health Care": "XLV",
  Energy: "XLE",
  "Consumer Discretionary": "XLY",
  "Consumer Staples": "XLP",
  Industrials: "XLI",
  Materials: "XLB",
  Utilities: "XLU",
  "Real Estate": "XLRE",
  "Communication Services": "XLC",
};

export const RS_PERIODS = [
  { label: "1M", days: 30 },
  { label: "3M", days: 91 },
  { label: "6M", days: 182 },
  { label: "1Y", days: 365 },
] as const;

const DAY = 86400;
const SLACK = 4 * DAY;

export function periodReturn(candles: Candle[], days: number): number | null {
  const last = candles.at(-1);
  if (!last || !(last.c > 0)) return null;
  const target = last.t - days * DAY;
  let base: Candle | undefined;
  for (let i = candles.length - 1; i >= 0; i--) {
    if (candles[i].t <= target) {
      base = candles[i];
      break;
    }
  }
  if (!base && candles[0].t - target <= SLACK) base = candles[0];
  return base && base.c > 0 ? (last.c / base.c - 1) * 100 : null;
}

export function dayChange(candles: Candle[]): number | null {
  const [prev, last] = candles.slice(-2);
  return candles.length >= 2 && prev.c > 0 ? (last.c / prev.c - 1) * 100 : null;
}

export interface Strength {
  label: string;
  symbol: number | null;
  etf: number | null;
  relative: number | null;
}

export function relativeStrength(symbol: Candle[], etf: Candle[]): Strength[] {
  return RS_PERIODS.map(({ label, days }) => {
    const a = periodReturn(symbol, days);
    const b = periodReturn(etf, days);
    return { label, symbol: a, etf: b, relative: a != null && b != null ? ((1 + a / 100) / (1 + b / 100) - 1) * 100 : null };
  });
}
