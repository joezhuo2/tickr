import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import type { ChartMode, ChartScale, ChartTimeZone, Dots, Keybinds, Palette, RefreshMode, TextSize, Theme } from "../../lib/types";
import { applyCustom, applyDisplay, loadCustom } from "../../lib/ui/display";
import type { Workspace } from "./workspace.svelte";

export function createSettings(app: Workspace) {
  let theme = $state<Theme>("system");
  let textSize = $state<TextSize>(100);
  let palette = $state<Palette>("standard");
  let displayKey = $state(0);
  let custom = $state(loadCustom());
  function applyLook() {
    applyDisplay(document.documentElement, theme, palette);
    applyCustom(document.documentElement, custom);
    void textSize;
    untrack(() => displayKey++);
  }

  let mode = $state<ChartMode>("line");
  let refreshMode = $state<RefreshMode>("balanced");
  let scale = $state<ChartScale>("linear");
  let chartExtended = $state(true);
  let chartOvernight = $state(false);
  let shadeSessions = $state(true);
  let chartTimeZone = $state<ChartTimeZone>("exchange");
  let hotkey = $state("");
  let defaultHotkey = $state("");
  let hotkeyError = $state<string | null>(null);
  let keybinds = $state<Keybinds>() as Keybinds;
  let dots = $state<Dots>() as Dots;

  function setScale(s: ChartScale) {
    scale = s;
    if (app.win.persist) invoke("set_chart_scale", { scale: s }).catch(console.warn);
  }

  function saveChartExtended(enabled: boolean) {
    if (enabled === chartExtended) return;
    if (app.nav.range === "1d") app.replay.exit();
    chartExtended = enabled;
    invoke("set_chart_extended_hours", { enabled }).catch(console.warn);
    if (app.nav.range === "1d") app.chart.load(true);
  }

  function saveChartOvernight(enabled: boolean) {
    if (app.nav.range === "1d") app.replay.exit();
    chartOvernight = enabled;
    invoke("set_chart_overnight", { enabled }).catch(console.warn);
    if (app.nav.range === "1d") app.chart.load(true);
  }

  function saveShadeSessions(enabled: boolean) {
    shadeSessions = enabled;
    invoke("set_chart_shade_sessions", { enabled }).catch(console.warn);
  }

  function saveChartTimeZone(zone: ChartTimeZone) {
    chartTimeZone = zone;
    invoke("set_chart_time_zone", { zone }).catch(console.warn);
  }

  function setMode(m: ChartMode) {
    mode = m;
    if (app.win.persist) invoke("set_chart_mode", { mode: m }).catch(console.warn);
  }

  return {
    get theme() { return theme; },
    set theme(next) { theme = next; },
    get textSize() { return textSize; },
    set textSize(next) { textSize = next; },
    get palette() { return palette; },
    set palette(next) { palette = next; },
    get displayKey() { return displayKey; },
    get custom() { return custom; },
    set custom(next) { custom = next; },
    get mode() { return mode; },
    set mode(next) { mode = next; },
    get refreshMode() { return refreshMode; },
    set refreshMode(next) { refreshMode = next; },
    get scale() { return scale; },
    set scale(next) { scale = next; },
    get extended() { return chartExtended; },
    set extended(next) { chartExtended = next; },
    get overnight() { return chartOvernight; },
    set overnight(next) { chartOvernight = next; },
    get shadeSessions() { return shadeSessions; },
    set shadeSessions(next) { shadeSessions = next; },
    get timeZone() { return chartTimeZone; },
    set timeZone(next) { chartTimeZone = next; },
    get hotkey() { return hotkey; },
    set hotkey(next) { hotkey = next; },
    get defaultHotkey() { return defaultHotkey; },
    set defaultHotkey(next) { defaultHotkey = next; },
    get hotkeyError() { return hotkeyError; },
    set hotkeyError(next) { hotkeyError = next; },
    get keybinds() { return keybinds; },
    set keybinds(next) { keybinds = next; },
    get dots() { return dots; },
    set dots(next) { dots = next; },
    setScale,
    setMode,
    saveExtended: saveChartExtended,
    saveOvernight: saveChartOvernight,
    saveShadeSessions,
    saveTimeZone: saveChartTimeZone,
    applyLook,
  };
}
