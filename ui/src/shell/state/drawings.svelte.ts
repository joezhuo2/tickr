import { invoke } from "@tauri-apps/api/core";
import { chartAlerts, setChartAlerts } from "../../lib/alerts/chartAlertStore.svelte";
import { syncLinked } from "../../lib/alerts/lineAlertLink";
import { pruneGroupTree } from "../../lib/drawing/drawGroupStore.svelte";
import type { Drawing, Init } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

export function createDrawings(app: Workspace) {
  let drawings = $state<Init["drawings"]>({});
  let drawingBusy = $state(false);
  let drawingSeq = 0;
  async function saveDrawings(symbol: string, next: Drawing[]) {
    if (drawingBusy) return false;
    drawingBusy = true;
    drawingSeq++;
    const previous = drawings[symbol] ?? [];
    drawings[symbol] = next;
    try {
      await invoke("set_drawings", { symbol, drawings: next });
      pruneGroupTree(symbol, next);
      return true;
    } catch (error) {
      drawings[symbol] = previous;
      app.refresh.showFailure(`Could not save the drawing: ${error}`);
      return false;
    } finally {
      drawingBusy = false;
      drawingSeq++;
    }
  }
  function syncLinkedAlerts() {
    if (!app.startup.ready) return;
    const next = syncLinked(chartAlerts.list, drawings);
    if (next) setChartAlerts(next);
  }
  let tempDrawings = $state<Record<string, Drawing[]>>({});
  async function saveTempDrawings(symbol: string, next: Drawing[]) {
    tempDrawings[symbol] = next;
    const run = app.practice.runs.find((r) => r.id === app.practice.runId);
    if (run) app.practice.writeRuns("save_practice_run", { run: { ...run, drawings: next } }, "Could not save the run's drawings");
    return true;
  }

  return {
    get saved() { return drawings; },
    set saved(next) { drawings = next; },
    get busy() { return drawingBusy; },
    get seq() { return drawingSeq; },
    save: saveDrawings,
    get temp() { return tempDrawings; },
    set temp(next) { tempDrawings = next; },
    saveTemp: saveTempDrawings,
    syncLinkedAlerts,
  };
}
