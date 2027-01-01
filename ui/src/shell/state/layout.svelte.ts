import { invoke } from "@tauri-apps/api/core";
import type ExtraChart from "../../chart/ExtraChart.svelte";
import type Layouts from "../../chart/Layouts.svelte";
import { chartCount, type ExtraPane, extraPanes, gridOf, type GridState, orientationOf, storeGrid, withPane } from "../../lib/chart/chartgrid";
import type { TimeWindow } from "../../lib/chart/chartsync";
import { pushRecent } from "../../lib/chart/history";
import { type ChartSetup, cleanSetup, pineFlags } from "../../lib/chart/layouts";
import { panes as studyPanes, setPanes } from "../../lib/chart/paneStore.svelte";
import { pineScripts, setPineScripts } from "../../lib/pine/pineStore.svelte";
import { STUDIES } from "../../lib/studies/studies";
import { changeSettings, studies, studySettings, toggleStudy } from "../../lib/studies/studyStore.svelte";
import { type ChartLayout, isCustom } from "../../lib/types";
import { local } from "../../lib/ui/storage";
import type { Workspace } from "./workspace.svelte";

type Pane = "main" | number;

export function createLayout(app: Workspace) {
  let layout = $state<ChartLayout>({ split: false, orientation: "side", sync_range: false, symbol: "", range: "", interval: "auto" });
  let layoutWrite = Promise.resolve();
  let grid = $state<GridState>({ grid: "side", panes: [] });
  let extraViews = $state<(ExtraChart | undefined)[]>([]);
  let syncHover = $state.raw<{ source: Pane; t: number } | null>(null);
  let syncWindow = $state.raw<{ source: Pane; w: TimeWindow } | null>(null);
  const split = $derived(layout.split && !app.practice.exercise);

  function saveLayout(patch: Partial<ChartLayout>) {
    const next = { ...layout, ...patch };
    if (!next.split || !next.sync_range) syncWindow = null;
    if (!next.split) syncHover = null;
    if (next.split && app.panels.view !== "chart") app.panels.view = "chart";
    if (patch.interval && isCustom(patch.interval)) app.nav.recentIntervals = pushRecent(app.nav.recentIntervals, patch.interval);
    layout = next;
    if (app.win.persist) layoutWrite = layoutWrite.then(() => invoke<ChartLayout>("set_chart_layout", { layout: next })).then(() => undefined, console.warn);
  }

  function saveGrid(next: GridState) {
    grid = next;
    if (app.win.persist) storeGrid(local, next);
  }

  function chooseGrid(id: string) {
    saveGrid({ ...grid, grid: id });
    saveLayout({ split: true, orientation: orientationOf(id) });
  }

  function savePane(i: number, patch: Partial<ExtraPane>) {
    if (patch.interval && isCustom(patch.interval)) app.nav.recentIntervals = pushRecent(app.nav.recentIntervals, patch.interval);
    saveGrid(withPane(grid, i, patch));
  }

  let layoutsView: Layouts | undefined = $state();

  function captureSetup(): ChartSetup {
    return cleanSetup({
      symbol: app.nav.symbol,
      range: app.nav.range,
      interval: app.nav.interval,
      mode: app.settings.mode,
      studies: $state.snapshot(studies),
      study_settings: $state.snapshot(studySettings),
      panes: $state.snapshot(studyPanes),
      split: layout.split,
      sync_range: layout.sync_range,
      grid: $state.snapshot(grid),
      pine_on: pineScripts.list.filter((s) => s.on).map((s) => s.id),
    })!;
  }

  async function applySetup(s: ChartSetup): Promise<string | null> {
    if (app.practice.exercise) return "Exit practice first";
    if (s.symbol !== app.nav.symbol) {
      const error = await app.nav.pick(s.symbol);
      if (error) return error;
    }
    app.nav.setRange(s.range);
    app.nav.changeInterval(s.interval);
    if (s.mode !== app.settings.mode) app.settings.setMode(s.mode);
    app.panels.view = "chart";
    for (const st of STUDIES) if (studies[st.id] !== (s.studies[st.id] === true)) toggleStudy(st.id, s.studies[st.id] === true);
    changeSettings((x) => Object.assign(x, structuredClone(s.study_settings)));
    setPanes(structuredClone(s.panes));
    setPineScripts(pineFlags(pineScripts.list, s.pine_on));
    saveGrid(structuredClone(s.grid));
    saveLayout({ split: s.split, sync_range: s.sync_range, orientation: orientationOf(s.grid.grid) });
    return null;
  }

  function hoverFrom(source: Pane, t: number | null) {
    if (t != null) syncHover = { source, t };
    else if (syncHover?.source === source) syncHover = null;
  }
  const showSecond = $derived(split && app.panels.view === "chart");
  const gridDef = $derived(gridOf(grid.grid));
  const manyCharts = $derived(app.panels.view === "chart" && layout.split && chartCount(gridDef) > 2);
  const shownPanes = $derived(showSecond ? extraPanes(grid, chartCount(gridDef)) : []);
  const gridStyle = $derived(shownPanes.length > 1 ? `grid-template-columns: repeat(${gridDef.cols}, minmax(0, 1fr)); grid-template-rows: repeat(${gridDef.rows}, minmax(0, 1fr)); --main-rows: ${gridDef.mainRows}` : undefined);

  function toggleSplit() {
    const split = app.panels.view !== "chart" || !layout.split;
    app.panels.view = "chart";
    saveLayout({ split });
  }

  return {
    get current() { return layout; },
    set current(next) { layout = next; },
    get grid() { return grid; },
    set grid(next) { grid = next; },
    get extraViews() { return extraViews; },
    get syncHover() { return syncHover; },
    set syncHover(next) { syncHover = next; },
    get syncWindow() { return syncWindow; },
    set syncWindow(next) { syncWindow = next; },
    save: saveLayout,
    chooseGrid,
    savePane,
    get layoutsView() { return layoutsView; },
    set layoutsView(next) { layoutsView = next; },
    captureSetup,
    applySetup,
    hoverFrom,
    get showSecond() { return showSecond; },
    get manyCharts() { return manyCharts; },
    get shownPanes() { return shownPanes; },
    get gridStyle() { return gridStyle; },
    toggleSplit,
  };
}
