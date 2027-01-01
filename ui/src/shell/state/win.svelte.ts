import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isCombo } from "../../lib/chart/combo";
import { frameThrottle, LINK_EVENT } from "../../lib/chart/windowLink";
import { stored } from "../../lib/ui/storage";
import type { Workspace } from "./workspace.svelte";

export function createWin(app: Workspace) {
  // Injected before load, so the first frame already has real content.
  let reloaded = false;
  try {
    reloaded = sessionStorage.getItem("tickr-reload-state") !== null;
    sessionStorage.removeItem("tickr-reload-state");
  } catch { /* storage unavailable */ }
  const boot = reloaded ? null : (window.__TICKR_INIT__ ?? null);
  const chartSymbol = window.__TICKR_CHART__ ?? null;
  const persist = !chartSymbol;
  const chartStart = window.__TICKR_CHART_VIEW__ ?? null;
  const windowId = getCurrentWindow().label;
  let windowHover = $state<number | null>(null);
  let linkSymbol = $state(stored("tickr.linkSymbol") === "1");
  let sentHover: number | null | undefined;
  const sendHover = frameThrottle<number | null>((t) => {
    if (t === sentHover) return;
    sentHover = t;
    emit(LINK_EVENT, { from: windowId, kind: "hover", t }).catch(console.warn);
  });

  function openWindow() {
    if (app.nav.symbol && !isCombo(app.nav.symbol)) invoke("open_chart_window", { symbol: app.nav.symbol }).catch(console.warn);
  }

  function showTitle() {
    if (!persist && app.nav.symbol) getCurrentWindow().setTitle(`tickr · ${app.nav.symbol}`).catch(console.warn);
  }

  function saveView() {
    if (!persist && app.startup.ready && app.nav.symbol) invoke("set_chart_view", { symbol: app.nav.symbol, range: app.nav.range, interval: app.nav.interval }).catch(console.warn);
  }

  return {
    boot,
    chartSymbol,
    persist,
    chartStart,
    id: windowId,
    get hover() { return windowHover; },
    set hover(next) { windowHover = next; },
    get linked() { return linkSymbol; },
    set linked(next) { linkSymbol = next; },
    sendHover,
    open: openWindow,
    showTitle,
    saveView,
  };
}
