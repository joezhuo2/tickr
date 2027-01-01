import { CHART_PATTERN_KINDS, isChartPatternKind } from "./patternInfo";

export const LINE_STYLES = ["solid", "dashed", "dotted"] as const;
export type LineStyle = (typeof LINE_STYLES)[number];
export const LINE_WIDTHS = [1, 2, 3] as const;
export interface ChartPatternStyle { color: string; line: LineStyle; width: number; shade: boolean; fill: string }
export type ChartStyleMap = Record<string, ChartPatternStyle>;

export const DEFAULT_CHART_STYLE: ChartPatternStyle = { color: "", line: "dashed", width: 1, shade: false, fill: "" };

const HEX = /^#[0-9a-f]{6}$/i;
const sameStyle = (a: ChartPatternStyle, b: ChartPatternStyle) => a.color === b.color && a.line === b.line && a.width === b.width && a.shade === b.shade && a.fill === b.fill;

function cleanStyle(raw: unknown): ChartPatternStyle | null {
  if (!raw || typeof raw !== "object") return null;
  const { color, line, width, shade, fill } = raw as Record<string, unknown>;
  const hex = (x: unknown) => (typeof x === "string" && HEX.test(x) ? x.toLowerCase() : "");
  return {
    color: hex(color),
    line: (LINE_STYLES as readonly unknown[]).includes(line) ? (line as LineStyle) : DEFAULT_CHART_STYLE.line,
    width: (LINE_WIDTHS as readonly unknown[]).includes(width) ? (width as number) : DEFAULT_CHART_STYLE.width,
    shade: shade === true,
    fill: hex(fill),
  };
}

export function cleanChartStyles(raw: unknown): ChartStyleMap {
  const out: ChartStyleMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const s = cleanStyle(v);
    if (s && isChartPatternKind(k) && !sameStyle(s, DEFAULT_CHART_STYLE)) out[k] = s;
  }
  return out;
}

export const chartStyle = (map: ChartStyleMap, kind: string): ChartPatternStyle => map[kind] ?? DEFAULT_CHART_STYLE;

export function withChartStyle(map: ChartStyleMap, kind: string, style: ChartPatternStyle): ChartStyleMap {
  const { [kind]: _, ...rest } = map;
  return sameStyle(style, DEFAULT_CHART_STYLE) ? rest : { ...rest, [kind]: style };
}

export const allChartStyles = (style: ChartPatternStyle): ChartStyleMap => (sameStyle(style, DEFAULT_CHART_STYLE) ? {} : Object.fromEntries(CHART_PATTERN_KINDS.map((k) => [k, { ...style }])));

export function lineDash(line: LineStyle, width: number): number[] {
  return line === "solid" ? [] : line === "dotted" ? [width, 2 * width + 1] : [5 * width, 3 * width];
}
