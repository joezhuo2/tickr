<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { tick } from "svelte";
  import AlertsOverlay from "../alerts/AlertsOverlay.svelte";
  import BacktestOverlay from "../backtest/BacktestOverlay.svelte";
  import Indicators from "../chart/Indicators.svelte";
  import { clockFor } from "../lib/options/strategy";
  import { pineEditor } from "../lib/pine/pineStore.svelte";
  import { indicatorsPanel } from "../lib/studies/indicatorStore.svelte";
  import { keyTip } from "../lib/ui/keybinds";
  import { changelog } from "../lib/ui/whatsNew.svelte";
  import PineEditor from "../pine/PineEditor.svelte";
  import Changelog from "./Changelog.svelte";
  import CommandSearch from "./CommandSearch.svelte";
  import Settings from "./Settings.svelte";
  import ShortcutSheet from "./ShortcutSheet.svelte";
  import Tour from "./Tour.svelte";
  import WhatsNew from "./WhatsNew.svelte";
  import UndoFuse from "../ui/UndoFuse.svelte";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();
</script>

{#if app.panels.shortcutsOpen}<ShortcutSheet keybinds={app.settings.keybinds} onclose={() => (app.panels.shortcutsOpen = false)} />{/if}
{#if app.panels.settingsOpen}
  <Settings bind:custom={app.settings.custom} bind:theme={app.settings.theme} bind:textSize={app.settings.textSize} bind:palette={app.settings.palette} bind:refreshMode={app.settings.refreshMode} extended={app.settings.extended} shade={app.settings.shadeSessions} timeZone={app.settings.timeZone} onextended={app.settings.saveExtended} onshade={app.settings.saveShadeSessions} ontimezone={app.settings.saveTimeZone} bind:hotkey={app.settings.hotkey} bind:error={app.settings.hotkeyError} defaultHotkey={app.settings.defaultHotkey} bind:keybinds={app.settings.keybinds} bind:dots={app.settings.dots} jump={app.panels.settingsJump} ontour={() => { app.panels.settingsOpen = false; app.panels.settingsJump = null; app.panels.tourOpen = true; }} onclose={() => { app.panels.settingsOpen = false; app.panels.settingsJump = null; }} />
{/if}
{#if changelog.open}
  <Changelog version={changelog.version} onclose={() => (changelog.open = false)} />
{/if}
{#if app.panels.alertsOpen}
  <AlertsOverlay symbol={app.nav.symbol} quote={app.quote.current} alerts={app.watch.alerts} groups={app.watch.groups} closeTitle={keyTip("Close alerts", app.settings.keybinds.alerts)} onclose={() => (app.panels.alertsOpen = false)} blocked={app.nav.econ ? `Price alerts need live market data; ${app.nav.symbol} is an economic series.` : app.nav.csv ? `Price alerts need live data; ${app.nav.symbol} is an imported CSV.` : app.nav.pair ? `Price alerts need one real symbol; ${app.nav.symbol} is a spread or ratio.` : null} onchange={(next) => (app.watch.alerts = next)} onopen={(s) => { app.panels.alertsOpen = false; app.nav.openWatched(s); }} interval={app.chart.data?.interval ?? ""} drawings={app.drawings.saved[app.nav.symbol.toUpperCase()] ?? []} onnote={(id) => { app.panels.alertsOpen = false; app.panels.view = "chart"; void tick().then(() => app.panels.chartView?.showNote(id)); }} />
{/if}
<BacktestOverlay open={app.backtest.open} closeTitle={keyTip("Close backtest", app.settings.keybinds.backtest)} onclose={() => (app.backtest.open = false)} report={app.backtest.report} candles={app.backtest.candles} busy={app.backtest.busy || app.backtest.running || app.backtest.lowerBusy} running={app.backtest.running} error={app.backtest.out.error ?? app.backtest.note} intrabar={app.backtest.lower?.key === app.backtest.lowerKey ? app.backtest.lower?.data : null} loadIntrabar={app.chart.intrabarFor} unfiltered={app.backtest.out.unfiltered} ctx={app.backtest.pineContext} clock={app.chart.main ? clockFor(app.chart.main.meta) : undefined} currency={app.chart.main?.meta.currency ?? "USD"} when={app.chart.when} symbol={app.chart.main?.meta.symbol ?? app.nav.symbol} watchlist={app.watch.symbols} loadBars={app.backtest.barsFor} onrun={(run) => (app.backtest.run = run)} />
{#if indicatorsPanel.open}
  <Indicators config={app.analysis.indicators ?? null} presets={app.analysis.presets} onsave={app.analysis.saveIndicators} onsavepreset={app.analysis.savePreset} ondeletepreset={app.analysis.deletePreset} onrenamepreset={app.analysis.renamePreset} onclose={() => (indicatorsPanel.open = false)} />
{/if}
{#if pineEditor.open}
  <PineEditor symbol={app.nav.symbol} interval={app.chart.data?.interval ?? ""} chart={app.chart.data} onclose={() => (pineEditor.open = false)} />
{/if}
{#if app.panels.tourOpen}
  <Tour hotkey={app.settings.hotkey} onclose={() => { app.panels.tourOpen = false; invoke("set_tour_seen").catch(console.warn); }} />
{/if}
{#if app.panels.searchOpen}
  <CommandSearch initial={app.panels.searchText} recent={app.nav.recent} current={app.nav.symbol} groups={app.watch.groups.map((g) => g.name)} onrun={app.commands.run} onclose={() => (app.panels.searchOpen = false)} />
{/if}
<UndoFuse entry={app.commands.undoEntry} ondone={() => (app.commands.undoEntry = null)} />
<WhatsNew />
