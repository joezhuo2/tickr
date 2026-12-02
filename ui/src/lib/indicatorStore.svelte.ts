import { cleanIds, flipId } from "./indicatorCatalog";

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

/** Opens the Indicators overlay; `focus` (a study instance key) shows only that instance's settings. */
export function openIndicators(select: string | null = null, focus: string | null = null) {
  Object.assign(indicatorsPanel, { open: true, select, focus });
}
