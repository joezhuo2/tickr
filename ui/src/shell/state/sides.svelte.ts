import { untrack } from "svelte";
import { MediaQuery } from "svelte/reactivity";
import { shownSides, type Side } from "../../lib/ui/sidePanels";
import { store, stored } from "../../lib/ui/storage";
import { showWeb } from "../../lib/ui/webTabs.svelte";
import type { Workspace } from "./workspace.svelte";

const DOCKABLE = new Set(["technicals", "watchlist", "analysts", "earnings", "stats", "market", "events", "options", "ownership", "news", "portfolio", "order_book"]);
const DOCK_MIN = 280;
const LEFT_MIN = 180;
const LEFT_MAX = 420;

export function createSides(app: Workspace) {
  let dockWidth = $state(Math.max(DOCK_MIN, Number(stored("tickr.dockWidth")) || 440));
  const docked = $derived(DOCKABLE.has(app.panels.view));
  let watchOn = $state(stored("tickr.watchRail") !== "0");
  const watchShown = $derived(watchOn && !app.practice.exercise && app.panels.view !== "watchlist");
  let lastSide = $state<Side>("watch");

  function setWatchRail(on: boolean) {
    watchOn = on;
    if (on) lastSide = "watch";
    store("tickr.watchRail", on ? "1" : "0");
  }

  function toggleWatchRail() {
    if (app.panels.view === "watchlist") {
      app.panels.view = "chart";
      setWatchRail(true);
    } else setWatchRail(!watchOn || (watchShown && !sides.watch));
  }

  function setDockWidth(w: number) {
    dockWidth = Math.round(Math.max(DOCK_MIN, Math.min(w, window.innerWidth * 0.7)));
    store("tickr.dockWidth", String(dockWidth));
  }
  let leftOn = $state(stored("tickr.left") !== "0");
  let leftWidth = $state(Math.min(LEFT_MAX, Math.max(LEFT_MIN, Number(stored("tickr.leftWidth")) || 230)));
  const crowded = new MediaQuery("max-width: 861px");
  const crowdedDocked = new MediaQuery("max-width: 1152px");
  const sides = $derived(shownSides(leftOn, watchShown, (docked ? crowdedDocked : crowded).current, lastSide));
  let dockBox = $state(0);
  function hideWeb() {
    void app.panels.view;
    untrack(() => {
      if (docked && dockBox < 651) showWeb(null);
    });
  }

  function toggleLeft() {
    if (leftOn && !sides.left) {
      lastSide = "left";
      return;
    }
    leftOn = !leftOn;
    if (leftOn) lastSide = "left";
    store("tickr.left", leftOn ? "1" : "0");
  }

  function setLeftWidth(w: number) {
    leftWidth = Math.round(Math.max(LEFT_MIN, Math.min(w, LEFT_MAX, window.innerWidth * 0.5)));
    store("tickr.leftWidth", String(leftWidth));
  }

  return {
    get dockWidth() { return dockWidth; },
    get docked() { return docked; },
    setWatchRail,
    toggleWatchRail,
    setDockWidth,
    get leftWidth() { return leftWidth; },
    get shown() { return sides; },
    get dockBox() { return dockBox; },
    set dockBox(next) { dockBox = next; },
    toggleLeft,
    setLeftWidth,
    hideWeb,
  };
}
