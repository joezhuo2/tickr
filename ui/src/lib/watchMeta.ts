export const FLAGS = [
  { id: "red", label: "Red", color: "#e5484d" },
  { id: "orange", label: "Orange", color: "#f76b15" },
  { id: "yellow", label: "Yellow", color: "#e2b200" },
  { id: "green", label: "Green", color: "#30a46c" },
  { id: "blue", label: "Blue", color: "#0090ff" },
  { id: "purple", label: "Purple", color: "#8e4ec6" },
] as const;

export type WatchFlag = (typeof FLAGS)[number]["id"];

export const NOTE_MAX = 280;
export const DIVIDER_NAME_MAX = 40;

export interface WatchDivider {
  id: number;
  name: string;
  before: string;
}

export interface WatchMeta {
  flags: Record<string, WatchFlag>;
  notes: Record<string, string>;
  dividers: Record<string, WatchDivider[]>;
}

export type WatchRow = { kind: "symbol"; symbol: string } | { kind: "divider"; divider: WatchDivider };

export const emptyMeta = (): WatchMeta => ({ flags: {}, notes: {}, dividers: {} });

export const isFlag = (v: unknown): v is WatchFlag => FLAGS.some((f) => f.id === v);
export const flagColor = (flag: string | undefined) => FLAGS.find((f) => f.id === flag)?.color;
export const flagLabel = (flag: string | undefined) => FLAGS.find((f) => f.id === flag)?.label;

export function flagRank(flag: string | undefined): number | undefined {
  const i = FLAGS.findIndex((f) => f.id === flag);
  return i < 0 ? undefined : FLAGS.length - i;
}

export const rowKey = (r: WatchRow) => (r.kind === "symbol" ? r.symbol : `\u0000divider-${r.divider.id}`);

export function composeRows(symbols: readonly string[], dividers: readonly WatchDivider[] = []): WatchRow[] {
  const ids = new Set<number>();
  const list = dividers.filter((d) => !ids.has(d.id) && !!ids.add(d.id));
  const rows: WatchRow[] = [];
  for (const symbol of symbols) {
    for (const d of list) if (d.before === symbol) rows.push({ kind: "divider", divider: d });
    rows.push({ kind: "symbol", symbol });
  }
  for (const d of list) if (!symbols.includes(d.before)) rows.push({ kind: "divider", divider: d });
  return rows;
}

export function decomposeRows(rows: readonly WatchRow[]): { symbols: string[]; dividers: WatchDivider[] } {
  const symbols: string[] = [];
  const dividers: WatchDivider[] = [];
  let pending: WatchDivider[] = [];
  for (const r of rows) {
    if (r.kind === "divider") {
      pending.push(r.divider);
      continue;
    }
    symbols.push(r.symbol);
    dividers.push(...pending.map((d) => ({ ...d, before: r.symbol })));
    pending = [];
  }
  dividers.push(...pending.map((d) => ({ ...d, before: "" })));
  return { symbols, dividers };
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length || from === to) return out;
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}

export function nextDividerId(meta: WatchMeta): number {
  const ids = Object.values(meta.dividers).flatMap((l) => l.map((d) => d.id));
  return Math.max(0, ...ids) + 1;
}

export function withFlag(meta: WatchMeta, symbol: string, flag: WatchFlag | null): WatchMeta {
  const flags = { ...meta.flags };
  if (flag) flags[symbol] = flag;
  else delete flags[symbol];
  return { ...meta, flags };
}

export function withNote(meta: WatchMeta, symbol: string, note: string): WatchMeta {
  const notes = { ...meta.notes };
  const text = note.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
  if (text) notes[symbol] = text;
  else delete notes[symbol];
  return { ...meta, notes };
}

export function withDividers(meta: WatchMeta, list: string, dividers: WatchDivider[]): WatchMeta {
  const all = { ...meta.dividers };
  if (dividers.length) all[list] = dividers;
  else delete all[list];
  return { ...meta, dividers: all };
}

export function renameList(meta: WatchMeta, from: string, to: string | null): WatchMeta {
  if (!(from in meta.dividers)) return meta;
  const all = { ...meta.dividers };
  if (to != null) all[to] = all[from];
  delete all[from];
  return { ...meta, dividers: all };
}

const SYMBOL_RE = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;

export const validSymbol = (s: string) => SYMBOL_RE.test(s) && /[A-Z0-9]/.test(s);

export function splitCsvLine(line: string, sep = ","): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.push(cell);
      cell = "";
    } else cell += c;
  }
  out.push(cell);
  return out;
}

export interface ImportRow {
  symbol: string;
  flag?: WatchFlag;
  note?: string;
}

const clean = (s: string) => s.trim().replace(/^\$/, "").toUpperCase();

export function parseSymbolList(text: string): { rows: ImportRow[]; invalid: number } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const named = (c: string) => c === "symbol" || c === "ticker";
  const headOf = (sep: string) => splitCsvLine(lines[0] ?? "", sep).map((c) => c.trim().toLowerCase());
  const sep = [",", ";", "\t"].find((s) => headOf(s).some(named)) ?? ",";
  const head = headOf(sep);
  const col = head.findIndex(named);
  const rows: ImportRow[] = [];
  let invalid = 0;
  const take = (raw: string, extra: Omit<ImportRow, "symbol"> = {}) => {
    const symbol = clean(raw);
    if (!symbol) return;
    if (validSymbol(symbol)) rows.push({ symbol, ...extra });
    else invalid++;
  };
  if (col >= 0) {
    const flagCol = head.indexOf("flag");
    const noteCol = head.indexOf("note");
    for (const line of lines.slice(1)) {
      const cells = splitCsvLine(line, sep);
      const flag = cells[flagCol]?.trim().toLowerCase();
      const note = cells[noteCol]?.trim();
      take(cells[col] ?? "", { ...(isFlag(flag) ? { flag } : {}), ...(note ? { note } : {}) });
    }
  } else {
    for (const line of lines) for (const token of line.split(/[\s,;]+/)) take(token);
  }
  return { rows, invalid };
}

export function planImport(existing: readonly string[], text: string): { add: ImportRow[]; duplicates: number; invalid: number } {
  const { rows, invalid } = parseSymbolList(text);
  const seen = new Set(existing);
  const add: ImportRow[] = [];
  for (const r of rows) {
    if (seen.has(r.symbol)) continue;
    seen.add(r.symbol);
    add.push(r);
  }
  return { add, duplicates: rows.length - add.length, invalid };
}

export function importMessage(added: number, duplicates: number, invalid: number): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const skipped = [duplicates ? plural(duplicates, "duplicate") : "", invalid ? `${invalid} invalid` : ""].filter(Boolean);
  return `Added ${plural(added, "symbol")}${skipped.length ? `, skipped ${skipped.join(" and ")}` : ""}.`;
}

export function mergeImported(meta: WatchMeta, rows: readonly ImportRow[]): WatchMeta {
  let next = meta;
  for (const r of rows) {
    if (r.flag && !next.flags[r.symbol]) next = withFlag(next, r.symbol, r.flag);
    if (r.note && !next.notes[r.symbol]) next = withNote(next, r.symbol, r.note);
  }
  return next;
}

export const exportText = (symbols: readonly string[]) => symbols.map((s) => `${s}\n`).join("");

const csvCell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function exportCsv(symbols: readonly string[], meta: WatchMeta): string {
  const lines = symbols.map((s) => [s, meta.flags[s] ?? "", meta.notes[s] ?? ""].map(csvCell).join(","));
  return ["symbol,flag,note", ...lines].map((l) => `${l}\n`).join("");
}
