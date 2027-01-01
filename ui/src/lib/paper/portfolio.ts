import type { Dividend } from "../chart/adjust";
import type { Quote } from "../types";

export interface Lot {
  id: number;
  symbol: string;
  shares: number;
  cost: number;
  date: string;
}

export interface Holding {
  symbol: string;
  currency: string;
  lots: Lot[];
  shares: number;
  avgCost: number;
  basis: number;
  price: number | null;
  value: number | null;
  dayPnl: number | null;
  dayPct: number | null;
  pnl: number | null;
  pnlPct: number | null;
  weight: number | null;
  received: number;
  ttm: number;
  yoc: number | null;
}

export interface Totals {
  currency: string;
  value: number;
  basis: number;
  dayPnl: number;
  dayPct: number | null;
  pnl: number;
  pnlPct: number | null;
  received: number;
  ttm: number;
  yoc: number | null;
  missing: number;
}

const YEAR = 365 * 86_400;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function validDay(s: string): boolean {
  const m = DAY_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === s;
}

const utcDay = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

export function lotError(l: Pick<Lot, "symbol" | "shares" | "cost" | "date">, today: string): string | null {
  if (!/^[A-Z0-9.^=\-]{1,32}$/.test(l.symbol)) return "Enter a ticker symbol";
  if (!(Number.isFinite(l.shares) && l.shares > 0)) return "Shares must be more than 0";
  if (!(Number.isFinite(l.cost) && l.cost >= 0)) return "Cost per share must be 0 or more";
  if (!validDay(l.date)) return "Enter a purchase date";
  if (l.date > today) return "The purchase date can't be in the future";
  return null;
}

export function upsertLot(lots: readonly Lot[], lot: Omit<Lot, "id"> & { id?: number }): Lot[] {
  if (lot.id != null && lots.some((l) => l.id === lot.id)) return lots.map((l) => (l.id === lot.id ? { ...lot, id: l.id } : l));
  const id = lots.reduce((m, l) => Math.max(m, l.id), 0) + 1;
  return [...lots, { ...lot, id }];
}

export function removeLot(lots: readonly Lot[], id: number): Lot[] {
  return lots.filter((l) => l.id !== id);
}

export function dividendsSince(divs: readonly Dividend[], date: string): number {
  return divs.reduce((s, d) => (d.amount > 0 && utcDay(d.t) > date ? s + d.amount : s), 0);
}

export function trailingDividends(divs: readonly Dividend[], now: number): number {
  return divs.reduce((s, d) => (d.amount > 0 && d.t > now - YEAR && d.t <= now ? s + d.amount : s), 0);
}

export function holdings(lots: readonly Lot[], quotes: Record<string, Quote | null | undefined>, dividends: Record<string, readonly Dividend[] | undefined>, now: number): Holding[] {
  const bySymbol = new Map<string, Lot[]>();
  for (const l of lots) bySymbol.set(l.symbol, [...(bySymbol.get(l.symbol) ?? []), l]);
  const rows: Holding[] = [...bySymbol].map(([symbol, group]) => {
    const q = quotes[symbol] ?? null;
    const divs = dividends[symbol] ?? [];
    const shares = group.reduce((s, l) => s + l.shares, 0);
    const basis = group.reduce((s, l) => s + l.shares * l.cost, 0);
    const price = q && Number.isFinite(q.price) && q.price > 0 ? q.price : null;
    const value = price == null ? null : price * shares;
    const dayPnl = price == null || q?.change == null ? null : q.change * shares;
    const ttm = trailingDividends(divs, now) * shares;
    return {
      symbol,
      currency: q?.currency || "USD",
      lots: [...group].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id),
      shares,
      avgCost: basis / shares,
      basis,
      price,
      value,
      dayPnl,
      dayPct: dayPnl == null ? null : (q?.change_pct ?? null),
      pnl: value == null ? null : value - basis,
      pnlPct: value == null || basis <= 0 ? null : ((value - basis) / basis) * 100,
      weight: null,
      received: group.reduce((s, l) => s + l.shares * dividendsSince(divs, l.date), 0),
      ttm,
      yoc: basis > 0 ? (ttm / basis) * 100 : null,
    };
  });
  const totalValue = new Map<string, number>();
  for (const r of rows) if (r.value != null) totalValue.set(r.currency, (totalValue.get(r.currency) ?? 0) + r.value);
  for (const r of rows) {
    const total = totalValue.get(r.currency) ?? 0;
    r.weight = r.value != null && total > 0 ? (r.value / total) * 100 : null;
  }
  return rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.symbol.localeCompare(b.symbol));
}

export function totals(rows: readonly Holding[]): Totals[] {
  const out = new Map<string, Totals & { pricedBasis: number }>();
  for (const r of rows) {
    const t = out.get(r.currency) ?? { currency: r.currency, value: 0, basis: 0, dayPnl: 0, dayPct: null, pnl: 0, pnlPct: null, received: 0, ttm: 0, yoc: null, missing: 0, pricedBasis: 0 };
    t.basis += r.basis;
    t.received += r.received;
    t.ttm += r.ttm;
    if (r.value == null) t.missing++;
    else {
      t.value += r.value;
      t.pnl += r.value - r.basis;
      t.pricedBasis += r.basis;
      t.dayPnl += r.dayPnl ?? 0;
    }
    out.set(r.currency, t);
  }
  return [...out.values()].map(({ pricedBasis, ...t }) => ({
    ...t,
    dayPct: t.value - t.dayPnl > 0 ? (t.dayPnl / (t.value - t.dayPnl)) * 100 : null,
    pnlPct: pricedBasis > 0 ? (t.pnl / pricedBasis) * 100 : null,
    yoc: t.basis > 0 ? (t.ttm / t.basis) * 100 : null,
  }));
}
