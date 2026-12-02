import { describe, expect, it } from "vitest";
import { GRIDS, GRID_KEY, MAX_CHARTS, chartCount, cleanGrid, extraPanes, fromLayout, gridOf, loadGrid, orientationOf, storeGrid, withPane } from "./chartgrid";
import type { ChartLayout } from "./types";

function memory(init: Record<string, string> = {}) {
  const data = { ...init };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

const layout = (patch: Partial<ChartLayout> = {}): ChartLayout => ({ split: true, orientation: "side", sync_range: false, symbol: "", range: "", interval: "auto", ...patch });

describe("grids", () => {
  it("offers an arrangement for every count from two to eight", () => {
    for (let n = 2; n <= MAX_CHARTS; n++) expect(GRIDS.some((g) => chartCount(g) === n)).toBe(true);
    expect(Math.max(...GRIDS.map(chartCount))).toBe(MAX_CHARTS);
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
    expect(cleanGrid({ grid: "9-grid", panes: [{ symbol: 3 }, null, ...Array(10).fill({})] })).toEqual({
      grid: "side",
      panes: Array(MAX_CHARTS - 1).fill({ symbol: "", range: "", interval: "auto" }),
    });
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
