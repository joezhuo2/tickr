import type { Session, Clock } from "../../session";
import type { Analysis, Article, Candle, Chart, ChartMode, ChartScale, Drawing, EarningsReport, IntervalClass, Overlays, RatingChange } from "../../types";
import type { createDrawingTools } from "../../drawing/drawingTools.svelte";
import type { Fundamental } from "../../market/fundamentals";
import type { ChartPattern } from "../../studies/chartPatterns";
import type { createChartMarks } from "../chartMarks.svelte";
import type { FootCache } from "../footprint";
import type { FootFeed } from "../footprintFeed";
import type { LabelIn, placeLabels } from "../labelPlace";
import type { createOverlayData } from "../overlayData.svelte";
import type { PaneId, PaneSizes, Slot } from "../panes";
import type { createStudyOutputs } from "../studyOutputs.svelte";
import type { TpoProfile } from "../tpo";
import type { View } from "../viewport";

export type Legend = { text: (at: number) => string; col: (at: number) => string; key?: string };
export type PaneLegend = Legend & { row: number; top: number | null };
export type LegendHit = { key: string; x: number; y: number; w: number };

export interface Compared {
  symbol: string;
  color: string;
  aligned: (number | null)[] | null;
}

export interface Geo {
  n: number;
  i0: number;
  i1: number;
  j1: number;
  from: number;
  to: number;
  step: number;
  lo: number;
  hi: number;
  vmax: number;
  scale: ChartScale;
  cmp: (Compared & { values: (number | null)[]; first: number | null })[];
  base: number;
  label: (v: number) => string;
  plotW: number;
  priceH: number;
  mainH: number;
  volTop: number;
  volH: number;
  hidePrice: boolean;
  overlays: PaneId[];
  slots: { ids: PaneId[]; top: number; h: number }[];
  sizes: PaneSizes | null;
  x: (i: number) => number;
  y: (v: number) => number;
  price: (y: number) => number;
  vy: (v: number) => number;
}

export interface Ink {
  legends: Legend[][];
  paneLegends: PaneLegend[];
  patternLabels: (Omit<LabelIn, "rank"> & { text: string; col: string; first: number; last: number })[];
  labelSpots: { key: string; spots: ReturnType<typeof placeLabels> } | null;
  legendHits: LegendHit[];
  widthFont: string;
  widths: Map<string, number>;
  tpoMemo: { key: string; profiles: TpoProfile[]; naked: { i: number; price: number }[] } | null;
}

export interface Scene {
  readonly chart: Chart | null;
  readonly candles: Candle[];
  readonly lower: Candle[] | null;
  readonly analysis: Analysis | null;
  readonly show: Overlays | null;
  readonly chartPatterns: ChartPattern[];
  readonly earnings: EarningsReport[];
  readonly ratings: RatingChange[];
  readonly news: Article[];
  readonly fills: { t: number; side: "buy" | "sell"; price: number }[];
  readonly fundamentals: Fundamental[];
  readonly earningsDates: number[];
  readonly orderLines: { id: string; price: number; side: "buy" | "sell"; label: string }[];
  readonly highlight: { from: number; to: number } | null;
  readonly drawings: Record<string, Drawing[]>;
  readonly drawingBusy: boolean;
  readonly replay: boolean;

  readonly mode: ChartMode;
  readonly scale: ChartScale;
  readonly ohlc: boolean;
  readonly shadeSessions: boolean;
  readonly hasExtended: boolean;
  readonly sessions: Session[];
  readonly clock: Clock;
  readonly zone: string;
  readonly frame: { clock: Clock; periods: Chart["meta"]["periods"]; extended: boolean | undefined } | undefined;
  readonly intervalCls: IntervalClass | null;
  readonly prevClose: number | null;
  readonly trendUp: boolean;
  readonly times: number[];
  readonly axisTimes: number[];
  readonly indexOf: Map<number, number>;
  readonly align: number[];
  readonly linkedIndex: number;

  readonly wrap: HTMLDivElement | undefined;
  readonly canvas: HTMLCanvasElement | undefined;
  readonly width: number;
  readonly height: number;
  readonly PAD: { l: number; r: number; t: number; b: number };
  readonly geo: Geo;
  readonly shownPanes: Slot[][];
  readonly maxPane: Slot | null;

  readonly footFrom: number;
  readonly footSecs: number | null;
  readonly footTrades: FootFeed["trades"];
  readonly footCache: FootCache;

  view: View;
  manual: { lo: number; hi: number } | null;
  hover: number | null;
  plusY: number | null;
  priceMenu: { x: number; y: number; t: number; price: number } | null;
  legendHover: LegendHit | null;

  saveDrawings: (symbol: string, drawings: Drawing[]) => Promise<boolean>;
  showNote: (id: number) => void;
  onmoveorder?: (id: string, price: number) => void;
  onolder?: () => void;
  emitWindow: () => void;

  readonly ink: Ink;
  readonly tools: ReturnType<typeof createDrawingTools>;
  readonly outputs: ReturnType<typeof createStudyOutputs>;
  readonly data: ReturnType<typeof createOverlayData>;
  readonly marks: ReturnType<typeof createChartMarks>;
}
