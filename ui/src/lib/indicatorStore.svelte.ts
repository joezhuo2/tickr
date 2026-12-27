import { cleanIds, flipId } from "./indicatorCatalog";
import { cleanChartStyles, type ChartStyleMap } from "./chartPatternStyles";
import { cleanMarkers, type MarkerMap } from "./patternMarkers";

const FAVORITES_KEY = "tickr.indicatorFavorites";
const HIDDEN_KEY = "tickr.hiddenIndicators";

function read(key: string): string[] {
  try { return cleanIds(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { return []; }
}

function write(key: string, list: string[]) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

export const indicatorPrefs = $state({ favorites: read(FAVORITES_KEY), hidden: read(HIDDEN_KEY) });

export const indicatorsPanel = $state<{ open: boolean; select: string | null; focus: string | null }>({ open: false, select: null, focus: null });

export function toggleFavorite(id: string) {
  indicatorPrefs.favorites = flipId(indicatorPrefs.favorites, id);
  write(FAVORITES_KEY, indicatorPrefs.favorites);
}

export function setHidden(key: string, hidden: boolean) {
  if (indicatorPrefs.hidden.includes(key) === hidden) return;
  indicatorPrefs.hidden = flipId(indicatorPrefs.hidden, key, hidden);
  write(HIDDEN_KEY, indicatorPrefs.hidden);
}

export const isHidden = (key: string) => indicatorPrefs.hidden.includes(key);

export const MARKERS_KEY = "tickr.patternMarkers";

function readMarkers(): MarkerMap {
  try { return cleanMarkers(JSON.parse(localStorage.getItem(MARKERS_KEY) ?? "{}")); } catch { return {}; }
}

export const patternMarkers = $state<{ map: MarkerMap }>({ map: readMarkers() });

export function setPatternMarkers(map: MarkerMap) {
  patternMarkers.map = cleanMarkers(map);
  try { localStorage.setItem(MARKERS_KEY, JSON.stringify(patternMarkers.map)); } catch { /* storage unavailable */ }
}

export const CHART_STYLES_KEY = "tickr.chartPatternStyles";

function readChartStyles(): ChartStyleMap {
  try { return cleanChartStyles(JSON.parse(localStorage.getItem(CHART_STYLES_KEY) ?? "{}")); } catch { return {}; }
}

export const chartPatternStyles = $state<{ map: ChartStyleMap }>({ map: readChartStyles() });

export function setChartPatternStyles(map: ChartStyleMap) {
  chartPatternStyles.map = cleanChartStyles(map);
  try { localStorage.setItem(CHART_STYLES_KEY, JSON.stringify(chartPatternStyles.map)); } catch { /* storage unavailable */ }
}

addEventListener("storage", (e) => {
  if (e.key === FAVORITES_KEY) indicatorPrefs.favorites = read(FAVORITES_KEY);
  else if (e.key === HIDDEN_KEY) indicatorPrefs.hidden = read(HIDDEN_KEY);
  else if (e.key === MARKERS_KEY) patternMarkers.map = readMarkers();
  else if (e.key === CHART_STYLES_KEY) chartPatternStyles.map = readChartStyles();
});

/** Opens the Indicators overlay; `focus` (a study instance key) shows only that instance's settings. */
export function openIndicators(select: string | null = null, focus: string | null = null) {
  Object.assign(indicatorsPanel, { open: true, select, focus });
}
