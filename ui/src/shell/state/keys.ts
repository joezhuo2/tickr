import { tick } from "svelte";
import { nextMode } from "../../lib/chart/charttypes";
import { goBack, goForward, previous } from "../../lib/chart/history";
import * as Replay from "../../lib/paper/replay";
import { pineEditor } from "../../lib/pine/pineStore.svelte";
import { toggleOverlay } from "../../lib/studies/indicators";
import { indicatorsPanel, openIndicators } from "../../lib/studies/indicatorStore.svelte";
import { nextInterval, RANGES } from "../../lib/types";
import { actionFor, bindKey, isChartHotkey, latinKey, moreToolFor, nextGroupTab, overlayFor, practiceAllows, replayAllows, typesToSearch } from "../../lib/ui/keybinds";
import { openedByKey } from "../../lib/ui/motion";
import { changelog } from "../../lib/ui/whatsNew.svelte";
import { CHART_VIEWS } from "./panels.svelte";
import type { Workspace } from "./workspace.svelte";

export function createKeys(app: Workspace) {
  async function onKey(e: KeyboardEvent) {
    if (!app.startup.ready || app.panels.settingsOpen || app.panels.tourOpen || app.panels.shortcutsOpen || pineEditor.open || indicatorsPanel.open || changelog.open) return;
    const typing = e.target instanceof Element && !!e.target.closest("input, textarea, select, [contenteditable]");
    // The chart marks Esc handled when it only clears its crosshair, so zen checks before defaultPrevented.
    if (app.panels.zen && e.key === "Escape" && !app.panels.searchOpen && !app.panels.alertsOpen && !app.backtest.open && !typing && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      app.panels.setZen(false);
      return;
    }
    if (e.defaultPrevented) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && latinKey(e) === "k") {
      e.preventDefault();
      if (!e.repeat && !app.practice.exercise) app.panels.searchOpen = !app.panels.searchOpen;
      return;
    }
    if (app.panels.searchOpen) return;
    if (app.panels.alertsOpen && e.key === "Escape") {
      e.preventDefault();
      app.panels.alertsOpen = false;
      return;
    }
    if (app.backtest.open && e.key === "Escape") {
      e.preventDefault();
      app.backtest.open = false;
      return;
    }
    if (typing) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      if (!e.repeat) app.nav.go(e.key === "ArrowLeft" ? goBack : goForward);
      return;
    }
    if (app.replay.state && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (e.key === " ") {
        if (e.target instanceof Element && e.target.closest("button, a")) return;
        e.preventDefault();
        if (!e.repeat) app.replay.update(Replay.toggle);
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.key === "ArrowRight") app.replay.update(Replay.step);
        else if (!app.practice.exercise) app.replay.update(Replay.stepBack);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (!e.repeat) app.replay.exit();
        return;
      }
    }
    if (app.practice.open && !app.replay.state && e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      app.practice.cancel();
      return;
    }
    const key = bindKey(e);
    const action = key && (actionFor(app.settings.keybinds, key) ?? actionFor(app.settings.keybinds, latinKey(e)));
    if ((app.panels.alertsOpen && action !== "alerts") || (app.backtest.open && action !== "backtest")) return;
    if (!action && !app.practice.exercise && !e.repeat && CHART_VIEWS.includes(app.panels.view) && typesToSearch(app.settings.keybinds, e)) {
      e.preventDefault();
      app.panels.searchText = e.key;
      openedByKey();
      app.panels.searchOpen = true;
      await tick();
      app.panels.searchText = "";
      return;
    }
    if (!action || (app.practice.exercise ? !practiceAllows(action) : app.replay.state && !replayAllows(action))) return;
    e.preventDefault();
    if (isChartHotkey(action)) {
      if (!e.repeat) (await app.panels.showChart())?.hotkey(action);
      return;
    }
    switch (action) {
      case "chart_replay":
        if (!e.repeat) app.replay.toggle();
        break;
      case "practice":
        if (!e.repeat) app.practice.toggle();
        break;
      case "settings":
        if (!e.repeat) {
          openedByKey();
          app.panels.settingsOpen = true;
        }
        break;
      case "side_panel":
        if (!e.repeat) app.sides.toggleLeft();
        break;
      case "toggle_watchlist":
        if (!e.repeat) app.sides.toggleWatchRail();
        break;
      case "next_group":
        if (!e.repeat) {
          if (app.panels.view !== "watchlist") app.sides.setWatchRail(true);
          app.watch.groupTab = nextGroupTab(app.watch.groups.map((g) => g.name), app.watch.groupTab);
        }
        break;
      case "chart_mode":
        app.settings.setMode(nextMode(app.settings.mode, !app.chart.footOff));
        break;
      case "chart_scale":
        app.settings.setScale(app.settings.scale === "linear" ? "log" : app.settings.scale === "log" ? "percent" : app.settings.scale === "percent" ? "indexed" : "linear");
        break;
      case "chart_interval":
        app.nav.changeInterval(nextInterval(app.nav.range, app.nav.interval, app.nav.recentIntervals));
        break;
      case "chart_split":
        if (!e.repeat) app.layout.toggleSplit();
        break;
      case "new_window":
        if (!e.repeat) app.win.open();
        break;
      default:
        if (!moreToolFor(action)) break;
      case "draw_level":
      case "draw_trend":
      case "draw_text":
      case "draw_ruler":
      case "draw_rect":
      case "draw_ray":
      case "draw_fib":
      case "draw_position":
      case "draw_avwap":
      case "draw_note":
      case "draw_pen": {
        if (e.repeat) break;
        if (app.panels.view !== "chart" && app.panels.view !== "technicals" && app.panels.view !== "paper" && app.panels.view !== "backtest") app.panels.view = "chart";
        await tick();
        const tools = { draw_level: "hline", draw_trend: "trend", draw_text: "text", draw_ruler: "ruler", draw_pen: "pen", draw_rect: "rect", draw_ray: "ray", draw_fib: "fib", draw_position: "position", draw_avwap: "avwap", draw_note: "note" } as const;
        app.panels.chartView?.drawTool(action in tools ? tools[action as keyof typeof tools] : moreToolFor(action)!);
        break;
      }
      case "refresh":
        app.refresh.run();
        break;
      case "range":
        app.nav.setRange(RANGES[(RANGES.findIndex((r) => r.id === app.nav.range) + 1) % RANGES.length].id);
        break;
      case "technicals":
      case "analysts":
      case "earnings":
        app.panels.view = app.panels.view === action ? "chart" : action;
        break;
      case "alerts":
        if (!e.repeat) app.panels.alertsOpen = !app.panels.alertsOpen;
        break;
      case "paper":
        if (!e.repeat) app.panels.view = app.panels.view === "paper" ? "chart" : "paper";
        break;
      case "toggle_opening_range":
      case "toggle_levels":
      case "toggle_volume_ma":
      case "toggle_volume_profile": {
        const overlay = overlayFor(action);
        if (!e.repeat && overlay && app.analysis.indicators && app.analysis.overlays) app.analysis.saveIndicators(toggleOverlay(app.analysis.indicators, overlay, !app.analysis.overlays[overlay])).catch(console.warn);
        break;
      }
      case "backtest":
        if (!e.repeat) app.backtest.open = !app.backtest.open;
        break;
      case "market":
        if (!e.repeat) app.panels.toggleMarket();
        break;
      case "events":
        if (!e.repeat) app.panels.toggleEvents();
        break;
      case "options":
        if (!e.repeat) app.panels.toggleOptions();
        break;
      case "options_side":
        if (!e.repeat && app.panels.view === "options" && app.info.options) app.info.optionsSide = app.info.optionsSide === "calls" ? "puts" : app.info.optionsSide === "puts" ? "both" : "calls";
        break;
      case "options_expiry":
        if (app.panels.view === "options" && app.info.options?.expiry != null && app.info.options.expirations.length) {
          const i = app.info.options.expirations.indexOf(app.info.options.expiry);
          app.info.loadOptions(app.info.options.expirations[(i + 1) % app.info.options.expirations.length]);
        }
        break;
      case "add_watchlist":
        if (!e.repeat && app.nav.symbol && !app.watch.symbols.includes(app.nav.symbol)) app.watch.toggleStar();
        break;
      case "news":
        if (!e.repeat) app.panels.toggleNews();
        break;
      case "analyze":
        if (!e.repeat && ["technicals", "chart", "paper", "backtest"].includes(app.panels.view) && !app.analysis.analyzing) app.analysis.run();
        break;
      case "watchlist": {
        const next = app.watch.symbols[(app.watch.symbols.indexOf(app.nav.symbol) + 1) % app.watch.symbols.length];
        if (next && next !== app.nav.symbol) void app.nav.open(next);
        break;
      }
      case "search":
        if (!e.repeat) {
          openedByKey();
          app.panels.searchOpen = true;
        }
        break;
      case "zen_mode":
        if (!e.repeat) app.panels.setZen(!app.panels.zen);
        break;
      case "shortcuts":
        if (!e.repeat) {
          openedByKey();
          app.panels.shortcutsOpen = true;
        }
        break;
      case "indicators":
        if (!e.repeat) openIndicators();
        break;
      case "previous_symbol":
        if (!e.repeat) app.nav.go(previous);
        break;
      case "extended_hours":
        if (!e.repeat) app.settings.saveExtended(!app.settings.extended);
        break;
      case "layouts":
        if (!e.repeat) app.panels.toolbar?.showLayouts();
        break;
      case "chart_sync":
        if (!e.repeat && app.layout.current.split) app.layout.save({ sync_range: !app.layout.current.sync_range });
        break;
      case "stats":
      case "ownership":
      case "screener":
      case "portfolio":
      case "order_book":
      case "dashboard":
        if (e.repeat) break;
        if (app.panels.view === action) app.panels.view = "chart";
        else void app.panels.open(action);
        break;
    }
  }

  return {
    onKey,
  };
}
