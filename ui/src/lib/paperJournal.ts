import type { Account, Direction } from "./paper";

export interface JournalSnapshot {
  file: string;
  at: number;
  label: "entry" | "manual";
}

export interface JournalEntry {
  key: string;
  note: string;
  tags: string[];
  snapshots: JournalSnapshot[];
}

export interface Journal {
  entries: JournalEntry[];
}

export interface JournalRow {
  id: string;
  key: string;
  symbol: string;
  open: boolean;
  direction: Direction;
  qty: number;
  entry: number;
  exit: number | null;
  pnl: number | null;
  opened: number;
  closed: number | null;
  note: string;
  tags: string[];
  snapshots: JournalSnapshot[];
}

export interface TagStat {
  tag: string;
  trades: number;
  winRate: number;
  pnl: number;
}

export const journalKey = (symbol: string, opened: number) => `${symbol}:${opened}`;

export function journalRows(account: Account, journal: Journal): JournalRow[] {
  const byKey = new Map(journal.entries.map((e) => [e.key, e]));
  const extra = (key: string) => {
    const e = byKey.get(key);
    return { key, note: e?.note ?? "", tags: e?.tags ?? [], snapshots: e?.snapshots ?? [] };
  };
  const open = account.positions.map((p): JournalRow => ({
    id: `open:${p.symbol}`,
    ...extra(journalKey(p.symbol, p.opened)),
    symbol: p.symbol,
    open: true,
    direction: p.qty > 0 ? "long" : "short",
    qty: Math.abs(p.qty),
    entry: p.avg_price,
    exit: null,
    pnl: null,
    opened: p.opened,
    closed: null,
  }));
  const closed = account.trades.map((t): JournalRow => ({
    id: `trade:${t.id}`,
    ...extra(journalKey(t.symbol, t.opened)),
    symbol: t.symbol,
    open: false,
    direction: t.direction,
    qty: t.qty,
    entry: t.entry_price,
    exit: t.exit_price,
    pnl: t.pnl,
    opened: t.opened,
    closed: t.closed,
  }));
  return [...open, ...closed.reverse()];
}

export function filterByTag(rows: readonly JournalRow[], tag: string): JournalRow[] {
  return tag ? rows.filter((r) => r.tags.includes(tag)) : [...rows];
}

export function tagStats(rows: readonly JournalRow[]): TagStat[] {
  const buckets = new Map<string, number[]>();
  for (const r of rows) if (r.pnl != null) for (const t of r.tags) buckets.set(t, [...(buckets.get(t) ?? []), r.pnl]);
  return [...buckets]
    .map(([tag, pnls]) => ({ tag, trades: pnls.length, winRate: pnls.filter((p) => p > 0).length / pnls.length, pnl: pnls.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.trades - a.trades || a.tag.localeCompare(b.tag));
}

export function allTags(rows: readonly JournalRow[]): string[] {
  return [...new Set(rows.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b));
}

export function newPositionKeys(before: readonly string[] | null, account: Account): string[] {
  if (!before) return [];
  const seen = new Set(before);
  return account.positions.map((p) => journalKey(p.symbol, p.opened)).filter((k) => !seen.has(k));
}
