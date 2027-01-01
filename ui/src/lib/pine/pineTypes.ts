import type { Candle } from "../types";

export type PineKind = "strategy" | "indicator" | "library";
export type PineInputType = "int" | "float" | "bool" | "string" | "source" | "color" | "time" | "session" | "timeframe" | "symbol" | "text_area" | "price" | "enum";
export interface PineInput {
  id: string;
  title: string;
  type: PineInputType;
  defval: number | boolean | string;
  minval?: number;
  maxval?: number;
  step?: number;
  options?: (number | string)[];
  tooltip?: string;
  group?: string;
  inline?: string;
}

export type PineInputs = Record<string, number | boolean | string>;
export interface PineContext { symbol?: string; interval?: string; timezone?: string; mintick?: number; intrabar?: readonly Candle[]; libraries?: Record<string, string>; security?: Record<string, readonly Candle[]>; profile?: boolean }
export interface PineLog { level: "info" | "warning" | "error"; bar: number; time: number; message: string }
export interface PineProfileLine { line: number; ms: number; calls: number }
export interface PineSecurityRequest { symbol: string; timeframe: string }
export interface PineTableCell { column: number; row: number; colspan: number; rowspan: number; text: string; bgcolor: string | null; textcolor: string | null; size: string; halign: "left" | "center" | "right"; valign: "top" | "center" | "bottom"; width: number; height: number; tooltip: string }
export interface PineTable { position: string; columns: number; rows: number; bgcolor: string | null; bordercolor: string | null; borderwidth: number; framecolor: string | null; framewidth: number; cells: PineTableCell[] }
export type PineStyle = "line" | "stepline" | "histogram" | "columns" | "area" | "circles" | "cross";
export interface PinePlot { title: string; color: string | null; bars: boolean; values: (number | null)[]; style: PineStyle; linewidth: number; histbase: number; colors?: (string | null)[] }
export interface PineLine { price: number; color: string | null; title: string; style: "solid" | "dotted" | "dashed" }
export interface PineMark { title: string; kind: "shape" | "char" | "arrow"; shape: string; location: "abovebar" | "belowbar" | "top" | "bottom" | "absolute"; text: string; size: string; points: { i: number; price: number | null; color: string | null; up?: boolean }[] }
export interface PineFill { from: { plot: number } | { line: number }; to: { plot: number } | { line: number }; color: string | null; colors?: (string | null)[] }
export interface PineDrawing { kind: "label" | "line" | "box"; x1: number; y1: number; x2: number; y2: number; yloc: string; text: string; color: string | null; textcolor: string | null; bgcolor: string | null; style: string; size: string; width: number; extend: string }
export interface PineAlert { title: string; message: string; prev: boolean; last: boolean }
export interface PineIndicator { title: string; overlay: boolean; plots: PinePlot[]; lines: PineLine[]; marks: PineMark[]; fills: PineFill[]; bg: (string | null)[] | null; barcolors: (string | null)[] | null; drawings: PineDrawing[]; tables: PineTable[]; alerts: PineAlert[]; calls: string[]; logs: PineLog[]; profile?: PineProfileLine[] }
