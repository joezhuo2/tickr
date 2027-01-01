import { describe, expect, it } from "vitest";
import { GRIDS, GRID_KEY, MAX_CHARTS, chartCount, cleanGrid, extraPanes, fromLayout, gridOf, loadGrid, orientationOf, storeGrid, withPane } from "./chartgrid";
import type { ChartLayout } from "../types";

function memory(init: Record<string, string> = {}) {
  const data = { ...init };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

const layout = (patch: Partial<ChartLayout> = {}): ChartLayout => ({ split: true, orientation: "side", sync_range: false, symbol: "", range: "", interval: "auto", ...patch });

describe("grids", () => {
  it("offers arrangements for two to eight charts and for 9, 10, 12, 14 and 16", () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16]) expect(GRIDS.some((g) => chartCount(g) === n)).toBe(true);
    expect(MAX_CHARTS).toBe(16);
    expect(Math.max(...GRIDS.map(chartCount))).toBe(MAX_CHARTS);
  });
  it("fills every grid exactly: the main chart spans its rows in the first column and the rest tile the other cells", () => {
    for (const g of GRIDS) {
      expect(g.mainRows).toBeGreaterThanOrEqual(1);
      expect(g.mainRows).toBeLessThanOrEqual(g.rows);
      const cells = Array.from({ length: g.rows }, () => Array<number>(g.cols).fill(-1));
      for (let r = 0; r < g.mainRows; r++) cells[r][0] = 0;
      let pane = 1;
      for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) if (cells[r][c] < 0) cells[r][c] = pane++;
      expect(pane).toBe(chartCount(g));
      expect(cells.flat().filter((x) => x === 0)).toHaveLength(g.mainRows);
      expect(new Set(cells.flat().filter((x) => x > 0)).size).toBe(chartCount(g) - 1);
    }
  });
  it("groups the picker by chart count in ascending order", () => {
    const counts = GRIDS.map(chartCount);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
  });
  it("labels each arrangement with its count and has unique ids", () => {
    for (const g of GRIDS) expect(g.label.startsWith(`${chartCount(g)} ·`)).toBe(true);
    expect(new Set(GRIDS.map((g) => g.id)).size).toBe(GRIDS.length);
  });
  it("uses the arrangements asked for", () => {
    expect(chartCount(gridOf("3-main"))).toBe(3);
    expect(chartCount(gridOf("3-cols"))).toBe(3);
    expect(gridOf("4-grid")).toMatchObject({ cols: 2, rows: 2 });
    expect(gridOf("6-grid")).toMatchObject({ cols: 3, rows: 2 });
    expect(gridOf("8-grid")).toMatchObject({ cols: 4, rows: 2 });
    expect(gridOf("9-grid")).toMatchObject({ cols: 3, rows: 3 });
    expect(gridOf("12-grid")).toMatchObject({ cols: 4, rows: 3 });
    expect(gridOf("12-rows")).toMatchObject({ cols: 3, rows: 4 });
    expect(gridOf("16-grid")).toMatchObject({ cols: 4, rows: 4 });
    expect(chartCount(gridOf("9-main"))).toBe(9);
    expect(chartCount(gridOf("16-main"))).toBe(16);
    expect(gridOf("nope").id).toBe("side");
    expect(orientationOf("stacked")).toBe("stacked");
    expect(orientationOf("6-grid")).toBe("side");
  });
});

describe("grid state", () => {
  it("migrates the single second chart from the saved layout", () => {
    const store = memory();
    expect(loadGrid(store, layout({ orientation: "stacked", symbol: "msft", range: "1y", interval: "1d" }))).toEqual({
      grid: "stacked",
      panes: [{ symbol: "MSFT", range: "1y", interval: "1d" }],
    });
    expect(loadGrid(store, layout())).toEqual({ grid: "side", panes: [{ symbol: "", range: "", interval: "auto" }] });
    expect(fromLayout(layout({ orientation: "side" })).grid).toBe("side");
  });
  it("round-trips through storage and prefers it over the old layout", () => {
    const store = memory();
    const state = { grid: "6-grid", panes: [{ symbol: "NVDA/SPY", range: "1y", interval: "1d" }, { symbol: "", range: "", interval: "auto" }] };
    storeGrid(store, state);
    expect(loadGrid(store, layout({ symbol: "MSFT" }))).toEqual(state);
  });
  it("cleans bad stored values", () => {
    expect(cleanGrid(null)).toBeNull();
    expect(cleanGrid("x")).toBeNull();
    expect(cleanGrid({ grid: "99-grid", panes: [{ symbol: 3 }, null, ...Array(20).fill({})] })).toEqual({
      grid: "side",
      panes: Array(MAX_CHARTS - 1).fill({ symbol: "", range: "", interval: "auto" }),
    });
    const fifteen = Array.from({ length: 15 }, (_, i) => ({ symbol: `S${i}`, range: "", interval: "auto" }));
    expect(cleanGrid({ grid: "16-grid", panes: fifteen })).toEqual({ grid: "16-grid", panes: fifteen });
    expect(cleanGrid({ grid: "16-main", panes: [...fifteen, { symbol: "EXTRA" }] })?.panes).toEqual(fifteen);
    expect(loadGrid(memory({ [GRID_KEY]: "{bad" }), layout({ symbol: "AMD" })).panes[0].symbol).toBe("AMD");
  });
  it("pads the visible panes and keeps hidden ones when patching", () => {
    const state = { grid: "4-grid", panes: [{ symbol: "AAPL", range: "", interval: "auto" }] };
    expect(extraPanes(state, 4).map((p) => p.symbol)).toEqual(["AAPL", "", ""]);
    expect(extraPanes(state, 1)).toEqual([]);
    const next = withPane(state, 2, { symbol: "tsla" });
    expect(next.panes.map((p) => p.symbol)).toEqual(["AAPL", "", "TSLA"]);
    expect(withPane(next, 0, { range: "5d" }).panes[0]).toEqual({ symbol: "AAPL", range: "5d", interval: "auto" });
    expect(state.panes).toHaveLength(1);
  });
});
