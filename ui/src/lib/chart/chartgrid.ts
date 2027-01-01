import type { ChartLayout, SplitOrientation } from "../types";

export interface GridDef {
  id: string;
  label: string;
  title: string;
  cols: number;
  rows: number;
  mainRows: number;
}

export interface ExtraPane {
  symbol: string;
  range: string;
  interval: string;
}

export interface GridState {
  grid: string;
  panes: ExtraPane[];
}

export const MAX_CHARTS = 16;
export const GRID_KEY = "tickr.chartGrid";

export const GRIDS: GridDef[] = [
  { id: "side", label: "2 · side by side", title: "Two charts side by side", cols: 2, rows: 1, mainRows: 1 },
  { id: "stacked", label: "2 · stacked", title: "Two charts stacked", cols: 1, rows: 2, mainRows: 1 },
  { id: "3-main", label: "3 · 1 + 2", title: "Main chart left, two charts stacked right", cols: 2, rows: 2, mainRows: 2 },
  { id: "3-cols", label: "3 · columns", title: "Three charts in columns", cols: 3, rows: 1, mainRows: 1 },
  { id: "3-rows", label: "3 · rows", title: "Three charts stacked", cols: 1, rows: 3, mainRows: 1 },
  { id: "4-grid", label: "4 · 2 × 2", title: "Four charts in a 2 by 2 grid", cols: 2, rows: 2, mainRows: 1 },
  { id: "4-main", label: "4 · 1 + 3", title: "Main chart left, three charts stacked right", cols: 2, rows: 3, mainRows: 3 },
  { id: "5-main", label: "5 · 1 + 4", title: "Main chart left, four charts in a grid right", cols: 3, rows: 2, mainRows: 2 },
  { id: "6-grid", label: "6 · 3 × 2", title: "Six charts in a 3 by 2 grid", cols: 3, rows: 2, mainRows: 1 },
  { id: "7-main", label: "7 · 1 + 6", title: "Main chart left, six charts in a grid right", cols: 4, rows: 2, mainRows: 2 },
  { id: "8-grid", label: "8 · 4 × 2", title: "Eight charts in a 4 by 2 grid", cols: 4, rows: 2, mainRows: 1 },
  { id: "9-grid", label: "9 · 3 × 3", title: "Nine charts in a 3 by 3 grid", cols: 3, rows: 3, mainRows: 1 },
  { id: "9-main", label: "9 · 1 + 8", title: "Main chart left, eight charts in a grid right", cols: 5, rows: 2, mainRows: 2 },
  { id: "10-cols", label: "10 · 5 × 2", title: "Ten charts in a 5 by 2 grid", cols: 5, rows: 2, mainRows: 1 },
  { id: "10-rows", label: "10 · 2 × 5", title: "Ten charts in a 2 by 5 grid", cols: 2, rows: 5, mainRows: 1 },
  { id: "12-grid", label: "12 · 4 × 3", title: "Twelve charts in a 4 by 3 grid", cols: 4, rows: 3, mainRows: 1 },
  { id: "12-rows", label: "12 · 3 × 4", title: "Twelve charts in a 3 by 4 grid", cols: 3, rows: 4, mainRows: 1 },
  { id: "14-grid", label: "14 · 7 × 2", title: "Fourteen charts in a 7 by 2 grid", cols: 7, rows: 2, mainRows: 1 },
  { id: "16-grid", label: "16 · 4 × 4", title: "Sixteen charts in a 4 by 4 grid", cols: 4, rows: 4, mainRows: 1 },
  { id: "16-main", label: "16 · 1 + 15", title: "Main chart left, fifteen charts in a grid right", cols: 4, rows: 5, mainRows: 5 },
];

export const chartCount = (g: GridDef) => g.cols * g.rows - g.mainRows + 1;

export function gridOf(id: string): GridDef {
  return GRIDS.find((g) => g.id === id) ?? GRIDS[0];
}

export function orientationOf(id: string): SplitOrientation {
  return id === "stacked" ? "stacked" : "side";
}

export const EMPTY_PANE: ExtraPane = { symbol: "", range: "", interval: "auto" };

function cleanPane(v: unknown): ExtraPane {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
  return { symbol: str(o.symbol, 48).toUpperCase(), range: str(o.range, 8), interval: str(o.interval, 12) || "auto" };
}

export function cleanGrid(v: unknown): GridState | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const grid = typeof o.grid === "string" && GRIDS.some((g) => g.id === o.grid) ? o.grid : "side";
  const panes = Array.isArray(o.panes) ? o.panes.slice(0, MAX_CHARTS - 1).map(cleanPane) : [];
  return { grid, panes };
}

export function fromLayout(layout: Pick<ChartLayout, "orientation" | "symbol" | "range" | "interval">): GridState {
  return { grid: layout.orientation === "stacked" ? "stacked" : "side", panes: [cleanPane(layout)] };
}

type Store = Pick<Storage, "getItem" | "setItem">;

export function loadGrid(store: Store, layout: ChartLayout): GridState {
  let saved: unknown = null;
  try { saved = JSON.parse(store.getItem(GRID_KEY) ?? "null"); } catch { /* storage unavailable */ }
  return cleanGrid(saved) ?? fromLayout(layout);
}

export function storeGrid(store: Store, state: GridState) {
  try { store.setItem(GRID_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

export function extraPanes(state: GridState, count: number): ExtraPane[] {
  return Array.from({ length: Math.max(0, count - 1) }, (_, i) => state.panes[i] ?? EMPTY_PANE);
}

export function withPane(state: GridState, i: number, patch: Partial<ExtraPane>): GridState {
  const panes = extraPanes(state, Math.max(state.panes.length, i + 1) + 1);
  panes[i] = cleanPane({ ...panes[i], ...patch });
  return { ...state, panes };
}
