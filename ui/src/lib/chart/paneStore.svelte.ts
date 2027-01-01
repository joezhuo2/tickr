import { cleanPanes, type PaneState } from "./panes";
import { perWindow } from "./windowStore";

const KEY = "tickr.panes";

export const panes = $state(cleanPanes(perWindow.load(KEY)));

export function setPanes(next: PaneState) {
  panes.groups = next.groups;
  panes.left = next.left;
  panes.heights = next.heights;
  perWindow.save(KEY, panes);
}
