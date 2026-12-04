import type { PineInputs } from "./pine";
import { record, type PineStyles } from "./pineStyle";

export interface PineScript { id: number; name: string; source: string; inputs: PineInputs; styles: PineStyles; on: boolean }

export const MAX_SCRIPTS = 100;
export const EXAMPLE = `//@version=6
indicator("Momentum", overlay=false)
len = input.int(10, "Length")
plot(ta.roc(close, len), "ROC", color=color.teal, style=plot.style_histogram)
plot(ta.ema(ta.roc(close, len), 9), "Signal", color=color.orange)
hline(0)
`;

export function scriptName(source: string, fallback = "Untitled script"): string {
  return /^\s*(?:indicator|strategy|study|library)\s*\(\s*(?:title\s*=\s*)?"([^"\n]+)"/m.exec(source)?.[1].trim().slice(0, 60) || fallback;
}

export function paneOf(id: number): "pine" | `pine-${number}` {
  return id === 1 ? "pine" : `pine-${id}`;
}

function cleanOne(v: unknown): Omit<PineScript, "id"> & { id: unknown } {
  const o = record(v);
  const source = typeof o.source === "string" ? o.source.slice(0, 100_000) : "";
  return { id: o.id, name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 60) : scriptName(source), source, inputs: record(o.inputs) as PineInputs, styles: record(o.styles) as PineStyles, on: o.on === true };
}

export function cleanScripts(v: unknown): PineScript[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<number>();
  const out: PineScript[] = [];
  for (const raw of v.slice(0, MAX_SCRIPTS)) {
    const s = cleanOne(raw);
    let id = typeof s.id === "number" && Number.isInteger(s.id) && s.id > 0 ? s.id : 0;
    if (!id || seen.has(id)) id = Math.max(0, ...seen, ...v.map((x) => (typeof record(x).id === "number" ? (record(x).id as number) : 0))) + 1;
    seen.add(id);
    out.push({ ...s, id });
  }
  return out;
}

export function migrateScripts(list: unknown, old: unknown): PineScript[] {
  if (Array.isArray(list)) return cleanScripts(list);
  const o = record(old);
  const source = typeof o.script === "string" ? o.script : EXAMPLE;
  return [{ id: 1, name: scriptName(source), source, inputs: record(o.inputs) as PineInputs, styles: record(o.styles) as PineStyles, on: o.on === true }];
}

export function addScript(list: readonly PineScript[], s: Partial<Omit<PineScript, "id">>): { list: PineScript[]; id: number } {
  const id = list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const source = s.source ?? EXAMPLE;
  return { list: [...list, { name: s.name ?? scriptName(source), source, inputs: s.inputs ?? {}, styles: s.styles ?? {}, on: s.on ?? false, id }], id };
}

export function duplicateScript(list: readonly PineScript[], id: number): { list: PineScript[]; id: number } {
  const s = list.find((x) => x.id === id);
  if (!s) return { list: [...list], id };
  const copy: PineScript = JSON.parse(JSON.stringify(s));
  return addScript(list, { ...copy, name: `${s.name} copy`.slice(0, 60), on: false });
}
