import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { tick } from "svelte";
import { startAlertMode } from "../../lib/alerts/alertMode.svelte";
import { chartAlerts, startBackgroundChartAlerts } from "../../lib/alerts/chartAlertStore.svelte";
import { nextOffsetChange } from "../../lib/alerts/quiet";
import { fromLayout, loadGrid } from "../../lib/chart/chartgrid";
import { LINK_EVENT, readLink } from "../../lib/chart/windowLink";
import { localOffset } from "../../lib/freshness";
import { DEFAULT_EVENT_FILTER } from "../../lib/market/calendar";
import * as Practice from "../../lib/paper/practice";
import { baseFor, type DataProvider, type Init, type PriceAlert, type QuoteState, RANGES, type StreamStatus, validInterval } from "../../lib/types";
import { collectLocal } from "../../lib/ui/backupLocal";
import { applyDisplay } from "../../lib/ui/display";
import { importNote } from "../../lib/ui/importNote";
import { stream } from "../../lib/ui/prefsStore.svelte";
import { local } from "../../lib/ui/storage";
import { shouldPoll } from "../../lib/watchlist/ticker";
import { DEFAULT_WATCHLIST_COLUMNS, DEFAULT_WATCHLIST_SORT } from "../../lib/watchlist/watchlistSort";
import type { Workspace } from "./workspace.svelte";

export function createStartup(app: Workspace) {
  let ready = $state(false);

  function apply(init: Init) {
    app.settings.theme = init.theme;
    app.settings.textSize = init.text_size;
    app.settings.palette = init.palette;
    applyDisplay(document.documentElement, app.settings.theme, app.settings.palette);
    app.quote.dataProvider = init.data_provider;
    const own = !app.win.chartSymbol || app.win.chartSymbol === init.symbol;
    app.nav.symbol = app.win.chartSymbol ?? init.symbol;
    const view = app.win.chartStart;
    const start = view && RANGES.some((r) => r.id === view.range) ? view : null;
    app.nav.range = start?.range ?? init.range;
    app.nav.interval = validInterval(app.nav.range, start?.interval ?? init.interval);
    app.drawings.saved = init.drawings ?? {};
    app.settings.mode = init.chart_mode;
    app.settings.refreshMode = init.refresh_mode ?? "balanced";
    chartAlerts.background = init.background_chart_alerts ?? false;
    app.paper.alpaca = init.paper_alpaca ?? false;
    stream.ms = init.stream_ms ?? 250;
    app.settings.scale = init.chart_scale;
    app.settings.extended = init.chart_extended_hours ?? true;
    app.settings.overnight = init.chart_overnight ?? false;
    app.settings.shadeSessions = init.chart_shade_sessions ?? true;
    app.settings.timeZone = init.chart_time_zone ?? "exchange";
    if (init.chart_layout) app.layout.current = app.win.persist ? init.chart_layout : { ...init.chart_layout, split: false };
    app.layout.grid = app.win.persist ? loadGrid(local, app.layout.current) : fromLayout(app.layout.current);
    app.settings.hotkey = init.hotkey;
    app.settings.defaultHotkey = init.default_hotkey;
    app.settings.hotkeyError = init.hotkey_error;
    app.settings.keybinds = init.keybinds;
    app.settings.dots = init.dots;
    app.analysis.indicators = init.indicators;
    app.analysis.presets = init.indicator_presets;
    if (own) app.quote.state = init.quote;
    app.watch.symbols = init.watchlist ?? [];
    app.watch.groups = init.groups ?? [];
    app.watch.sort = init.watchlist_sort ?? DEFAULT_WATCHLIST_SORT;
    app.watch.view = init.watchlist_view ?? "cards";
    app.watch.columns = init.watchlist_columns ?? DEFAULT_WATCHLIST_COLUMNS;
    app.watch.screens = init.screens ?? [];
    app.watch.screenColumns = init.screen_columns ?? [];
    app.market.eventFilter = app.market.savedEventFilter = init.event_filter ?? DEFAULT_EVENT_FILTER;
    app.watch.alerts = init.alerts ?? [];
    app.nav.recent = init.recent_symbols ?? [];
    app.nav.recentIntervals = init.recent_intervals ?? [];
    const logoKnown = own && init.logo_known;
    const analystKnown = own && init.analyst_known;
    if (logoKnown) app.info.logo = init.logo;
    if (analystKnown) app.info.analyst = init.analyst;
    // Shown at once, refreshed by loadChart (at = 0 marks it stale).
    if (own && init.chart && init.chart.interval === (baseFor(app.nav.interval, app.nav.range) ?? init.chart.interval)) app.chart.cache.set(app.chart.key(), { chart: init.chart, at: 0 });
    if (!ready && app.win.persist && init.tour_seen === false) app.panels.tourOpen = true;
    if (!ready && importNote) void tick().then(() => app.refresh.showFailure(importNote));
    ready = true;
    app.chart.load();
    app.practice.restore();
    if (!app.win.persist) void app.quote.poll();
    if (!app.nav.csv) {
      if (!logoKnown) app.info.loadLogo();
      if (!analystKnown) app.info.loadAnalyst();
      app.info.loadEarnings();
      app.info.loadRatingChanges();
      app.info.loadStats();
      app.news.load();
    }
    app.paper.load();
    invoke("practice_runs").then((runs) => (app.practice.runs = Practice.sortRuns(runs)), console.warn);
  }

  function keep<T>(now: T, next: T): T {
    return JSON.stringify(now) === JSON.stringify(next) ? now : next;
  }

  function sharedView() {
    return {
      sort: app.watch.sort,
      view: app.watch.view,
      columns: app.watch.columns,
      screenColumns: app.watch.screenColumns,
      shadeSessions: app.settings.shadeSessions,
      timeZone: app.settings.timeZone,
      extended: app.settings.extended,
      overnight: app.settings.overnight,
    };
  }

  function syncView(init: Init, before: ReturnType<typeof sharedView>) {
    const now = sharedView();
    const pick = <K extends keyof typeof now>(key: K, next: (typeof now)[K]) => (now[key] === before[key] ? keep(now[key], next) : now[key]);
    app.watch.sort = pick("sort", init.watchlist_sort ?? DEFAULT_WATCHLIST_SORT);
    app.watch.view = pick("view", init.watchlist_view ?? "cards");
    app.watch.columns = pick("columns", init.watchlist_columns ?? DEFAULT_WATCHLIST_COLUMNS);
    app.watch.screenColumns = pick("screenColumns", init.screen_columns ?? []);
    app.settings.shadeSessions = pick("shadeSessions", init.chart_shade_sessions ?? true);
    app.settings.timeZone = pick("timeZone", init.chart_time_zone ?? "exchange");
    if (app.replay.state) return;
    app.settings.extended = pick("extended", init.chart_extended_hours ?? true);
    app.settings.overnight = pick("overnight", init.chart_overnight ?? false);
    if (app.nav.range === "1d" && (app.settings.extended !== now.extended || app.settings.overnight !== now.overnight)) app.chart.load(true);
  }

  // shortcut: other windows' edits arrive when this window gains focus, not live; broadcast a settings event if side-by-side editing needs it
  function syncShared(init: Init, drawingsAt: number, before: ReturnType<typeof sharedView>) {
    if (!ready) return;
    syncView(init, before);
    app.settings.theme = init.theme;
    app.settings.textSize = init.text_size;
    app.settings.palette = init.palette;
    chartAlerts.background = init.background_chart_alerts ?? false;
    app.paper.alpaca = init.paper_alpaca ?? false;
    stream.ms = init.stream_ms ?? 250;
    app.watch.symbols = keep(app.watch.symbols, init.watchlist ?? []);
    app.watch.groups = keep(app.watch.groups, init.groups ?? []);
    app.watch.screens = keep(app.watch.screens, init.screens ?? []);
    app.watch.alerts = keep(app.watch.alerts, init.alerts ?? []);
    if (drawingsAt === app.drawings.seq) app.drawings.saved = keep(app.drawings.saved, init.drawings ?? {});
    app.nav.recentIntervals = keep(app.nav.recentIntervals, init.recent_intervals ?? []);
    app.analysis.indicators = keep(app.analysis.indicators, init.indicators);
    app.analysis.presets = keep(app.analysis.presets, init.indicator_presets);
    app.settings.keybinds = keep(app.settings.keybinds, init.keybinds);
    app.settings.dots = keep(app.settings.dots, init.dots);
    void app.paper.load();
  }

  function start() {
    const onVisible = () => {
      if (document.hidden) return;
      app.quote.now = Date.now() / 1000;
      app.chart.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    let sentOffset: number | null = null;
    const syncOffset = () => {
      const t = Date.now() / 1000;
      const mins = localOffset(t) / 60;
      if (mins === sentOffset) return;
      sentOffset = mins;
      invoke("set_utc_offset", { mins, next: nextOffsetChange(t, (x) => localOffset(x) / 60) }).catch(console.warn);
    };
    syncOffset();
    if (!app.win.boot) invoke<Init>("get_init").then(apply);
    const un = listen<QuoteState>("quote", (e) => {
      if ((!app.win.persist || app.nav.csv) && e.payload.quote?.symbol !== app.nav.symbol) return;
      if (!app.win.persist && e.payload.quote?.delay_secs === 0) app.quote.liveAt = Date.now();
      app.quote.set(e.payload);
      app.refresh.finishQuote?.(e.payload.error ?? undefined);
      app.chart.tick();
      // Keep intraday-candle charts (1D, 5D, 1M) current; daily ones barely move.
      app.chart.refresh();
    });
    void un.then(async () => {
      if (!app.win.persist || app.nav.csv || app.quote.state.updated_at) return;
      const init = await invoke<Init>("get_init");
      if (!app.quote.state.updated_at && init.symbol === app.nav.symbol) app.quote.state = init.quote;
    }).catch(console.warn);
    const tick = setInterval(() => {
      if (!document.hidden) app.quote.now = Date.now() / 1000;
      syncOffset();
    }, 15_000);
    const unProvider = listen<DataProvider>("data-provider", (e) => {
      app.quote.dataProvider = e.payload;
      app.replay.exit();
      app.chart.cache.clear();
      app.chart.olderKept.clear();
      app.chart.olderOwn.clear();
      app.chart.olderDone.clear();
      app.analysis.clear();
      void app.chart.load(true);
      for (const v of app.layout.extraViews) {
        v?.clearCache();
        void v?.load(true);
      }
    });
    const unStream = listen<StreamStatus>("stream-status", (e) => (app.quote.dataProvider.stream = e.payload));
    invoke<DataProvider>("get_data_provider").then((c) => (app.quote.dataProvider = c)).catch(console.warn);
    const unSave = listen<string>("save-failed", (e) => app.refresh.showFailure(`Could not save your change, so it will be lost when tickr restarts: ${e.payload}`));
    const unAlerts = listen<PriceAlert[]>("alerts", (e) => (app.watch.alerts = e.payload));
    const stopChartAlerts = startBackgroundChartAlerts();
    const stopAlertMode = startAlertMode();
    const onFocus = () => {
      const at = app.drawings.seq;
      const before = sharedView();
      invoke<Init>("get_init").then((init) => syncShared(init, at, before)).catch(console.warn);
    };
    window.addEventListener("focus", onFocus);
    const poll = app.win.persist ? undefined : setInterval(() => {
      if ((app.settings.refreshMode !== "low_power" || !document.hidden) && shouldPoll(app.quote.liveAt, app.quote.polledAt, Date.now())) void app.quote.poll();
    }, 15_000);
    const unLink = listen(LINK_EVENT, (e) => {
      const m = readLink(e.payload, app.win.id);
      if (!m) return;
      if (m.kind === "hover") app.win.hover = m.t;
      else if (app.win.linked && m.symbol !== app.nav.symbol && !app.replay.state && !app.practice.exercise) void app.nav.switchSymbol(m.symbol);
    });
    const unTraySymbol = app.win.persist ? listen<string>("tray-symbol", (e) => { if (e.payload !== app.nav.symbol) void app.nav.open(e.payload); }) : undefined;
    const saveLocal = async () => {
      if (!app.win.persist) return;
      try { await invoke("set_backup_local", { local: collectLocal(local) }); } catch (e) { console.warn(e); }
    };
    const onHidden = () => { if (document.hidden) saveLocal(); };
    saveLocal();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("blur", saveLocal);
    return () => {
      unLink.then((f) => f());
      unTraySymbol?.then((f) => f());
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("blur", saveLocal);
      stopChartAlerts();
      stopAlertMode();
      window.removeEventListener("focus", onFocus);
      clearInterval(poll);
      un.then((f) => f());
      unProvider.then((f) => f());
      unStream.then((f) => f());
      unAlerts.then((f) => f());
      unSave.then((f) => f());
      clearInterval(tick);
      clearTimeout(app.refresh.refreshTimer);
      clearTimeout(app.refresh.statusTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }

  return {
    get ready() { return ready; },
    apply,
    start,
  };
}
