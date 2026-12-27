import { LAYOUTS_KEY, loadLayouts, storeLayouts, type NamedLayout } from "./layouts";

export const chartLayouts = $state<{ list: NamedLayout[] }>({ list: loadLayouts(localStorage) });

addEventListener("storage", (e) => {
  if (e.key === LAYOUTS_KEY) chartLayouts.list = loadLayouts(localStorage);
});

export function setChartLayouts(list: NamedLayout[]): boolean {
  const stored = storeLayouts(localStorage, list);
  if (stored) chartLayouts.list = list;
  return stored;
}
