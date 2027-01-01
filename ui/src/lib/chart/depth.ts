export type Level = [price: number, size: number];

export interface LiveBook {
  state: "live";
  bid: number | null;
  ask: number | null;
  bids: Level[];
  asks: Level[];
}

export type DepthFrame = LiveBook | { state: "retrying" } | { state: "failed"; message: string };

export interface Row {
  price: number;
  size: number;
  total: number;
}

export const DEFAULT_STEP = 1;

export function stepScale(price: number | null | undefined): number | null {
  return price && price > 0 && Number.isFinite(price) ? 10 ** (Math.floor(Math.log10(price) + 1e-9) - 4) : null;
}

export function bookSteps(scale: number): number[] {
  return [1, 5, 10, 50, 100].map((k) => Number((k * scale).toPrecision(1)));
}

export function decimals(v: number): number {
  const [digits, exp = "0"] = String(v).split("e");
  return Math.min(12, Math.max(0, (digits.split(".")[1]?.length ?? 0) - Number(exp)));
}

export function bookDigits(book: LiveBook, step: number): number {
  return step > 0 ? decimals(step) : Math.max(...[...book.bids, ...book.asks].map((l) => decimals(l[0])), 0);
}

export function bookRows(levels: readonly Level[], count: number): Row[] {
  let total = 0;
  return levels.slice(0, count).map(([price, size]) => ({ price, size, total: (total += size) }));
}

export function spreadOf(book: LiveBook): { value: number; pct: number } | null {
  const { bid, ask } = book;
  if (bid == null || ask == null || ask < bid) return null;
  return { value: ask - bid, pct: ((ask - bid) / ((ask + bid) / 2)) * 100 };
}

export function failText(symbol: string, message: string): string {
  return /not a valid product|no Coinbase order book/.test(message) ? `Coinbase does not trade ${symbol}` : `Could not load the order book: ${message}`;
}
