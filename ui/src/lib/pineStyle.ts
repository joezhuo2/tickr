import type { PineIndicator, PineInput, PineInputs } from "./pine";
import type { Candle } from "./types";

export type PineStyles = Record<string, { hidden?: boolean; color?: string }>;
export interface StyleItem { key: string; label: string; color: string | null; tint: boolean }

export const SOURCES = ["open", "high", "low", "close", "hl2", "hlc3", "ohlc4", "hlcc4", "volume"];
export const TIMEFRAMES: [string, string][] = [["", "Chart"], ["1", "1 minute"], ["5", "5 minutes"], ["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour"], ["240", "4 hours"], ["D", "1 day"], ["W", "1 week"], ["M", "1 month"]];

export const SAMPLE: Candle[] = Array.from({ length: 160 }, (_, i) => {
  const c = 100 + 10 * Math.sin(i / 7) + i * 0.1;
  return { t: 1_700_000_000 + i * 86_400, o: c - 0.5, h: c + 1, l: c - 1, c, v: 1000 + i };
});

export function record(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function styleItems(out: PineIndicator): StyleItem[] {
  return [
    ...out.plots.map((p, k) => ({ key: `plot:${k}`, label: p.title || `Plot ${k + 1}`, color: p.color, tint: true })).filter((_, k) => out.plots[k].linewidth > 0),
    ...out.lines.map((l, k) => ({ key: `line:${k}`, label: l.title || `Level ${l.price}`, color: l.color, tint: true })),
    ...out.marks.map((m, k) => ({ key: `mark:${k}`, label: m.title || `${m.kind === "char" ? "Character" : m.kind === "arrow" ? "Arrows" : "Shapes"} ${k + 1}`, color: m.points[0]?.color ?? null, tint: true })),
    ...out.fills.map((f, k) => ({ key: `fill:${k}`, label: `Fill ${k + 1}`, color: f.color, tint: true })),
    ...(out.bg ? [{ key: "bg", label: "Background", color: null, tint: false }] : []),
    ...(out.barcolors ? [{ key: "barcolor", label: "Bar colors", color: null, tint: false }] : []),
    ...(["label", "line", "box"] as const).filter((k) => out.drawings.some((d) => d.kind === k)).map((k) => ({ key: `draw:${k}`, label: k === "label" ? "Labels" : k === "line" ? "Lines" : "Boxes", color: null, tint: false })),
  ];
}

export function shown(styles: PineStyles, key: string): boolean {
  return !styles[key]?.hidden;
}

export function tint(styles: PineStyles, key: string): string | null {
  return styles[key]?.color ?? null;
}

export function valueOf(input: PineInput, inputs: PineInputs): number | boolean | string {
  const v = inputs[input.id];
  return typeof v === typeof input.defval ? v : input.defval;
}

export function rows(inputs: readonly PineInput[]): { group: string; rows: PineInput[][] }[] {
  const out: { group: string; rows: PineInput[][] }[] = [];
  for (const input of inputs) {
    const group = input.group ?? "";
    let g = out.find((x) => x.group === group);
    if (!g) out.push((g = { group, rows: [] }));
    const row = input.inline ? g.rows.find((r) => r[0].inline === input.inline) : undefined;
    if (row) row.push(input);
    else g.rows.push([input]);
  }
  return out;
}

export function sweepable(inputs: readonly PineInput[], overrides: PineInputs): { id: string; label: string; value: number }[] {
  return inputs.filter((x) => (x.type === "int" || x.type === "float") && !x.options).map((x) => ({ id: x.id, label: x.title, value: Number(valueOf(x, overrides)) }));
}
