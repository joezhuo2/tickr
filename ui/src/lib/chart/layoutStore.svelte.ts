import { LAYOUTS_KEY, loadLayouts, storeLayouts, type NamedLayout } from "./layouts";
import { local } from "../ui/storage";

export const chartLayouts = $state<{ list: NamedLayout[] }>({ list: loadLayouts(local) });

addEventListener("storage", (e) => {
  if (e.key === LAYOUTS_KEY) chartLayouts.list = loadLayouts(local);
});

export function setChartLayouts(list: NamedLayout[]): boolean {
  const stored = storeLayouts(local, list);
  if (stored) chartLayouts.list = list;
  return stored;
}
