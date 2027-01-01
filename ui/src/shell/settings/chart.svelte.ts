import { isZone } from "../../lib/session";
import { setPref } from "../../lib/ui/prefsStore.svelte";
import { CHART_GROUPS, type ChartGroup } from "../../lib/ui/settingsSearch";
import type { Workspace } from "../state/workspace.svelte";

export function createChart(app: Workspace) {
  let chartGroup = $state<ChartGroup>(CHART_GROUPS[0].id);
  let zoneOther = $state(false);
  let zoneError = $state(false);
  function pickZone(value: string) {
    zoneOther = value === "other";
    zoneError = false;
    if (value === "exchange" || value === "local") {
      setPref("axis_zone", "");
      app.settings.saveTimeZone(value);
    } else if (value === "UTC") setPref("axis_zone", "UTC");
  }
  function typeZone(value: string) {
    const z = value.trim();
    zoneError = !!z && !isZone(z);
    if (z && !zoneError) setPref("axis_zone", z);
  }

  return {
    get group() { return chartGroup; },
    set group(next) { chartGroup = next; },
    get zoneOther() { return zoneOther; },
    get zoneError() { return zoneError; },
    pickZone,
    typeZone,
  };
}
