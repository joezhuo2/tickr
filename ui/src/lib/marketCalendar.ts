import { addDays, dayMs } from "./calendar";

export interface MarketDate {
  symbol: string;
  name: string;
  date: string;
  time: "pre" | "after" | null;
  eps_estimate: number | null;
  market_cap: number | null;
  amount: number | null;
  pay_date: string | null;
}

export interface Ipo {
  symbol: string;
  name: string;
  exchange: string | null;
  price: string | null;
  shares: number | null;
  value: number | null;
  date: string | null;
  status: "priced" | "upcoming" | "filed";
}

export type MarketKind = "earnings" | "dividends";

export const ROW_LIMIT = 150;
export const IPO_STATUSES: { id: Ipo["status"]; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "priced", label: "Priced" },
  { id: "filed", label: "Filed" },
];

export function weekdays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => {
    const day = new Date(dayMs(d)!).getUTCDay();
    return day !== 0 && day !== 6;
  });
}

export function mergeDays(dates: string[], done: PromiseSettledResult<MarketDate[]>[], old: MarketDate[] | undefined) {
  const failed = dates.filter((_, i) => done[i].status === "rejected");
  const reason = done.find((d) => d.status === "rejected")?.reason;
  return {
    rows: failed.length === dates.length && !old ? undefined : dates.flatMap((date, i) => {
      const d = done[i];
      return d.status === "fulfilled" ? d.value : (old ?? []).filter((r) => r.date === date);
    }),
    failed,
    error: failed.length ? String(reason) : null,
  };
}

export function matches(row: { symbol: string; name: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || row.symbol.toLowerCase().includes(q) || row.name.toLowerCase().includes(q);
}

export function byDay(rows: MarketDate[]): { key: string; items: MarketDate[] }[] {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || (b.market_cap ?? -1) - (a.market_cap ?? -1) || a.symbol.localeCompare(b.symbol));
  const out: { key: string; items: MarketDate[] }[] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last?.key === r.date) last.items.push(r);
    else out.push({ key: r.date, items: [r] });
  }
  return out;
}

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function monthLabel(month: string, locale?: string): string {
  const ms = dayMs(`${month}-01`);
  return ms === null ? month : new Date(ms).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
}
