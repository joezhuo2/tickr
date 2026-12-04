export interface Version { id: number; t: number; source: string; label: string }
export type DiffLine = { k: " " | "+" | "-"; text: string };
export type History = Record<string, Version[]>;
type Store = Pick<Storage, "getItem" | "setItem">;

export const HISTORY_KEY = "tickr.pineHistory";
export const MAX_VERSIONS = 50;
const MAX_SOURCE = 100_000;
const MAX_CELLS = 4_000_000;

export function snapshot(list: readonly Version[], source: string, now: number, label = ""): Version[] {
  if (list[0]?.source === source) return [...list];
  const id = list.reduce((m, v) => Math.max(m, v.id), 0) + 1;
  return [{ id, t: now, source, label }, ...list].slice(0, MAX_VERSIONS);
}

export const setLabel = (list: readonly Version[], id: number, label: string): Version[] => list.map((v) => (v.id === id ? { ...v, label: label.trim().slice(0, 60) } : v));

export const removeVersion = (list: readonly Version[], id: number): Version[] => list.filter((v) => v.id !== id);

export const lineCount = (source: string): number => (source === "" ? 0 : source.split("\n").length);

export function diffLines(from: string, to: string): DiffLine[] {
  const a = from === "" ? [] : from.split("\n");
  const b = to === "" ? [] : to.split("\n");
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  const head = a.slice(0, s).map((text): DiffLine => ({ k: " ", text }));
  const tail = a.slice(ea).map((text): DiffLine => ({ k: " ", text }));
  const x = a.slice(s, ea);
  const y = b.slice(s, eb);
  const mid: DiffLine[] = [];
  if (x.length * y.length > MAX_CELLS) {
    for (const text of x) mid.push({ k: "-", text });
    for (const text of y) mid.push({ k: "+", text });
    return [...head, ...mid, ...tail];
  }
  const w = y.length + 1;
  const t = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  }
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      mid.push({ k: " ", text: x[i] });
      i++;
      j++;
    } else if (i < x.length && (j >= y.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) mid.push({ k: "-", text: x[i++] });
    else mid.push({ k: "+", text: y[j++] });
  }
  return [...head, ...mid, ...tail];
}

export function relTime(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} d ago` : new Date(t).toLocaleDateString();
}

function cleanVersions(v: unknown): Version[] {
  if (!Array.isArray(v)) return [];
  const out: Version[] = [];
  const seen = new Set<number>();
  for (const raw of v) {
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    if (typeof o.source !== "string" || typeof o.t !== "number" || !Number.isFinite(o.t)) continue;
    let id = typeof o.id === "number" && Number.isInteger(o.id) && o.id > 0 ? o.id : 0;
    if (!id || seen.has(id)) id = Math.max(0, ...seen, ...v.map((x) => (typeof x?.id === "number" ? x.id : 0))) + 1;
    seen.add(id);
    out.push({ id, t: o.t, source: o.source.slice(0, MAX_SOURCE), label: typeof o.label === "string" ? o.label.slice(0, 60) : "" });
  }
  return out.slice(0, MAX_VERSIONS);
}

export function cleanHistory(v: unknown): History {
  const out: History = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, list] of Object.entries(v)) {
    if (!/^[1-9]\d*$/.test(k)) continue;
    const clean = cleanVersions(list);
    if (clean.length) out[k] = clean;
  }
  return out;
}

export function loadHistory(store: Pick<Storage, "getItem">): History {
  try { return cleanHistory(JSON.parse(store.getItem(HISTORY_KEY) ?? "null")); } catch { return {}; }
}

export function saveHistory(store: Store, h: History): boolean {
  try {
    store.setItem(HISTORY_KEY, JSON.stringify(h));
    return true;
  } catch {
    return false;
  }
}

export function dropHistory(store: Store, id: number): void {
  const h = loadHistory(store);
  if (!(String(id) in h)) return;
  delete h[String(id)];
  saveHistory(store, h);
}

export function writeVersions(store: Store, id: number, list: readonly Version[]): boolean {
  const h = loadHistory(store);
  if (list.length) h[String(id)] = [...list];
  else delete h[String(id)];
  return saveHistory(store, h);
}
