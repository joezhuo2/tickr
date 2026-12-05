import { MAX_CHART_ALERTS, type ChartAlert } from "./chartAlerts";
import { sanitizeCustom, type Custom } from "./display";
import { clampReward, cleanDrawingStyles, type DrawingStyles } from "./drawing";
import { cleanPrefs, type Prefs } from "./prefs";
import { STUDIES } from "./studies";
import { cleanSettings, type StudySettings } from "./studySettings";
import { cleanPanes, type PaneState } from "./panes";
import { cleanCompare } from "./compare";
import { cleanTypeSettings, type TypeSettings } from "./charttypes";
import { cleanScripts, migrateScripts, type PineScript } from "./pineScripts";
import { record } from "./pineStyle";
import { cleanHistory, HISTORY_KEY, type History } from "./pineHistory";
import { cleanIds } from "./indicatorCatalog";
import type { PineInputs } from "./pine";
import { GRID_KEY, cleanGrid, type GridState } from "./chartgrid";
import { LAYOUTS_KEY, cleanLayouts, type NamedLayout } from "./layouts";
import { OPTIONS_KEY, cleanScreenOptions, type ScreenOptions } from "./screenExtras";
import { HEAT_PREFS_KEY, cleanHeatPrefs, type HeatPrefs } from "./heatmapMetrics";
import { RUNS_KEY, cleanRuns, type RunEntry } from "./runLog";
import { cleanStrategies, type SavedStrategy } from "./strategyLib";
import { cleanHeatDefs, type SavedHeatmap } from "./customHeatmap";
import { cleanMarkers, type MarkerMap } from "./patternMarkers";

export interface LocalBackup {
  custom?: Custom;
  studies?: Record<string, boolean>;
  study_settings?: StudySettings;
  chart_alerts?: ChartAlert[];
  magnet?: boolean;
  hide_drawings?: boolean;
  technicals_settings_open?: boolean;
  technicals_signals_open?: boolean;
  panes?: PaneState;
  rr?: number;
  prefs?: Prefs;
  chart_type_settings?: TypeSettings;
  drawing_styles?: DrawingStyles;
  pine_scripts?: PineScript[];
  pine_history?: History;
  pine_strategy?: { pine: string; inputs: PineInputs };
  compare?: string[];
  chart_grid?: GridState;
  chart_layouts?: NamedLayout[];
  indicator_favorites?: string[];
  hidden_indicators?: string[];
  drawing_favorites?: string[];
  screen_options?: ScreenOptions;
  heatmap_prefs?: HeatPrefs;
  backtest_runs?: RunEntry[];
  strategies?: SavedStrategy[];
  heatmaps?: SavedHeatmap[];
  pattern_markers?: MarkerMap;
}

type Store = Pick<Storage, "getItem" | "setItem">;

const KEYS = { custom: "tickr.custom", studies: "tickr.studies", study_settings: "tickr.studySettings", chart_alerts: "tickr.chartAlerts", magnet: "tickr.magnet", hide_drawings: "tickr.hideDrawings", technicals_settings_open: "tickr.technicalsSettingsOpen", technicals_signals_open: "tickr.technicalsSignalsOpen", panes: "tickr.panes", rr: "tickr.rr", prefs: "tickr.prefs", chart_type_settings: "tickr.chartTypeSettings", drawing_styles: "tickr.drawingStyles", compare: "tickr.compare", pine_scripts: "tickr.pineScripts", pine_indicator: "tickr.pineIndicator", pine_history: HISTORY_KEY, backtest: "tickr.backtest", indicator_favorites: "tickr.indicatorFavorites", hidden_indicators: "tickr.hiddenIndicators", chart_grid: GRID_KEY, chart_layouts: LAYOUTS_KEY, drawing_favorites: "tickr.drawFavorites", screen_options: OPTIONS_KEY, heatmap_prefs: HEAT_PREFS_KEY, backtest_runs: RUNS_KEY, strategies: "tickr.strategies", heatmaps: "tickr.heatmaps", pattern_markers: "tickr.patternMarkers" };

function read(store: Store, key: string): unknown {
  try { return JSON.parse(store.getItem(key) ?? "null"); } catch { return null; }
}

function cleanStudies(v: unknown): Record<string, boolean> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(STUDIES.map((s) => [s.id, o[s.id] === true]));
}

function cleanStrategy(v: unknown): { pine: string; inputs: PineInputs } | undefined {
  const o = record(v);
  return typeof o.pine === "string" ? { pine: o.pine.slice(0, 100_000), inputs: record(o.inputs) as PineInputs } : undefined;
}

function cleanAlerts(v: unknown): ChartAlert[] {
  if (!Array.isArray(v)) return [];
  return v.filter((a) => a && typeof a.id === "number" && typeof a.symbol === "string").slice(0, MAX_CHART_ALERTS);
}

export function collectLocal(store: Store): LocalBackup {
  const out: LocalBackup = {};
  const custom = read(store, KEYS.custom);
  const studies = read(store, KEYS.studies);
  const alerts = read(store, KEYS.chart_alerts);
  const panes = read(store, KEYS.panes);
  if (custom != null) out.custom = sanitizeCustom(custom);
  if (studies != null) out.studies = cleanStudies(studies);
  const settings = read(store, KEYS.study_settings);
  if (settings != null) out.study_settings = cleanSettings(settings);
  if (alerts != null) out.chart_alerts = cleanAlerts(alerts);
  if (panes != null) out.panes = cleanPanes(panes);
  const types = read(store, KEYS.chart_type_settings);
  if (types != null) out.chart_type_settings = cleanTypeSettings(types);
  const rr = store.getItem(KEYS.rr);
  if (rr != null) out.rr = clampReward(Number(rr));
  const prefs = read(store, KEYS.prefs);
  if (prefs != null) out.prefs = cleanPrefs(prefs);
  const styles = read(store, KEYS.drawing_styles);
  if (styles != null) out.drawing_styles = cleanDrawingStyles(styles);
  const compare = read(store, KEYS.compare);
  if (compare != null) out.compare = cleanCompare(compare);
  for (const k of ["indicator_favorites", "hidden_indicators", "drawing_favorites"] as const) {
    const ids = read(store, KEYS[k]);
    if (ids != null) out[k] = cleanIds(ids);
  }
  const scripts = read(store, KEYS.pine_scripts);
  const indicator = read(store, KEYS.pine_indicator);
  if (scripts != null || indicator != null) out.pine_scripts = migrateScripts(scripts, indicator);
  const history = read(store, KEYS.pine_history);
  if (history != null) out.pine_history = cleanHistory(history);
  const strategy = cleanStrategy(read(store, KEYS.backtest));
  if (strategy) out.pine_strategy = strategy;
  const grid = cleanGrid(read(store, KEYS.chart_grid));
  if (grid) out.chart_grid = grid;
  const layouts = read(store, KEYS.chart_layouts);
  if (layouts != null) out.chart_layouts = cleanLayouts(layouts);
  const screen = read(store, KEYS.screen_options);
  if (screen != null) out.screen_options = cleanScreenOptions(screen);
  const heat = read(store, KEYS.heatmap_prefs);
  if (heat != null) out.heatmap_prefs = cleanHeatPrefs(heat);
  const runs = read(store, KEYS.backtest_runs);
  if (runs != null) out.backtest_runs = cleanRuns(runs);
  const strategies = read(store, KEYS.strategies);
  if (strategies != null) out.strategies = cleanStrategies(strategies);
  const heatmaps = read(store, KEYS.heatmaps);
  if (heatmaps != null) out.heatmaps = cleanHeatDefs(heatmaps);
  const markers = read(store, KEYS.pattern_markers);
  if (markers != null) out.pattern_markers = cleanMarkers(markers);
  out.magnet = store.getItem(KEYS.magnet) === "1";
  out.hide_drawings = store.getItem(KEYS.hide_drawings) === "1";
  out.technicals_settings_open = store.getItem(KEYS.technicals_settings_open) === "1";
  out.technicals_signals_open = store.getItem(KEYS.technicals_signals_open) === "1";
  return out;
}

export function parseLocal(text: string): LocalBackup {
  const root = JSON.parse(text);
  const l = root && typeof root === "object" && root.local && typeof root.local === "object" ? root.local : {};
  const out: LocalBackup = {};
  if ("custom" in l) out.custom = sanitizeCustom(l.custom);
  if ("studies" in l) out.studies = cleanStudies(l.studies);
  if ("study_settings" in l) out.study_settings = cleanSettings(l.study_settings);
  if ("chart_alerts" in l) out.chart_alerts = cleanAlerts(l.chart_alerts);
  if (typeof l.magnet === "boolean") out.magnet = l.magnet;
  if (typeof l.hide_drawings === "boolean") out.hide_drawings = l.hide_drawings;
  if (typeof l.technicals_settings_open === "boolean") out.technicals_settings_open = l.technicals_settings_open;
  if (typeof l.technicals_signals_open === "boolean") out.technicals_signals_open = l.technicals_signals_open;
  if ("panes" in l) out.panes = cleanPanes(l.panes);
  if ("chart_type_settings" in l) out.chart_type_settings = cleanTypeSettings(l.chart_type_settings);
  if (typeof l.rr === "number") out.rr = clampReward(l.rr);
  if ("prefs" in l) out.prefs = cleanPrefs(l.prefs);
  if ("drawing_styles" in l) out.drawing_styles = cleanDrawingStyles(l.drawing_styles);
  if ("compare" in l) out.compare = cleanCompare(l.compare);
  for (const k of ["indicator_favorites", "hidden_indicators", "drawing_favorites"] as const) if (k in l) out[k] = cleanIds(l[k]);
  if ("pine_scripts" in l) out.pine_scripts = cleanScripts(l.pine_scripts);
  if ("pine_history" in l) out.pine_history = cleanHistory(l.pine_history);
  const strategy = cleanStrategy(l.pine_strategy);
  if (strategy) out.pine_strategy = strategy;
  const grid = cleanGrid(l.chart_grid);
  if (grid) out.chart_grid = grid;
  if ("chart_layouts" in l) out.chart_layouts = cleanLayouts(l.chart_layouts);
  if ("screen_options" in l) out.screen_options = cleanScreenOptions(l.screen_options);
  if ("heatmap_prefs" in l) out.heatmap_prefs = cleanHeatPrefs(l.heatmap_prefs);
  if ("backtest_runs" in l) out.backtest_runs = cleanRuns(l.backtest_runs);
  if ("strategies" in l) out.strategies = cleanStrategies(l.strategies);
  if ("heatmaps" in l) out.heatmaps = cleanHeatDefs(l.heatmaps);
  if ("pattern_markers" in l) out.pattern_markers = cleanMarkers(l.pattern_markers);
  return out;
}

export function applyLocal(store: Store, local: LocalBackup) {
  try {
    if (local.custom) store.setItem(KEYS.custom, JSON.stringify(local.custom));
    if (local.studies) store.setItem(KEYS.studies, JSON.stringify(local.studies));
    if (local.study_settings) store.setItem(KEYS.study_settings, JSON.stringify(local.study_settings));
    if (local.chart_alerts) store.setItem(KEYS.chart_alerts, JSON.stringify(local.chart_alerts));
    if (local.panes) store.setItem(KEYS.panes, JSON.stringify(local.panes));
    if (local.chart_type_settings) store.setItem(KEYS.chart_type_settings, JSON.stringify(local.chart_type_settings));
    if (local.rr !== undefined) store.setItem(KEYS.rr, String(local.rr));
    if (local.prefs) store.setItem(KEYS.prefs, JSON.stringify(local.prefs));
    if (local.drawing_styles) store.setItem(KEYS.drawing_styles, JSON.stringify(local.drawing_styles));
    if (local.compare) store.setItem(KEYS.compare, JSON.stringify(local.compare));
    for (const k of ["indicator_favorites", "hidden_indicators", "drawing_favorites"] as const) if (local[k]) store.setItem(KEYS[k], JSON.stringify(local[k]));
    if (local.pine_scripts) store.setItem(KEYS.pine_scripts, JSON.stringify(local.pine_scripts));
    if (local.pine_history) store.setItem(KEYS.pine_history, JSON.stringify(local.pine_history));
    if (local.pine_strategy) store.setItem(KEYS.backtest, JSON.stringify({ ...record(read(store, KEYS.backtest)), ...local.pine_strategy }));
    if (local.chart_grid) store.setItem(KEYS.chart_grid, JSON.stringify(local.chart_grid));
    if (local.chart_layouts) store.setItem(KEYS.chart_layouts, JSON.stringify(local.chart_layouts));
    if (local.screen_options) store.setItem(KEYS.screen_options, JSON.stringify(local.screen_options));
    if (local.heatmap_prefs) store.setItem(KEYS.heatmap_prefs, JSON.stringify(local.heatmap_prefs));
    if (local.backtest_runs) store.setItem(KEYS.backtest_runs, JSON.stringify(local.backtest_runs));
    if (local.strategies) store.setItem(KEYS.strategies, JSON.stringify(local.strategies));
    if (local.heatmaps) store.setItem(KEYS.heatmaps, JSON.stringify(local.heatmaps));
    if (local.pattern_markers) store.setItem(KEYS.pattern_markers, JSON.stringify(local.pattern_markers));
    if (local.magnet !== undefined) store.setItem(KEYS.magnet, local.magnet ? "1" : "0");
    if (local.hide_drawings !== undefined) store.setItem(KEYS.hide_drawings, local.hide_drawings ? "1" : "0");
    if (local.technicals_settings_open !== undefined) store.setItem(KEYS.technicals_settings_open, local.technicals_settings_open ? "1" : "0");
    if (local.technicals_signals_open !== undefined) store.setItem(KEYS.technicals_signals_open, local.technicals_signals_open ? "1" : "0");
  } catch { /* storage unavailable */ }
}

export function withLocal(text: string, store: Store): string {
  return JSON.stringify({ ...JSON.parse(text), local: collectLocal(store) }, null, 2);
}
