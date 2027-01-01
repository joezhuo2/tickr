import { CHART_PATTERN_KINDS, isChartPatternKind } from "./patternInfo";
import { allStyles, cleanStyles, withStyle } from "./patternStyleMap";

export const LINE_STYLES = ["solid", "dashed", "dotted"] as const;
export type LineStyle = (typeof LINE_STYLES)[number];
export const LINE_WIDTHS = [1, 2, 3] as const;
export interface ChartPatternStyle { color: string; line: LineStyle; width: number; shade: boolean; fill: string }
export type ChartStyleMap = Record<string, ChartPatternStyle>;

export const DEFAULT_CHART_STYLE: ChartPatternStyle = { color: "", line: "dashed", width: 1, shade: false, fill: "" };

const HEX = /^#[0-9a-f]{6}$/i;
const isDefault = (s: ChartPatternStyle) => s.color === DEFAULT_CHART_STYLE.color && s.line === DEFAULT_CHART_STYLE.line && s.width === DEFAULT_CHART_STYLE.width && s.shade === DEFAULT_CHART_STYLE.shade && s.fill === DEFAULT_CHART_STYLE.fill;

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

export const cleanChartStyles = (raw: unknown): ChartStyleMap => cleanStyles(raw, cleanStyle, isChartPatternKind, isDefault);

export const chartStyle = (map: ChartStyleMap, kind: string): ChartPatternStyle => map[kind] ?? DEFAULT_CHART_STYLE;

export const withChartStyle = (map: ChartStyleMap, kind: string, style: ChartPatternStyle): ChartStyleMap => withStyle(map, kind, style, isDefault);

export const allChartStyles = (style: ChartPatternStyle): ChartStyleMap => allStyles(CHART_PATTERN_KINDS, style, isDefault);

export function lineDash(line: LineStyle, width: number): number[] {
  return line === "solid" ? [] : line === "dotted" ? [width, 2 * width + 1] : [5 * width, 3 * width];
}
