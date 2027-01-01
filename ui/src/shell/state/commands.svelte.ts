import { invoke } from "@tauri-apps/api/core";
import { tick } from "svelte";
import { addedAlert } from "../../lib/alerts/alerts";
import { addChartAlert, chartAlerts, setChartAlerts } from "../../lib/alerts/chartAlertStore.svelte";
import { isCombo } from "../../lib/chart/combo";
import { addCompare, compare, removeCompare } from "../../lib/chart/compareStore.svelte";
import { isCsvSymbol, needsLive } from "../../lib/chart/csvSymbol";
import { isEconSymbol } from "../../lib/market/econSeries";
import { sameAccount } from "../../lib/paper/accountSync";
import { toggleOverlay } from "../../lib/studies/indicators";
import { openIndicators } from "../../lib/studies/indicatorStore.svelte";
import { studies, toggleStudy } from "../../lib/studies/studyStore.svelte";
import type { PriceAlert } from "../../lib/types";
import type { Command } from "../../lib/ui/command";
import { prefs } from "../../lib/ui/prefsStore.svelte";
import { openWeb } from "../../lib/ui/webTabs.svelte";
import { whatsNew } from "../../lib/ui/whatsNew.svelte";
import type { UndoEntry } from "../../ui/UndoFuse.svelte";
import type { Workspace } from "./workspace.svelte";

export function createCommands(app: Workspace) {
  let undoEntry = $state<UndoEntry | null>(null);
  let undoSeq = 0;

  async function execute(c: Command): Promise<string | (() => unknown) | null> {
    switch (c.kind) {
      case "open":
      case "chart": {
        const before = { symbol: app.nav.symbol, range: app.nav.range, interval: app.nav.interval };
        if (c.kind === "open" && c.symbol !== app.nav.symbol) {
          const error = await app.nav.pick(c.symbol);
          if (error) return error;
        }
        if (c.range) app.nav.setRange(c.range);
        if (c.interval) app.nav.changeInterval(c.interval);
        return app.nav.symbol === before.symbol && app.nav.range === before.range && app.nav.interval === before.interval ? null : () => app.nav.restore(before);
      }
      case "alert": {
        if (needsLive(c.symbol, "Price alerts need")) return needsLive(c.symbol, "Price alerts need");
        const before = app.watch.alerts;
        try {
          app.watch.alerts = await invoke<PriceAlert[]>("add_alert", { symbol: c.symbol, kind: c.alert, direction: c.direction, level: c.level, recurring: false, cooldownMins: 15, regularOnly: false });
        } catch (e) {
          return String(e);
        }
        const added = addedAlert(before, app.watch.alerts);
        return added ? async () => (app.watch.alerts = await invoke<PriceAlert[]>("delete_alert", { id: added.id })) : null;
      }
      case "chart_alert": {
        if (needsLive(c.symbol, "Indicator alerts need")) return needsLive(c.symbol, "Indicator alerts need");
        const r = addChartAlert(c.symbol, app.chart.data?.interval ?? "", c.expr, c.expr, null);
        if ("error" in r) return r.error;
        return () => setChartAlerts(chartAlerts.list.filter((a) => a.id !== r.id));
      }
      case "panel":
        return app.panels.open(c.panel);
      case "settings":
        app.panels.settingsJump = c.entry;
        app.panels.settingsOpen = true;
        return null;
      case "action":
        if (c.action === "tour") app.panels.tourOpen = true;
        else if (c.action === "shortcuts") app.panels.shortcutsOpen = true;
        else if (c.action === "why_moving") {
          const blocked = await app.panels.open("news");
          if (blocked) return blocked;
          app.news.scope = "symbol";
          app.news.whyAsk++;
        }
        else if (c.action === "toggle_overview") app.sides.toggleLeft();
        else if (c.action === "refresh") void app.refresh.run();
        else if (app.practice.exercise) return "Exit practice first";
        else if (c.action === "practice") {
          if (!app.practice.open) app.practice.toggle();
        } else if (c.action === "second_chart") app.layout.toggleSplit();
        else if (c.action === "layouts") app.panels.toolbar?.showLayouts();
        else if (c.action === "new_window") {
          if (app.replay.state) return "Exit bar replay first";
          app.win.open();
        } else if (c.action === "analyze") {
          await app.panels.showChart();
          if (!app.analysis.analyzing) void app.analysis.run();
        } else if (c.action === "zen") app.panels.setZen(!app.panels.zen);
        else if (c.action === "indicators") openIndicators();
        else if (c.action === "export_ics") {
          const blocked = await app.panels.open("events");
          if (blocked) return blocked;
          await tick();
          return app.panels.eventsView?.exportIcs() ?? "Open Events first";
        }
        else if (c.action === "whats_new") whatsNew.open = true;
        else if (c.action === "changelog") app.panels.openChangelog();
        else if (c.action === "save_image") {
          const shown = await app.panels.showChart();
          if (!shown?.saveImage()) return "Load a chart first";
        }
        return null;
      case "replay":
        if (app.practice.exercise) return "Exit practice first";
        if (!app.replay.state) {
          if (!app.replay.canStart) return "Bar replay needs more candles";
          app.replay.enter();
        }
        if (c.date) app.replay.restart(c.date);
        return null;
      case "layout": {
        if (app.practice.exercise) return "Exit practice first";
        const before = app.layout.captureSetup();
        const error = c.save ? (app.layout.layoutsView?.save(c.name) ?? "Layouts are not available") : await (app.layout.layoutsView?.load(c.name) ?? "Layouts are not available");
        return error ?? (c.save ? null : () => app.layout.applySetup(before));
      }
      case "mode": {
        const before = app.settings.mode;
        if (before === c.mode) return null;
        if (c.mode === "footprint" && app.chart.footOff) return `Footprint: ${app.chart.footOff}`;
        app.settings.setMode(c.mode);
        return () => app.settings.setMode(before);
      }
      case "scale": {
        const before = app.settings.scale;
        if (before === c.scale) return null;
        app.settings.setScale(c.scale);
        return () => app.settings.setScale(before);
      }
      case "goto": {
        const shown = await app.panels.showChart();
        if (!shown) return "Load a chart first";
        shown.goTo(c.date);
        return null;
      }
      case "compare": {
        const before = [...compare.symbols];
        const beforeScale = app.settings.scale;
        if (c.on && c.symbol) {
          if (!before.includes(c.symbol) && before.length >= prefs.compare_max) return `Compare up to ${prefs.compare_max} symbols`;
          addCompare(c.symbol);
          if (app.settings.scale !== "percent") app.settings.setScale("percent");
        } else if (c.symbol) removeCompare(c.symbol);
        else before.forEach(removeCompare);
        return () => { before.forEach(addCompare); compare.symbols.filter((s) => !before.includes(s)).forEach(removeCompare); app.settings.setScale(beforeScale); };
      }
      case "extended": {
        const before = app.settings.extended;
        if (before === c.on) return null;
        app.settings.saveExtended(c.on);
        return () => app.settings.saveExtended(before);
      }
      case "watch": {
        if (c.on && isCsvSymbol(c.symbol)) return "The watchlist needs live data, not an imported CSV";
        if (c.on && isEconSymbol(c.symbol)) return "The watchlist needs live market data, not an economic series";
        if (c.on && isCombo(c.symbol)) return "The watchlist needs real symbols, not a spread or ratio";
        if (app.watch.symbols.includes(c.symbol) === c.on) return null;
        const undo = app.watch.snapshot();
        await app.watch.save(c.on ? [...app.watch.symbols, c.symbol] : app.watch.symbols.filter((s) => s !== c.symbol));
        return undo;
      }
      case "member": {
        const g = app.watch.groups.find((x) => x.name === c.group);
        if (!g) return `No group named ${c.group}`;
        if (g.symbols.includes(c.symbol) === c.on) return null;
        const undo = app.watch.snapshot();
        if (c.on && !app.watch.symbols.includes(c.symbol)) await app.watch.save([...app.watch.symbols, c.symbol]);
        await app.watch.saveGroups(app.watch.groups.map((x) => (x.name === g.name ? { ...x, symbols: c.on ? [...x.symbols, c.symbol] : x.symbols.filter((s) => s !== c.symbol) } : x)));
        return undo;
      }
      case "group":
        if (app.panels.view !== "watchlist") app.sides.setWatchRail(true);
        app.watch.groupTab = c.group;
        return null;
      case "toggle": {
        const t = c.toggle;
        if (t.type === "study") {
          const was = studies[t.id];
          const on = c.on ?? !was;
          if (on === was) return null;
          toggleStudy(t.id, on);
          return () => toggleStudy(t.id, was);
        }
        if (!app.analysis.indicators || !app.analysis.overlays) return "Indicators are still loading";
        const was = app.analysis.overlays[t.key];
        const on = c.on ?? !was;
        if (on === was) return null;
        try {
          await app.analysis.saveIndicators(toggleOverlay(app.analysis.indicators, t.key, on));
        } catch (e) {
          return String(e);
        }
        return () => app.analysis.indicators && app.analysis.saveIndicators(toggleOverlay(app.analysis.indicators, t.key, was));
      }
      case "draw": {
        const shown = await app.panels.showChart();
        if (!shown) return "Load a chart first";
        shown.drawTool(c.tool);
        return null;
      }
      case "drawings": {
        const shown = await app.panels.showChart();
        if (!shown) return "Load a chart first";
        if (c.op !== "delete") {
          const was = shown.drawingsHidden();
          const on = c.op === "hide";
          if (was === on) return null;
          shown.setDrawingsHidden(on);
          return () => app.panels.chartView?.setDrawingsHidden(was);
        }
        const key = (app.chart.main?.meta.symbol ?? app.nav.symbol).toUpperCase();
        const save = app.replay.state ? app.drawings.saveTemp : app.drawings.save;
        const before = (app.replay.state ? app.drawings.temp : app.drawings.saved)[key] ?? [];
        const kept = before.filter((d) => d.locked);
        if (kept.length === before.length) return "No unlocked drawings on this chart";
        if (!(await save(key, kept))) return "Could not delete the drawings";
        return () => save(key, before);
      }
      case "link":
        openWeb(c.url);
        return null;
      case "order": {
        if (app.practice.exercise) return "Exit practice first";
        if (c.symbol !== app.nav.symbol) return `Open ${c.symbol} first`;
        const before = app.paper.account;
        if (!before) return app.paper.error ?? "The paper account is still loading";
        const side = c.verb === "buy" || c.verb === "cover" ? "buy" : "sell";
        if (!app.paper.order({ symbol: c.symbol, side, qty: c.qty, kind: c.order, price: c.price, bracket: null })) return app.paper.error ?? "Order rejected";
        const inReplay = !!app.replay.state;
        const after = app.paper.account;
        return () => {
          if (!!app.replay.state !== inReplay) return;
          if (sameAccount(app.paper.account, after)) app.paper.setAccount(before);
          else app.refresh.showFailure("The paper account has changed since, so the order was not undone");
        };
      }
    }
  }

  async function runCommand(c: Command, label: string, keepOpen = false): Promise<string | null> {
    const r = await execute(c);
    if (typeof r === "string") return r;
    if (!keepOpen) app.panels.searchOpen = false;
    if (r) undoEntry = { id: ++undoSeq, label, undo: () => Promise.resolve(r()).catch(console.warn) };
    return null;
  }

  return {
    run: runCommand,
    get undoEntry() { return undoEntry; },
    set undoEntry(next) { undoEntry = next; },
  };
}
