<script lang="ts">
  import Icon from "./ui/Icon.svelte";
  import { applyCustom, loadCustom } from "./lib/ui/display";
  import * as Scrollback from "./lib/chart/scrollback";
  import { rangeChange } from "./lib/market/performance";
  import * as ChartAlertRules from "./lib/alerts/chartAlerts";
  import { inBackground } from "./lib/alerts/chartAlertSchedule";
  import { addChartAlert, chartAlerts, fireChartAlerts, setChartAlerts, startBackgroundChartAlerts } from "./lib/alerts/chartAlertStore.svelte";
  import { syncLinked } from "./lib/alerts/lineAlertLink";
  import { startAlertMode } from "./lib/alerts/alertMode.svelte";
  import { CHART_MODES, nextMode } from "./lib/chart/charttypes";
  import { changeTypeSettings, typeSettings } from "./lib/chart/typeStore.svelte";
  import { pruneGroupTree } from "./lib/drawing/drawGroupStore.svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { emit, listen } from "@tauri-apps/api/event";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { onMount, tick, untrack } from "svelte";
  import Analysts from "./symbol/Analysts.svelte";
  import AlertsOverlay from "./alerts/AlertsOverlay.svelte";
  import ChartView from "./chart/Chart.svelte";
  import ChartSkeleton from "./chart/ChartSkeleton.svelte";
  import EarningsView from "./symbol/Earnings.svelte";
  import EventsView from "./market/Events.svelte";
  import FinancialsView from "./symbol/Financials.svelte";
  import Footer from "./shell/Footer.svelte";
  import MarketView from "./market/Market.svelte";
  import OptionsView from "./options/Options.svelte";
  import OwnershipView from "./symbol/Ownership.svelte";
  import StatsView from "./symbol/Stats.svelte";
  import PriceStats from "./symbol/PriceStats.svelte";
  import Peers from "./symbol/Peers.svelte";
  import Left from "./symbol/Left.svelte";
  import News from "./market/News.svelte";
  import CommandSearch from "./shell/CommandSearch.svelte";
  import ShortcutSheet from "./shell/ShortcutSheet.svelte";
  import WhatsNew from "./shell/WhatsNew.svelte";
  import { changelog, whatsNew } from "./lib/ui/whatsNew.svelte";
  import Changelog from "./shell/Changelog.svelte";
  import Tour from "./shell/Tour.svelte";
  import UndoFuse, { type UndoEntry } from "./ui/UndoFuse.svelte";
  import type { Command, Panel } from "./lib/ui/command";
  import type { SettingEntry } from "./lib/ui/settingsSearch";
  import { addedAlert } from "./lib/alerts/alerts";
  import { changeSettings, setStudies, studies, studySettings, toggleStudy } from "./lib/studies/studyStore.svelte";
  import { panes as studyPanes, setPanes } from "./lib/chart/paneStore.svelte";
  import { STUDIES } from "./lib/studies/studies";
  import { cleanSetup, pineFlags, type ChartSetup } from "./lib/chart/layouts";
  import Layouts from "./chart/Layouts.svelte";
  import { hasAnalyzeLines, mergeAnalyze } from "./lib/studies/analyzeMerge";
  import Indicators from "./chart/Indicators.svelte";
  import { indicatorsPanel, openIndicators } from "./lib/studies/indicatorStore.svelte";
  import { addCompare, compare, removeCompare } from "./lib/chart/compareStore.svelte";
  import ExtraChart from "./chart/ExtraChart.svelte";
  import IntervalPicker from "./chart/IntervalPicker.svelte";
  import { aggregateChart, volumeGrowth, withQuote } from "./lib/chart/aggregate";
  import { watchLive } from "./lib/live";
  import { followTrades } from "./lib/chart/tickFeed.svelte";
  import { prefs, stream } from "./lib/ui/prefsStore.svelte";
  import Settings from "./shell/Settings.svelte";
  import PineEditor from "./pine/PineEditor.svelte";
  import { pineEditor, pineScripts, setPineScripts } from "./lib/pine/pineStore.svelte";
  import NotAvailable from "./ui/NotAvailable.svelte";
  import OrderBook from "./chart/OrderBook.svelte";
  import { isDerivativeMarket } from "./lib/instrument";
  import { isCsvSymbol, needsLive } from "./lib/chart/csvSymbol";
  import { isEconSymbol } from "./lib/market/econSeries";
  import { importText } from "./lib/chart/tickImport";
  import { tradeReason } from "./lib/chart/ticks";
  import { footprintReason } from "./lib/chart/footprint";
  import { LINK_EVENT, frameThrottle, readLink } from "./lib/chart/windowLink";
  import Technicals from "./symbol/Technicals.svelte";
  import Watchlist from "./watchlist/Watchlist.svelte";
  import WebPane from "./shell/WebPane.svelte";
  import WebTabs from "./shell/WebTabs.svelte";
  import { openWeb, showWeb, web } from "./lib/ui/webTabs.svelte";
  import PanelRail from "./shell/PanelRail.svelte";
  import { RAIL_GROUPS, railKey, type RailId } from "./lib/ui/rail";
  import { shownSides, type Side } from "./lib/ui/sidePanels";
  import { MediaQuery } from "svelte/reactivity";
  import { fitCount } from "./lib/ui/overflow";
  import {
    RANGES,
    baseFor,
    isCustom,
    isTradeInterval,
    intervalLabel,
    intervalsFor,
    nextInterval,
    validInterval,
    type DataProvider,
    type StreamStatus,
    type Analysis,
    type Article,
    type Candle,
    type FeedArticle,
    type Chart,
    type ChartMode,
    type RefreshMode,
    type ChartScale,
    type ChartTimeZone,
    type ChartLayout,
    type Market,
    type Options,
    type Pattern,
    type Consensus,
    type Dots,
    type Earnings,
    type EventFilter,
    type EventsReport,
    type Financials,
    type Group,
    type WatchlistSort,
    type WatchlistView,
    type WatchlistColumns,
    type SavedScreen,
    type ScreenRule,
    type Init,
    type Keybinds,
    type IndicatorConfig,
    type IndicatorPreset,
    type Quote,
    type QuoteState,
    type PriceAlert,
    type RatingChange,
    type StatSection,
    type WatchDates,
    type WatchQuote,
  } from "./lib/types";
  import { actionFor, bindKey, isChartHotkey, keyLabel, latinKey, moreToolFor, nextGroupTab, overlayFor, practiceAllows, replayAllows, typesToSearch } from "./lib/ui/keybinds";
  import { storeView, storedView, type SymbolView } from "./lib/watchlist/symbolMemory";
  import ReplayBar from "./chart/ReplayBar.svelte";
  import * as Replay from "./lib/paper/replay";
  import { fundamentalPoints } from "./lib/market/fundamentals";
  import type { PriceAction } from "./lib/chart/priceMenu";
  import PracticeView from "./paper/Practice.svelte";
  import { symbolMeta } from "./lib/watchlist/symbolMeta";
  import { keepDraft, readDraft } from "./lib/backtest/draft.svelte";
  import * as Practice from "./lib/paper/practice";
  import { dropBars, keepBars, PRACTICE_KEY, restoreRun, type Session as PracticeSession } from "./lib/paper/practiceDraft";
  import * as Quiz from "./lib/paper/quiz";
  import PaperView from "./paper/Paper.svelte";
  import PortfolioView from "./paper/Portfolio.svelte";
  import * as Paper from "./lib/paper/paper";
  import { liveRate } from "./lib/paper/paperFx";
  import { brokerAvailable } from "./lib/paper/broker";
  import BacktestOverlay from "./backtest/BacktestOverlay.svelte";
  import StrategyDashboard from "./backtest/Dashboard.svelte";
  import { clockFor } from "./lib/options/strategy";
  import * as Backtest from "./lib/backtest/backtest";
  import type { BacktestDone, BacktestJob } from "./lib/backtest/backtestWorker";
  import { intrabarKey, loadIntrabar, type IntrabarData, type IntrabarSetting } from "./lib/chart/intrabar";
  import type { PineContext, PineInputs } from "./lib/pine/pine";
  import { pineContextFor } from "./lib/pine/pineData";
  import { fullTime } from "./lib/format";
  import { collectLocal } from "./lib/ui/backupLocal";
  import { chartDue, shouldPoll } from "./lib/watchlist/ticker";
  import { chartPatternKinds, overlayVisibility, patternPicked, shouldAnalyze, toggleOverlay } from "./lib/studies/indicators";
  import { detectChartPatterns } from "./lib/studies/chartPatterns";
  import { gapRatesFor } from "./lib/studies/gapRates";
  import { applyDisplay } from "./lib/ui/display";
  import type { Theme, TextSize, Palette } from "./lib/types";
  import { refreshOutcome, type RefreshView } from "./lib/watchlist/refresh";
  import { nextOffsetChange } from "./lib/alerts/quiet";
  import { chartNote, chartSegment, chartTime, classifyChart, classifyQuote, delayLabel, localOffset, quoteNote, quoteSegment, quoteStatus, quoteTime, sourceName } from "./lib/freshness";
  import { dockIn, dockOut, expand, openedByKey, paneIn, sideIn } from "./lib/ui/motion";
  import { displayOffset, isIntraday } from "./lib/session";
  import { emptyHistory, goBack, goForward, previous, pushRecent, visit, type History, type Move } from "./lib/chart/history";
  import { DEFAULT_EVENT_FILTER, localDay, weekRange, type EventsTab } from "./lib/market/calendar";
  import { DEFAULT_WATCHLIST_COLUMNS, DEFAULT_WATCHLIST_SORT } from "./lib/watchlist/watchlistSort";
  import type { TimeWindow } from "./lib/chart/chartsync";
  import { chartCacheKey, fetchChart, fetchOlder as olderBars } from "./lib/chart/chartFetch";
  import { importNote } from "./lib/ui/importNote";
  import { comboQuote, isCombo, parseFormula } from "./lib/chart/combo";
  import { GRIDS, MAX_CHARTS, chartCount, extraPanes, fromLayout, gridOf, loadGrid, orientationOf, storeGrid, withPane, type ExtraPane, type GridState } from "./lib/chart/chartgrid";

  // Injected before load, so the first frame already has real content.
  const reloaded = sessionStorage.getItem("tickr-reload-state") !== null;
  sessionStorage.removeItem("tickr-reload-state");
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

  let dataProvider = $state<DataProvider>({ provider: "yahoo", feed: "iex", has_keys: false, stream: { kind: "off" } });
  let ready = $state(false);
  let symbol = $state("");
  let range = $state("1d");
  let interval = $state("auto");
  let drawings = $state<import("./lib/types").Init["drawings"]>({});
  let drawingBusy = $state(false);
  let drawingSeq = 0;
  async function saveDrawings(symbol: string, next: import("./lib/types").Drawing[]) {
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
      showFailure(`Could not save the drawing: ${error}`);
      return false;
    } finally {
      drawingBusy = false;
      drawingSeq++;
    }
  }
  $effect(() => {
    if (!ready) return;
    const next = syncLinked(chartAlerts.list, drawings);
    if (next) setChartAlerts(next);
  });
  let tempDrawings = $state<Record<string, import("./lib/types").Drawing[]>>({});
  async function saveTempDrawings(symbol: string, next: import("./lib/types").Drawing[]) {
    tempDrawings[symbol] = next;
    const run = practiceRuns.find((r) => r.id === practiceRunId);
    if (run) writePracticeRuns("save_practice_run", { run: { ...run, drawings: next } }, "Could not save the run's drawings");
    return true;
  }

  let theme = $state<Theme>("system");
  let textSize = $state<TextSize>(100);
  let palette = $state<Palette>("standard");
  let displayKey = $state(0);
  let custom = $state(loadCustom());
  $effect(() => {
    applyDisplay(document.documentElement, theme, palette);
    applyCustom(document.documentElement, custom);
    void textSize;
    untrack(() => displayKey++);
  });

  let mode = $state<ChartMode>("line");
  let refreshMode = $state<RefreshMode>("balanced");
  let scale = $state<ChartScale>("linear");
  let chartExtended = $state(true);
  let chartOvernight = $state(false);
  let shadeSessions = $state(true);
  let chartTimeZone = $state<ChartTimeZone>("exchange");
  let layout = $state<ChartLayout>({ split: false, orientation: "side", sync_range: false, symbol: "", range: "", interval: "auto" });
  let layoutWrite = Promise.resolve();
  let grid = $state<GridState>({ grid: "side", panes: [] });
  let extraViews = $state<(ExtraChart | undefined)[]>([]);
  type Pane = "main" | number;
  let syncHover = $state.raw<{ source: Pane; t: number } | null>(null);
  let syncWindow = $state.raw<{ source: Pane; w: TimeWindow } | null>(null);
  let hotkey = $state("");
  let defaultHotkey = $state("");
  let hotkeyError = $state<string | null>(null);
  let keybinds = $state<Keybinds>() as Keybinds;
  let dots = $state<Dots>() as Dots;
  let settingsOpen = $state(false);
  let tourOpen = $state(false);
  let shortcutsOpen = $state(false);
  let alertsOpen = $state(false);
  let backtestOpen = $state(false);
  let backtestMarks = $state(false);
  let searchOpen = $state(false);
  let searchText = $state("");
  let zen = $state(false);
  let settingsJump = $state<SettingEntry | null>(null);
  let undoEntry = $state<UndoEntry | null>(null);
  let undoSeq = 0;
  let qs = $state<QuoteState>({ quote: null, error: null, updated_at: 0 });
  let chart = $state.raw<Chart | null>(null);
  let chartError = $state<string | null>(null);
  let loading = $state(false);
  // undefined while loading (skeleton), null when there is no logo.
  let logo = $state<string | null | undefined>(undefined);
  // undefined while loading, null when there is no coverage (or it failed).
  let analyst = $state.raw<Consensus | null | undefined>(undefined);
  let earnings = $state.raw<Earnings | null | undefined>(undefined);
  let ratingChanges = $state.raw<RatingChange[]>([]);
  let stats = $state.raw<StatSection[] | null | undefined>(undefined);
  let financials = $state.raw<Financials | null | undefined>(undefined);
  let financialsError = $state<string | null>(null);
  let financialsSym = "";
  let financialsSeq = 0;
  let market = $state.raw<Market | undefined>(undefined);
  let marketError = $state<string | null>(null);
  let marketLoading = $state(false);
  let events = $state.raw<EventsReport | undefined>(undefined);
  let eventsError = $state<string | null>(null);
  let eventsLoading = $state(false);
  let eventsSeq = 0;
  let eventsTab = $state<EventsTab>("economic");
  let eventsWeek = $state(0);
  const eventsCache = new Map<string, EventsReport>();
  let eventFilter = $state<EventFilter>(DEFAULT_EVENT_FILTER);
  let savedEventFilter = DEFAULT_EVENT_FILTER;
  let eventFilterWrite = Promise.resolve();
  let watchCal = $state.raw<WatchDates[] | undefined>(undefined);
  let watchCalError = $state<string | null>(null);
  let watchCalLoading = $state(false);
  let watchCalAt = $state(0);
  let watchCalSeq = 0;
  let options = $state.raw<Options | undefined>(undefined);
  let optionsError = $state<string | null>(null);
  let optionsLoading = $state(false);
  let optionsSeq = 0;
  let optionsSide = $state<"calls" | "puts" | "both">(((v) => (v === "puts" || v === "both" ? v : "calls"))(stored("tickr.optionsSide")));

  $effect(() => store("tickr.optionsSide", optionsSide));
  let view = $state<RefreshView>("chart");
  let analysis = $state.raw<Analysis | null>(null);
  /** cacheKey() the analysis belongs to. */
  let analysisKey = $state("");
  let analyzing = $state(false);
  let analysisError = $state<string | null>(null);
  let indicators = $state<IndicatorConfig>();
  let indicatorPresets = $state<IndicatorPreset[]>([]);
  const overlays = $derived(indicators ? overlayVisibility(indicators) : null);
  let analysisSeq = 0;
  // undefined while loading with nothing cached for the symbol.
  let news = $state.raw<Article[] | undefined>(undefined);
  let newsError = $state<string | null>(null);
  let newsLoading = $state(false);
  let newsScope = $state("symbol");
  let whyAsk = $state(0);
  let feed = $state.raw<FeedArticle[] | undefined>(undefined);
  let feedError = $state<string | null>(null);
  let feedLoading = $state(false);
  const feedCache = new Map<string, { members: string; articles: FeedArticle[] }>();
  let feedSeq = 0;
  let watchlist = $state<string[]>([]);
  let groups = $state<Group[]>([]);
  let watchlistSort = $state<WatchlistSort>(DEFAULT_WATCHLIST_SORT);
  let watchlistLayout = $state<WatchlistView>("cards");
  let watchlistColumns = $state<WatchlistColumns>(DEFAULT_WATCHLIST_COLUMNS);
  let screens = $state<SavedScreen[]>([]);
  let screenColumns = $state<string[]>([]);
  let groupTab = $state<string | null>(null);
  let alerts = $state<PriceAlert[]>([]);
  let recent = $state<string[]>([]);
  let recentIntervals = $state<string[]>([]);
  let history = $state<History>(emptyHistory());
  let paper = $state.raw<Paper.Account>(Paper.newAccount());
  type BacktestRun = { rules: Backtest.Rules | string; inputs: PineInputs; from: string; to: string; base?: Backtest.Rules | null; intrabar?: IntrabarSetting };
  let backtestRun = $state.raw<BacktestRun | null>(null);
  let backtestLower = $state.raw<{ key: string; data: IntrabarData | null } | null>(null);
  let backtestLowerBusy = $state(false);
  let backtestSentLower: IntrabarData | null = null;
  let backtestLowerSeq = 0;
  let backtestBars = $state.raw<{ key: string; candles: Candle[] } | null>(null);
  let backtestBusy = $state(false);
  let backtestNote = $state<string | null>(null);
  let backtestSeq = 0;
  let paperLoaded = $state(false);
  let paperWrite = Promise.resolve();
  let paperError = $state<string | null>(null);
  let paperNotice = $state<string | null>(null);
  let paperPrefill = $state<{ side: Paper.Side; kind: Paper.OrderKind; price: number } | null>(null);
  $effect(() => {
    if (view !== "paper") paperPrefill = null;
  });

  function chartPriceAction(a: PriceAction, price: number) {
    if (a.id === "alert") {
      invoke<PriceAlert[]>("add_alert", { symbol, kind: "price", direction: a.direction, level: price, recurring: false, cooldownMins: 15, regularOnly: false }).then((next) => (alerts = next), (e) => showFailure(`Could not add the alert: ${e}`));
    } else if (a.id === "order") {
      view = "paper";
      paperPrefill = { side: a.side, kind: a.kind, price };
    }
  }
  let paperBook = $state.raw<Paper.Book | null>(null);
  let paperAlpaca = $state(false);
  let paperList = $state<Paper.AccountList>({ active: 1, accounts: [] });
  let paperFx = $state<{ key: string; rate: number | null }>({ key: "", rate: null });
  let navigating = false;
  let picking = 0;
  let now = $state(Date.now() / 1000);
  let refreshing = $state(false);
  let refreshStatus = $state<ReturnType<typeof refreshOutcome> | null>(null);
  let watchlistView: Watchlist | undefined = $state();
  let ownershipView: OwnershipView | undefined = $state();
  let portfolioView: PortfolioView | undefined = $state();
  let eventsView: EventsView | undefined = $state();
  let chartView: ChartView | undefined = $state();
  let finishQuote: ((error?: string) => void) | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshContext = 0;
  $effect(() => {
    view;
    symbol;
    newsScope;
    refreshContext++;
    refreshStatus = null;
    clearTimeout(statusTimer);
  });

  let analystSeq = 0;
  let earningsSeq = 0;
  let statsSeq = 0;
  let ratingChangesSeq = 0;
  let chartSeq = 0;
  let chartSettingsWrite = Promise.resolve();
  let chartAt = 0;
  let chartSession: NonNullable<QuoteState["quote"]>["session"] | undefined;
  /** Charts fetched this session, keyed "SYMBOL|range|interval". */
  const cache = new Map<string, { chart: Chart; at: number }>();
  const cacheKey = () => chartCacheKey(symbol, range, interval, chartExtended, chartOvernight);
  /** Headlines fetched this session, keyed by symbol. */
  const newsCache = new Map<string, Article[]>();
  let newsSeq = 0;

  const feedSymbols = $derived(newsScope === "watchlist" ? watchlist : groups.find((g) => `group:${g.name}` === newsScope)?.symbols ?? []);

  $effect(() => {
    const scope = newsScope;
    const symbols = [...feedSymbols];
    if (view === "news") {
      untrack(() => {
        if (scope !== "symbol") loadFeed(scope, symbols);
        else ++feedSeq;
      });
    }
  });

  $effect(() => {
    void watchlist;
    untrack(() => {
      if (view === "events" && eventsTab !== "economic" && watchCal) loadWatchCalendar();
    });
  });

  $effect(() => {
    if (newsScope.startsWith("group:") && !groups.some((g) => `group:${g.name}` === newsScope)) newsScope = "symbol";
  });

  async function loadFeed(scope = newsScope, symbols = [...feedSymbols], manual = false) {
    const mine = ++feedSeq;
    const members = JSON.stringify(symbols);
    const cached = feedCache.get(scope);
    if (!manual) feed = cached?.members === members ? cached.articles : undefined;
    feedError = null;
    feedLoading = symbols.length > 0;
    if (!symbols.length) {
      feed = [];
      return;
    }
    try {
      const articles = await invoke<FeedArticle[]>("get_news_feed", { symbols });
      if (mine === feedSeq) {
        feedCache.set(scope, { members, articles });
        feed = articles;
      }
    } catch (e) {
      if ((!manual || !feed) && mine === feedSeq) feedError = String(e);
      return String(e);
    } finally {
      if (mine === feedSeq) feedLoading = false;
    }
  }

  function apply(init: Init) {
    theme = init.theme;
    textSize = init.text_size;
    palette = init.palette;
    applyDisplay(document.documentElement, theme, palette);
    dataProvider = init.data_provider;
    const own = !chartSymbol || chartSymbol === init.symbol;
    symbol = chartSymbol ?? init.symbol;
    const start = chartStart && RANGES.some((r) => r.id === chartStart.range) ? chartStart : null;
    range = start?.range ?? init.range;
    interval = validInterval(range, start?.interval ?? init.interval);
    drawings = init.drawings ?? {};
    mode = init.chart_mode;
    refreshMode = init.refresh_mode ?? "balanced";
    chartAlerts.background = init.background_chart_alerts ?? false;
    paperAlpaca = init.paper_alpaca ?? false;
    stream.ms = init.stream_ms ?? 250;
    scale = init.chart_scale;
    chartExtended = init.chart_extended_hours ?? true;
    chartOvernight = init.chart_overnight ?? false;
    shadeSessions = init.chart_shade_sessions ?? true;
    chartTimeZone = init.chart_time_zone ?? "exchange";
    if (init.chart_layout) layout = persist ? init.chart_layout : { ...init.chart_layout, split: false };
    grid = persist ? loadGrid(localStorage, layout) : fromLayout(layout);
    hotkey = init.hotkey;
    defaultHotkey = init.default_hotkey;
    hotkeyError = init.hotkey_error;
    keybinds = init.keybinds;
    dots = init.dots;
    indicators = init.indicators;
    indicatorPresets = init.indicator_presets;
    if (own) qs = init.quote;
    watchlist = init.watchlist ?? [];
    groups = init.groups ?? [];
    watchlistSort = init.watchlist_sort ?? DEFAULT_WATCHLIST_SORT;
    watchlistLayout = init.watchlist_view ?? "cards";
    watchlistColumns = init.watchlist_columns ?? DEFAULT_WATCHLIST_COLUMNS;
    screens = init.screens ?? [];
    screenColumns = init.screen_columns ?? [];
    eventFilter = savedEventFilter = init.event_filter ?? DEFAULT_EVENT_FILTER;
    alerts = init.alerts ?? [];
    recent = init.recent_symbols ?? [];
    recentIntervals = init.recent_intervals ?? [];
    const logoKnown = own && init.logo_known;
    const analystKnown = own && init.analyst_known;
    if (logoKnown) logo = init.logo;
    if (analystKnown) analyst = init.analyst;
    // Shown at once, refreshed by loadChart (at = 0 marks it stale).
    if (own && init.chart && init.chart.interval === (baseFor(interval, range) ?? init.chart.interval)) cache.set(cacheKey(), { chart: init.chart, at: 0 });
    if (!ready && persist && init.tour_seen === false) tourOpen = true;
    if (!ready && importNote) void tick().then(() => showFailure(importNote));
    ready = true;
    loadChart();
    restorePractice();
    if (!persist) void pollOwn();
    if (!csv) {
      if (!logoKnown) loadLogo();
      if (!analystKnown) loadAnalyst();
      loadEarnings();
      loadRatingChanges();
      loadStats();
      loadNews();
    }
    loadPaper();
    invoke("practice_runs").then((runs) => (practiceRuns = Practice.sortRuns(runs)), console.warn);
  }

  function keep<T>(now: T, next: T): T {
    return JSON.stringify(now) === JSON.stringify(next) ? now : next;
  }

  // shortcut: other windows' edits arrive when this window gains focus, not live; broadcast a settings event if side-by-side editing needs it
  function syncShared(init: Init, drawingsAt: number) {
    if (!ready) return;
    theme = init.theme;
    textSize = init.text_size;
    palette = init.palette;
    chartAlerts.background = init.background_chart_alerts ?? false;
    paperAlpaca = init.paper_alpaca ?? false;
    stream.ms = init.stream_ms ?? 250;
    watchlist = keep(watchlist, init.watchlist ?? []);
    groups = keep(groups, init.groups ?? []);
    screens = keep(screens, init.screens ?? []);
    alerts = keep(alerts, init.alerts ?? []);
    if (drawingsAt === drawingSeq) drawings = keep(drawings, init.drawings ?? {});
    recentIntervals = keep(recentIntervals, init.recent_intervals ?? []);
    indicators = keep(indicators, init.indicators);
    indicatorPresets = keep(indicatorPresets, init.indicator_presets);
    keybinds = keep(keybinds, init.keybinds);
    dots = keep(dots, init.dots);
    paperWrite = paperWrite.then(loadPaper);
  }

  async function ownQuote(next: string): Promise<QuoteState> {
    polledAt = Date.now();
    return invoke<QuoteState>("chart_quote", { symbol: next });
  }

  let liveAt = 0;
  let polledAt = 0;

  async function pollOwn() {
    if (csv) return;
    const sym = symbol;
    try {
      const next = await ownQuote(sym);
      if (sym === symbol) {
        setQuote(next);
        refreshChart();
      }
      finishQuote?.();
    } catch (e) {
      if (sym === symbol) qs = { ...qs, error: String(e) };
      finishQuote?.(String(e));
    }
  }

  function openWindow() {
    if (symbol && !isCombo(symbol)) invoke("open_chart_window", { symbol }).catch(console.warn);
  }

  const econ = $derived(isEconSymbol(symbol));
  const csv = $derived(isCsvSymbol(symbol) || econ);
  const pair = $derived(isCombo(symbol) || csv);
  const quote = $derived(pair ? (chart && chart.meta.symbol === symbol ? comboQuote(chart) : null) : qs.quote && qs.quote.symbol === symbol ? qs.quote : null);
  const footOff = $derived(footprintReason(symbol));
  const PAIR_BLOCKED: Record<string, string> = { news: "News", analysts: "Analyst ratings", earnings: "Earnings", stats: "Stats and financials", options: "Options", ownership: "Ownership data", order_book: "Order books" };

  const shownChart = $derived(chart && chart.meta.symbol.toUpperCase() === symbol.toUpperCase() ? chart : null);
  const rangeMove = $derived.by(() => {
    const move = shownChart && rangeChange(range, Scrollback.ownCandles(shownChart.candles, olderOwn.get(cacheKey())), quote?.price);
    return move ? { ...move, label: RANGES.find((r) => r.id === range)?.label ?? range } : null;
  });
  const offset = $derived(localOffset(now));
  const quoteReading = $derived(quote ? classifyQuote({ symbol: quote.symbol, time: quoteTime(quote), session: quote.session, now, delay: quote.delay_secs }) : null);
  const chartReading = $derived(
    shownChart && quote
      ? classifyChart({ symbol: quote.symbol, time: chartTime(shownChart), interval: shownChart.interval, session: quote.session, now, delay: shownChart.delay_secs })
      : null,
  );
  const status = $derived(
    quoteStatus({ hasQuote: !!quote, error: pair ? null : qs.error, reading: quoteReading, session: quote?.session ?? null, delay: quote?.delay_secs, now, offset }),
  );
  const quoteStale = $derived(
    quote ? quoteNote(quoteReading, now, offset, { source: quote.source, error: pair ? null : qs.error, stream: dataProvider.stream.kind, delay: quote.delay_secs }) : null,
  );
  const chartStale = $derived(
    shownChart
      ? chartNote(chartReading, shownChart.interval, now, offset, {
          source: shownChart.source,
          error: pair ? null : qs.error,
          stream: dataProvider.stream.kind,
          lowPower: refreshMode === "low_power",
          delay: shownChart.delay_secs,
        }) ?? shownChart.overnight_note ?? null
      : null,
  );
  const quoteLabel = $derived(quoteSegment(quoteReading, now, offset));
  const chartLabel = $derived(
    shownChart && quote
      ? chartSegment(chartReading, shownChart.interval, now, offset, shownChart.source !== quote.source ? sourceName(shownChart.source) : null)
      : null,
  );
  const delayText = $derived(quote ? delayLabel(quote.delay_secs) : null);

  let olderBusy = $state(false);
  const olderDone = new Set<string>();
  const olderKept = new Map<string, Candle[]>();
  const olderOwn = new Map<string, number>();
  const keepChart = (key: string, hit: { chart: Chart; at: number }) => Scrollback.keepRecent(cache, key, hit, [olderKept, olderOwn, olderDone]);

  function withOlder(key: string, c: Chart): Chart {
    const candles = Scrollback.mergeOlder(olderKept.get(key) ?? [], c.candles);
    return candles === c.candles ? c : { ...c, candles };
  }

  let olderPending: Promise<boolean> | null = null;
  let olderTimer: ReturnType<typeof setTimeout> | undefined;

  function loadOlder(): Promise<boolean> {
    olderPending ??= fetchOlder().finally(() => (olderPending = null));
    return olderPending;
  }

  function analyzeLater() {
    clearTimeout(olderTimer);
    olderTimer = setTimeout(() => {
      if (chart && shouldAnalyze(!!analysis, indicators?.keep_analysis ?? false)) void runAnalysis(true);
    }, 400);
  }

  async function fetchOlder(): Promise<boolean> {
    const c = chart;
    const key = cacheKey();
    const base = cache.get(key)?.chart;
    if (!c || !base || replay || olderDone.has(key) || !base.candles.length) return false;
    const first = base.candles[0].t;
    const w = base.candles.length < prefs.max_candles ? Scrollback.olderWindow(base.interval, first, base.candles[base.candles.length - 1].t) : null;
    if (!w) return false;
    olderBusy = true;
    try {
      const older = await olderBars(base.meta.symbol, { interval: base.interval, start: w.start, end: w.end, extended: base.extended ?? false });
      const add = older.filter((k) => k.t < first);
      if (!add.length) {
        olderDone.add(key);
        return false;
      }
      if (!olderKept.has(key)) olderOwn.set(key, first);
      olderKept.set(key, [...add, ...(olderKept.get(key) ?? [])]);
      if (chart === c && cacheKey() === key) {
        const merged = withOlder(key, cache.get(key)?.chart ?? base);
        keepChart(key, { chart: merged, at: cache.get(key)?.at ?? Date.now() });
        chart = aggregateChart(merged, interval);
        analyzeLater();
      }
      return true;
    } catch {
      olderDone.add(key);
      setTimeout(() => olderDone.delete(key), 30_000);
      return false;
    } finally {
      olderBusy = false;
    }
  }

  const gotoOlder = (t: number, alive: () => boolean) => Scrollback.loadUntil(t, () => chart?.candles[0]?.t ?? null, loadOlder, alive);

  /** Shows the cached chart (or a skeleton) at once, then fetches if stale. */
  async function loadChart(force = false, manual = false, retime = false) {
    if (replay && !retime) return;
    const mine = ++chartSeq;
    const key = cacheKey();
    const hit = cache.get(key);
    if (hit) keepChart(key, hit);
    if (!manual) chart = hit ? aggregateChart(hit.chart, interval) : null;
    chartError = null;
    if (hit && !force && !shouldAnalyze(!!analysis, indicators?.keep_analysis ?? false) && Date.now() - hit.at < prefs.refresh_secs * 1000) {
      loading = false;
      chartAt = hit.at;
      chartSession = undefined;
      return;
    }
    loading = true;
    try {
      const c = await fetchChart(symbol, { range, interval: baseFor(interval, range) ?? interval, extended: chartExtended, overnight: chartOvernight });
      if (mine !== chartSeq) return;
      const merged = withOlder(key, c);
      keepChart(key, { chart: merged, at: Date.now() });
      chart = aggregateChart(merged, interval);
      if (retime) retimeReplay(chart);
      chartAt = Date.now();
      chartSession = qs.quote?.session;
      loading = false;
      if (shouldAnalyze(!!analysis, indicators?.keep_analysis ?? false)) void runAnalysis(true);
    } catch (e) {
      if ((!manual || !chart) && mine === chartSeq) chartError = String(e);
      if (retime && mine === chartSeq && replay) replayNote = `Could not load ${intervalLabel(interval)} candles: ${e}`;
      return String(e);
    } finally {
      if (mine === chartSeq) loading = false;
    }
  }

  let missed = "";

  function setQuote(next: QuoteState) {
    const back = !!qs.error && !next.error && !!next.quote;
    qs = next;
    if (!back) return;
    if (chartError && !loading) void loadChart();
    if (newsError) void loadNews();
    if (missed !== symbol || pair) return;
    missed = "";
    void loadLogo();
    void loadAnalyst();
    void loadEarnings();
    void loadRatingChanges();
    void loadStats();
  }

  async function loadLogo() {
    const sym = symbol;
    const l = await invoke<string | null>("get_logo", { symbol: sym }).catch(() => null);
    if (sym === symbol) logo = l;
  }

  async function loadAnalyst(manual = false) {
    const mine = ++analystSeq;
    const sym = symbol;
    try {
      const result = await invoke<Consensus | null>("get_analyst", { symbol: sym, force: manual });
      if (mine === analystSeq && sym === symbol) analyst = result;
    } catch (e) {
      if (!manual && mine === analystSeq && sym === symbol) {
        analyst = null;
        missed = sym;
      }
      return String(e);
    }
  }

  async function loadEarnings(manual = false) {
    const mine = ++earningsSeq;
    const sym = symbol;
    try {
      const result = await invoke<Earnings | null>("get_earnings", { symbol: sym });
      if (mine === earningsSeq && sym === symbol) earnings = result;
    } catch (e) {
      if (!manual && mine === earningsSeq && sym === symbol) {
        earnings = null;
        missed = sym;
      }
      return String(e);
    }
  }

  async function loadStats(manual = false) {
    const mine = ++statsSeq;
    const sym = symbol;
    try {
      const result = await invoke<StatSection[]>("get_stats", { symbol: sym });
      if (mine === statsSeq && sym === symbol) stats = result;
    } catch (e) {
      if (!manual && mine === statsSeq && sym === symbol) {
        stats = null;
        missed = sym;
      }
      return String(e);
    }
  }

  async function loadFinancials(manual = false) {
    const mine = ++financialsSeq;
    const sym = symbol;
    financialsError = null;
    try {
      const result = await invoke<Financials | null>("get_financials", { symbol: sym, force: manual });
      if (mine === financialsSeq && sym === symbol) {
        financials = result;
        financialsSym = sym;
      }
    } catch (e) {
      if ((!manual || financials === undefined) && mine === financialsSeq && sym === symbol) financialsError = String(e);
      return String(e);
    }
  }

  function toggleStats() {
    view = view === "stats" ? "chart" : "stats";
    if (view === "stats" && financialsSym !== symbol) loadFinancials();
  }

  async function loadRatingChanges(manual = false) {
    const mine = ++ratingChangesSeq;
    const sym = symbol;
    try {
      const result = await invoke<RatingChange[]>("get_rating_changes", { symbol: sym });
      if (mine === ratingChangesSeq && sym === symbol) ratingChanges = result;
    } catch (e) {
      if (!manual && mine === ratingChangesSeq && sym === symbol) ratingChanges = [];
      return String(e);
    }
  }

  /** Shows cached headlines at once, then refetches. Only runs when News opens. */
  async function loadNews(manual = false) {
    const mine = ++newsSeq;
    const sym = symbol;
    if (!manual) news = newsCache.get(sym);
    newsError = null;
    newsLoading = true;
    try {
      const list = await invoke<Article[]>("get_news", { symbol: sym });
      newsCache.set(sym, list);
      if (mine === newsSeq && sym === symbol) news = list;
    } catch (e) {
      if ((!manual || !news) && mine === newsSeq && sym === symbol) newsError = String(e);
      return String(e);
    } finally {
      if (mine === newsSeq) newsLoading = false;
    }
  }

  function toggleNews() {
    view = view === "news" ? "chart" : "news";
    if (view === "news") loadNews();
  }

  let replay = $state<Replay.ReplayState | null>(null);
  let replayBars = $state.raw<Candle[]>([]);
  let replayBase = $state.raw<Chart | null>(null);
  let replaySession = 0;
  let replayAnalysis = $state.raw<Analysis | null>(null);
  let replayAnalyzeOn = $state(false);
  let replayAnalyzing = $state(false);
  let replayAnalysisError = $state<string | null>(null);
  let replayAnalysisBusy = false;
  let replayAnalysisAgain = false;
  let replayIndicatorsChanged = false;
  let replayFiner = $state.raw<Candle[]>([]);
  let replayNote = $state<string | null>(null);
  const replayCursor = $derived(replay?.cursor ?? -1);
  const replaySettled = $derived(replay ? Replay.settled(replay) : -1);
  const replayPlaying = $derived(replay?.playing ?? false);
  const replayCutoff = $derived(replay ? Replay.cutoff(replayBars, replay) : Infinity);
  const replayChart = $derived(replayBase && replayCursor >= 0 ? Replay.chartAt(replayBase, replayCutoff, replayFiner) : null);
  const replayLastTime = $derived(replayChart ? replayChart.candles[replayChart.candles.length - 1].t : -Infinity);
  const shownReplayAnalysis = $derived(replayAnalysis && replayAnalysis.as_of <= replayLastTime ? replayAnalysis : null);
  const replayIntraday = $derived(replayBase ? isIntraday(replayBase.interval) : false);
  const canStartReplay = $derived(!!shownChart && Replay.canReplay(shownChart.candles.length));

  function replayOffset(t: number): number {
    const base = replayBase;
    if (!base) return 0;
    return displayOffset(t, chartTimeZone, { timezone: base.meta.timezone, gmtoffset: base.meta.gmtoffset }, base.interval);
  }

  function replayInput(t: number): string {
    return new Date((t + replayOffset(t)) * 1000).toISOString().slice(0, replayIntraday ? 16 : 10);
  }

  function replayWhen(t: number): string {
    return replayBase ? fullTime(t, replayOffset(t), replayBase.interval) : "";
  }

  const replayHeader = $derived.by(() => {
    if (!replayChart) return null;
    const c = replayChart.candles;
    const bar = c[c.length - 1];
    const prev = c.length > 1 ? c[c.length - 2] : null;
    const change = prev ? bar.c - prev.c : null;
    const header = { bar, change, change_pct: prev && change != null && prev.c ? (change / prev.c) * 100 : null, currency: replayChart.meta.currency, when: replayWhen(bar.t) };
    return practice ? { ...header, label: "Practice", name: practice.name, exchange: replayChart.meta.exchange } : header;
  });

  let practice = $state.raw<Practice.Exercise | null>(null);
  let practiceSetup = $state<Practice.Setup>({ ...Practice.DEFAULT_SETUP });
  let practiceOpen = $state(false);
  let practiceBusy = $state(false);
  let practiceError = $state<string | null>(null);
  let practiceImports = $state.raw<Practice.ImportedSeries[]>([]);
  let practiceNotice = $state<string | null>(null);
  let practiceSeq = 0;
  let practiceRuns = $state.raw<Practice.SavedRun[]>([]);
  let practiceRunId = $state<number | null>(null);
  let practiceSaving = $state(false);
  let practiceWrite: Promise<unknown> = Promise.resolve();
  let practiceMode = $state<Quiz.PracticeMode>("trade");
  let quiz = $state.raw<Quiz.Question | null>(null);
  let quizGuess = $state<string | null>(null);
  let quizScore = $state<Quiz.Score>(Quiz.EMPTY_SCORE);
  const practiceKept = persist ? (readDraft(PRACTICE_KEY) as Partial<PracticeSession>) : {};
  let practiceRestored = $state(false);
  let practiceAt = 0;
  if (persist)
    keepDraft(PRACTICE_KEY, () => {
      if (!practiceRestored) return practiceKept;
      const running = practice && replay && !practice.ended && quizGuess == null;
      const run = running ? { at: practiceAt, chart: symbol, exercise: practice, cursor: replay!.cursor, total: replay!.total, quiz, drawings: tempDrawings[practice!.symbol.toUpperCase()] ?? [] } : null;
      return { setup: practiceSetup, mode: practiceMode, score: quizScore, run };
    });

  function restorePractice() {
    if (!persist || practiceRestored) return;
    const { setup, mode: kind, score } = practiceKept;
    if (setup && typeof setup === "object") practiceSetup = { ...Practice.DEFAULT_SETUP, ...setup };
    if (kind && Object.hasOwn(Quiz.MODE_LABELS, kind)) practiceMode = kind;
    if (score && [score.correct, score.total, score.streak].every(Number.isFinite)) quizScore = score;
    const kept = restoreRun(practiceKept.run, symbol);
    if (kept) {
      showExercise(kept.run.exercise, kept.base, kept.state);
      quiz = kept.run.quiz;
      tempDrawings = { [kept.run.exercise.symbol.toUpperCase()]: kept.run.drawings };
      void loadPracticeImports();
    } else dropBars();
    practiceRestored = true;
  }

  const quizOutcome = $derived(quiz && quizGuess != null ? Quiz.outcome(replayBars, quiz.end) : null);
  const quizHighlight = $derived(quiz && replayBars[quiz.start] && replayBars[quiz.end] ? { from: replayBars[quiz.start].t, to: replayBars[quiz.end].t } : null);
  const practiceImported = $derived(Practice.importedSymbols(practiceImports, practiceSetup.interval));
  const practiceCount = $derived(Practice.scopeSymbols(practiceSetup.scope, watchlist, groups, practiceImported).length);
  const practiceResult = $derived(practice?.trade && replay ? Practice.evaluate(practice.trade, replayBars, replay.cursor) : null);
  const practiceSummary = $derived(practice?.ended && practice.trade ? Practice.summarize(practice.trade, replayBars) : null);
  const practiceCanDecide = $derived(!!practice && !!replay && !practice.trade && !practice.ended && !Replay.isAtEnd(replay));
  const practiceCanClose = $derived(!!practice?.trade && !!replay && !practice.ended && Practice.canClose(practice.trade, replay.cursor));

  function beginReplay(base: Chart, next: Replay.ReplayState | null, paperSession = true) {
    if (!next) return;
    chartSeq++;
    loading = false;
    if (view !== "chart" && view !== "technicals" && view !== "paper") view = "chart";
    replaySession++;
    replayBars = base.candles;
    replayBase = base;
    replayFiner = [];
    replayNote = null;
    replayAnalysis = null;
    replayAnalysisError = null;
    replayAnalyzing = false;
    replayIndicatorsChanged = false;
    replayAnalyzeOn = shouldAnalyze(!!activeAnalysis, indicators?.keep_analysis ?? false);
    syncHover = null;
    syncWindow = null;
    tempDrawings = {};
    practiceRunId = null;
    replay = next;
    if (paperSession) openPaperBook();
  }

  function enterReplay() {
    const base = shownChart;
    if (replay || !base || !Replay.canReplay(base.candles.length)) return;
    if (practiceOpen) cancelPractice();
    const bars = base.candles;
    beginReplay(base, Replay.startAt(bars, bars[Math.max(Replay.MIN_CONTEXT, Math.floor(bars.length / 2))].t));
  }

  function togglePractice() {
    if (practice) exitReplay();
    else if (practiceOpen) cancelPractice();
    else {
      exitReplay();
      practiceSetup = Practice.validSetup(practiceSetup, groups, practiceImports);
      practiceError = null;
      practiceOpen = true;
      void loadPracticeImports();
    }
  }

  async function loadPracticeImports() {
    try {
      practiceImports = await invoke<Practice.ImportedSeries[]>("list_bar_imports");
    } catch (e) {
      console.warn("list imports", e);
    }
  }

  async function importPracticeBars(files: File[]) {
    if (practiceBusy || !files.length) return;
    practiceBusy = true;
    practiceError = null;
    practiceNotice = null;
    const done: string[] = [];
    let interval: string | null = null;
    try {
      for (const file of files) {
        try {
          const r = await invoke<{ symbol: string; interval: string; bars: number }>("import_bars", { name: file.name, text: await importText(file) });
          done.push(`${r.symbol} ${r.interval} (${r.bars.toLocaleString()} bars)`);
          interval = r.interval;
        } catch (e) {
          practiceError = `${file.name}: ${e}`;
        }
      }
      await loadPracticeImports();
      if (done.length) {
        practiceNotice = `Imported ${done.join(", ")}`;
        const keep = Practice.importedSymbols(practiceImports, practiceSetup.interval).length > 0;
        const next = keep || !Practice.isInterval(interval) ? practiceSetup.interval : interval;
        practiceSetup = Practice.validSetup({ ...practiceSetup, scope: Practice.IMPORTED, interval: next }, groups, practiceImports);
      }
    } finally {
      practiceBusy = false;
    }
  }

  function cancelPractice() {
    practiceSeq++;
    practiceBusy = false;
    practiceError = null;
    practiceNotice = null;
    practiceOpen = false;
  }

  function changePractice() {
    exitReplay();
    practiceSetup = Practice.validSetup(practiceSetup, groups, practiceImports);
    practiceOpen = true;
  }

  async function startPractice() {
    if (practiceBusy) return;
    const setup = Practice.validSetup(practiceSetup, groups, practiceImports);
    practiceSetup = setup;
    const pool = Practice.scopeSymbols(setup.scope, watchlist, groups, Practice.importedSymbols(practiceImports, setup.interval));
    if (!pool.length) {
      practiceError = "No symbols to practice on";
      return;
    }
    const mine = ++practiceSeq;
    practiceBusy = true;
    practiceError = null;
    const rng: Practice.Rng = Math.random;
    const w = Practice.fetchWindow(setup, Math.floor(Date.now() / 1000));
    const misses: string[] = [];
    try {
      for (let n = 0; n < Practice.MAX_TRIES && pool.length; n++) {
        const pick = pool.splice(Practice.randomInt(rng, pool.length), 1)[0];
        let c: Chart;
        try {
          c = await invoke<Chart>("get_history", { symbol: pick, interval: setup.interval, start: w.start, end: w.end, pick: rng() });
        } catch (e) {
          if (mine !== practiceSeq) return;
          misses.push(`${pick}: ${e}`);
          continue;
        }
        if (mine !== practiceSeq) return;
        if (practiceMode === "chart") {
          const built = Quiz.buildChart(detectChartPatterns(c.candles), c.candles, w.from, rng);
          if (!built) {
            misses.push(`${pick}: no chart patterns found`);
            continue;
          }
          beginQuiz(setup, pick, c, built);
          return;
        }
        if (practiceMode !== "trade") {
          let found: Pattern[];
          try {
            found = (await invoke<Analysis>("analyze", { symbol: c.meta.symbol || pick, range: Practice.PERIOD_RANGE, interval: setup.interval, extended: false, candles: c.candles })).patterns;
          } catch (e) {
            if (mine !== practiceSeq) return;
            misses.push(`${pick}: ${e}`);
            continue;
          }
          if (mine !== practiceSeq) return;
          const built = Quiz.build(found, c.candles, w.from, practiceMode, rng);
          if (!built) {
            misses.push(`${pick}: no patterns found`);
            continue;
          }
          beginQuiz(setup, pick, c, built);
          return;
        }
        const start = Practice.pickStart(c.candles, w.from, rng);
        if (!start) {
          misses.push(`${pick}: not enough history`);
          continue;
        }
        beginPractice(setup, pick, c, start);
        return;
      }
      practiceError = `No usable setup found${misses.length ? ` (${misses.slice(0, 3).join("; ")})` : ""}`;
    } finally {
      if (mine === practiceSeq) practiceBusy = false;
    }
  }

  function beginPractice(setup: Practice.Setup, pick: string, c: Chart, start: Practice.Candidate) {
    const w = Practice.exerciseBars(c.candles, start.index);
    const next = Replay.startAt(w.bars, w.bars[w.start].t, Practice.CONTEXT);
    if (!next || next.start !== w.start) {
      practiceError = "Could not start the setup";
      return;
    }
    const base: Chart = { ...c, range: Practice.displayRange(setup.interval), meta: { ...c.meta, prev_close: null }, candles: w.bars, last_bar_time: w.bars[w.bars.length - 1].t };
    showExercise({ setup, symbol: c.meta.symbol || pick, name: c.meta.name, start: w.start, volatile: start.volatile, trade: null, ended: false }, base, next);
  }

  function beginQuiz(setup: Practice.Setup, pick: string, c: Chart, built: { bars: Candle[]; question: Quiz.Question }) {
    const { bars, question } = built;
    const next = Replay.startAt(bars, bars[question.end].t, Replay.MIN_CONTEXT);
    if (!next || next.start !== question.end) {
      practiceError = "Could not start the question";
      return;
    }
    const base: Chart = { ...c, range: Practice.displayRange(setup.interval), meta: { ...c.meta, prev_close: null }, candles: bars, last_bar_time: bars[bars.length - 1].t };
    showExercise({ setup, symbol: c.meta.symbol || pick, name: c.meta.name, start: question.end, volatile: false, trade: null, ended: false }, base, { ...next, total: next.start + 1 });
    quiz = question;
    quizGuess = null;
  }

  function answerQuiz(guess: string) {
    if (!quiz || quizGuess != null || !replay) return;
    quizGuess = guess;
    quizScore = Quiz.record(quizScore, Quiz.grade(quiz, guess, replayBars));
    replay = { ...replay, total: replayBars.length, cursor: quiz.mode === "move" ? quiz.end + Quiz.NEXT_BARS : replay.cursor };
  }

  function showExercise(exercise: Practice.Exercise, base: Chart, next: Replay.ReplayState) {
    exitReplay();
    practiceSeq++;
    practiceOpen = false;
    practiceBusy = false;
    practiceError = null;
    practice = exercise;
    beginReplay(base, next, false);
    if (persist && !exercise.ended) practiceAt = keepBars(base);
  }

  function openPracticeRun(run: Practice.SavedRun) {
    const r = Practice.reopen(run);
    showExercise(r.exercise, r.base, r.state);
    tempDrawings = { [run.symbol.toUpperCase()]: run.drawings };
    practiceRunId = run.id;
  }

  function writePracticeRuns(command: string, args: Record<string, unknown>, failure: string): Promise<boolean> {
    const write = practiceWrite.then(() => invoke(command, args)).then(
      (runs) => {
        practiceRuns = Practice.sortRuns(runs);
        return true;
      },
      (e) => {
        practiceError = `${failure}: ${e}`;
        return false;
      },
    );
    practiceWrite = write;
    return write;
  }

  async function savePracticeRun() {
    if (!practice?.ended || !replayBase || practiceRunId != null || practiceSaving) return;
    const key = replayBase.meta.symbol.toUpperCase();
    const drawn = tempDrawings[key] ?? [];
    const run = Practice.savedRun(practice, replayBase, drawn, Math.floor(Date.now() / 1000));
    if (!run) return;
    const session = replaySession;
    const before = new Set(practiceRuns.map((r) => r.id));
    practiceSaving = true;
    practiceError = null;
    const ok = await writePracticeRuns("save_practice_run", { run }, "Could not save the run");
    practiceSaving = false;
    const id = practiceRuns.find((r) => !before.has(r.id))?.id;
    if (!ok || session !== replaySession || id == null) return;
    practiceRunId = id;
    const now = tempDrawings[key] ?? [];
    if (now !== drawn) void saveTempDrawings(key, now);
  }

  function annotatePracticeRun(id: number, note: string, tags: string[]) {
    const run = practiceRuns.find((r) => r.id === id);
    if (!run) return;
    practiceError = null;
    void writePracticeRuns("save_practice_run", { run: { ...run, note, tags } }, "Could not save the note");
  }

  function deletePracticeRun(id: number) {
    practiceError = null;
    void writePracticeRuns("delete_practice_run", { id }, "Could not delete the run");
  }

  function practiceDecide(decision: Practice.Decision) {
    if (!practice || !replay || practice.trade || practice.ended) return;
    if (decision !== "skip" && Replay.isAtEnd(replay)) return;
    practice = { ...practice, trade: Practice.decide(decision, replay.cursor) };
    if (decision === "skip") endPractice();
  }

  function practiceClose() {
    if (!practice?.trade || !replay || practice.ended || !Practice.canClose(practice.trade, replay.cursor)) return;
    practice = { ...practice, trade: Practice.close(practice.trade, replay.cursor) };
    endPractice();
  }

  function endPractice() {
    if (!practice || !replay || practice.ended) return;
    const trade = Practice.finish(practice.trade ?? Practice.decide("skip", replay.cursor), replay.cursor);
    practice = { ...practice, trade, ended: true };
    replay = { ...Replay.pause(replay), cursor: replay.total - 1 };
  }

  function exitReplay() {
    if (!replay) return;
    const wasPractice = !!practice;
    if (wasPractice && persist) dropBars();
    practice = null;
    quiz = null;
    quizGuess = null;
    practiceBusy = false;
    practiceSeq++;
    replaySession++;
    paperBook = null;
    paperError = null;
    paperNotice = null;
    replay = null;
    tempDrawings = {};
    practiceRunId = null;
    replayBars = [];
    replayBase = null;
    replayFiner = [];
    replayNote = null;
    replayAnalysis = null;
    replayAnalysisError = null;
    replayAnalyzing = false;
    replayAnalyzeOn = false;
    if (wasPractice && !chart) void loadChart();
    if (replayIndicatorsChanged) {
      replayIndicatorsChanged = false;
      if (chart && !loading && shouldAnalyze(!!analysis, indicators?.keep_analysis ?? false)) void runAnalysis(true);
    }
  }

  function toggleReplay() {
    if (replay) exitReplay();
    else enterReplay();
  }

  function restartReplay(value: string) {
    if (!replay || !replayBars.length) return;
    const wall = Date.parse(value.length === 10 ? `${value}T00:00Z` : `${value}Z`) / 1000;
    const next = Replay.startAt(replayBars.map((b) => ({ t: b.t + replayOffset(b.t) })), wall, Replay.MIN_CONTEXT, replay.speed);
    if (next) {
      replay = next;
      replayNote = null;
      openPaperBook();
    }
  }

  function retimeReplay(base: Chart) {
    const s = replay;
    if (!s || practice) return;
    const next = Replay.seekTime(base.candles, Replay.cutoff(replayBars, s), s.speed, s.playing);
    if (!next) {
      replayNote = `No ${intervalLabel(base.interval)} candles reach the replay moment`;
      return;
    }
    replayFiner = s.forming != null && replayFiner.length ? replayFiner : (replayChart?.candles ?? []);
    replaySession++;
    replayBars = base.candles;
    replayBase = base;
    replayAnalysis = null;
    replayAnalysisError = null;
    replayNote = null;
    replay = next;
    openPaperBook(paperBook ? Paper.bookAccount(paperBook) : undefined);
    if (replayAnalyzeOn || indicators?.keep_analysis) void runReplayAnalysis(true);
  }

  function openPaperBook(account = Paper.blank(paper)) {
    paperBook = replay ? Paper.openBook(account, Replay.settled(replay)) : null;
    paperError = null;
    paperNotice = null;
  }

  $effect(() => {
    const cursor = replaySettled;
    if (cursor < 0) return;
    untrack(() => {
      if (!paperBook || !replay) return;
      const r = Paper.seekBook(paperBook, replayBars, cursor, symbol, paperInstr);
      paperBook = r.book;
      if (r.events.length) paperNotice = paperEventText(r.events);
    });
  });

  const paperAccount = $derived(replay ? (paperBook ? Paper.bookAccount(paperBook) : null) : paperLoaded ? paper : null);
  const paperMark = $derived(replay ? (replayChart ? replayChart.candles[replayChart.candles.length - 1].c : null) : (quote?.price ?? null));
  const liveBlock = $derived(Paper.liveBlock(quote?.session ?? null, quoteReading?.state ?? null, quote?.price ?? null));
  const paperMarketBlock = $derived(replay ? (Replay.isAtEnd(replay) ? "End of replay data, no next bar to fill at" : null) : liveBlock);
  const paperFills = $derived((paperAccount?.fills ?? []).filter((f) => f.symbol === symbol).map((f) => ({ t: f.time, side: f.side, price: f.price })));

  const paperAcctCcy = $derived(paperAccount ? Paper.currencyOf(paperAccount) : "USD");
  const paperInstCcy = $derived((replay ? replayChart : chart)?.meta.currency ?? quote?.currency ?? "USD");
  const paperRate = $derived(paperRateFor(paperInstCcy));
  const paperInstr = $derived({ currency: paperInstCcy, fx: paperRate });
  const paperCtx = $derived<Paper.Ctx>({ ...paperInstr, marks: paperMark != null ? { [symbol]: paperMark } : {}, rates: paperRate != null ? { [symbol]: paperRate } : {} });

  function paperRateFor(ccy: string): number | undefined {
    if (ccy === paperAcctCcy) return 1;
    return paperFx.key === `${ccy}>${paperAcctCcy}` ? (paperFx.rate ?? undefined) : undefined;
  }

  async function fetchFxPairs(pairs: string[]): Promise<Record<string, number>> {
    const got = await invoke<WatchQuote[]>("get_watch_quotes", { symbols: pairs });
    return Object.fromEntries(got.flatMap((w) => (w.quote ? [[w.symbol, w.quote.price]] : [])));
  }

  $effect(() => {
    const from = paperInstCcy;
    const to = paperAcctCcy;
    void quote?.price;
    if (!paperLoaded || from === to) return;
    let live = true;
    const key = `${from}>${to}`;
    liveRate(from, to, fetchFxPairs).then((rate) => {
      if (live && untrack(() => paperFx.key !== key || paperFx.rate !== rate)) paperFx = { key, rate };
    });
    return () => (live = false);
  });

  function paperEventText(events: Paper.BarEvent[]): string {
    return events
      .map((e) => (e.kind === "margin_call" ? `Margin call: closed ${e.fills.map((f) => `${f.qty} ${f.symbol} at ${f.price.toFixed(2)}`).join(", ")}` : e.kind === "fill" ? `Simulated ${e.order.side} ${e.fill.qty} ${e.fill.symbol} filled at ${e.fill.price.toFixed(2)}` : `Simulated ${e.order.side} ${e.order.qty} ${e.order.symbol} rejected: ${e.error}`))
      .join(". ");
  }

  async function loadPaper() {
    try {
      paper = await invoke<Paper.Account>("get_paper");
      paperList = await invoke<Paper.AccountList>("paper_accounts");
      paperLoaded = true;
    } catch (e) {
      paperError = `Could not load the simulated account: ${e}`;
    }
  }

  function savePaper(next: Paper.Account) {
    paper = next;
    paperWrite = paperWrite
      .then(() => invoke<Paper.Account>("save_paper", { account: next }))
      .then(
        () => {
          if (!replay && paperError?.startsWith("Could not save")) paperError = null;
        },
        (e) => {
          if (!replay) paperError = `Could not save the simulated account: ${e}`;
        },
      );
  }

  function setPaperAccount(next: Paper.Account) {
    if (replay) {
      if (paperBook) paperBook = Paper.updateBook(paperBook, next);
    } else savePaper(next);
  }

  function paperOrder(req: Paper.OrderRequest): boolean {
    const account = paperAccount;
    paperError = null;
    paperNotice = null;
    if (!account) return false;
    const offline = isCombo(req.symbol) || !replay ? needsLive(req.symbol, "Paper trading needs") : null;
    if (offline) {
      paperError = offline;
      return false;
    }
    let r: Paper.Outcome;
    if (replay) {
      if (req.kind === "market" && paperMarketBlock) {
        paperError = paperMarketBlock;
        return false;
      }
      const bar = replayBars[replay.cursor];
      r = Paper.placeOrder(account, req, bar.t, paperMark ?? bar.c, paperCtx);
    } else if (req.kind === "market") {
      if (liveBlock || !quote) {
        paperError = liveBlock ?? "No live quote yet";
        return false;
      }
      r = Paper.marketOrder(account, req.symbol, req.side, req.qty, quote.price, quoteTime(quote) ?? quote.market_time, req.bracket ?? null, paperCtx);
    } else {
      r = Paper.placeOrder(account, req, quote ? (quoteTime(quote) ?? quote.market_time) : 0, quote?.price ?? null, paperCtx);
    }
    if (!r.ok) {
      paperError = r.error;
      return false;
    }
    setPaperAccount(r.account);
    if (r.fill) paperNotice = `Simulated ${r.fill.side} ${r.fill.qty} ${r.fill.symbol} filled at ${r.fill.price.toFixed(2)}`;
    else if (r.order) paperNotice = r.order.kind === "market" ? "Simulated market order queued for the next bar's open" : `Simulated ${Paper.KIND_LABEL[r.order.kind].toLowerCase()} order placed`;
    return true;
  }

  $effect(() => {
    const c = chart;
    if (!c || replay) return;
    untrack(() => fireChartAlerts((list) => ChartAlertRules.due(list, c.meta.symbol, c.interval, c.candles, clockFor(c.meta))));
  });

  const paperLines = $derived(Paper.orderLines(paperAccount, symbol));

  function paperMove(id: string, price: number) {
    if (!paperAccount) return;
    const r = Paper.moveOrder(paperAccount, id, price);
    paperNotice = null;
    paperError = r.ok ? null : r.error;
    if (r.ok) {
      setPaperAccount(r.account);
      paperNotice = `Simulated order moved to ${price >= 1 ? price.toFixed(2) : price.toFixed(4)}`;
    }
  }

  function paperCancel(id: number) {
    if (paperAccount) setPaperAccount(Paper.cancelOrder(paperAccount, id));
  }

  function paperCosts(costs: Paper.Costs, margin: { leverage: number; maintenance_pct: number }) {
    if (!paperAccount) return;
    const r = Paper.setCosts(paperAccount, costs);
    const m = r.ok ? Paper.setMargin(r.account, margin.leverage, margin.maintenance_pct) : r;
    if (!m.ok) paperError = m.error;
    else {
      paperError = null;
      setPaperAccount(m.account);
      paperNotice = "Simulation settings saved";
    }
  }

  async function paperAccountOp(command: string, args: Record<string, unknown>, notice: string) {
    paperError = null;
    try {
      await paperWrite;
      paperList = await invoke<Paper.AccountList>(command, args);
      paper = await invoke<Paper.Account>("get_paper");
      paperNotice = notice;
    } catch (e) {
      paperError = `${e}`;
    }
  }

  async function paperReset(startingCash: number) {
    if (!paperAccount) return;
    const costs = paperAccount.costs;
    const r = Paper.reset(paperAccount, startingCash);
    if (!r.ok) {
      paperError = r.error;
      return;
    }
    paperError = null;
    if (replay) {
      openPaperBook(r.account);
      paperNotice = "Replay session account reset";
      return;
    }
    try {
      await paperWrite;
      paper = await invoke<Paper.Account>("reset_paper", { startingCash, costs });
      paperNotice = "Simulated account reset";
    } catch (e) {
      paperError = `Could not reset the simulated account: ${e}`;
    }
  }

  $effect(() => {
    const q = quote;
    void paperFx;
    if (!q || liveBlock) return;
    untrack(() => {
      if (!paperLoaded || !(paper.positions.length || paper.orders.some((o) => o.symbol === q.symbol))) return;
      const t = quoteTime(q);
      const rate = paperRateFor(q.currency);
      if (t == null || rate == null) return;
      const r = Paper.processPrice(paper, q.symbol, q.price, t, { currency: q.currency, fx: rate });
      if (r.account === paper) return;
      savePaper(r.account);
      if (!replay && r.events.length) paperNotice = paperEventText(r.events);
    });
  });

  function chartWhen(t: number): string {
    const c = mainChart;
    return c ? fullTime(t, displayOffset(t, chartTimeZone, { timezone: c.meta.timezone, gmtoffset: c.meta.gmtoffset }, c.interval), c.interval) : "";
  }

  function paperWhen(t: number): string {
    if (replay) return replayWhen(t);
    return fullTime(t, localOffset(t), "1m");
  }

  function replayUpdate(next: (s: Replay.ReplayState) => Replay.ReplayState) {
    if (replay) replay = next(replay);
  }

  $effect(() => {
    if (!replayPlaying) return;
    let last = performance.now();
    const id = setInterval(() => {
      const t = performance.now();
      replayUpdate((s) => Replay.tick(s, t - last));
      last = t;
    }, 40);
    return () => clearInterval(id);
  });

  $effect(() => {
    if (replaySettled < 0) return;
    untrack(() => {
      if (replayAnalyzeOn || indicators?.keep_analysis) void runReplayAnalysis(true);
    });
  });

  $effect.pre(() => {
    if (replay && view !== "chart" && view !== "technicals" && (practice || view !== "paper")) view = "chart";
    if (replay) backtestOpen = false;
    if (backtestOpen) backtestMarks = true;
    else if (view !== "chart") backtestMarks = false;
  });

  async function runReplayAnalysis(background = false) {
    if (!replay) return;
    if (!background) replayAnalyzing = true;
    if (replayAnalysisBusy) {
      replayAnalysisAgain = true;
      return;
    }
    replayAnalysisBusy = true;
    const session = replaySession;
    const req = practice
      ? { symbol: practice.symbol, range: Practice.PERIOD_RANGE, interval: practice.setup.interval, extended: false }
      : analyzeArgs(replayBase);
    try {
      let until: number;
      do {
        replayAnalysisAgain = false;
        if (!replay || session !== replaySession) return;
        until = replayBars[Replay.settled(replay)].t;
        try {
          const a = await invoke<Analysis>("analyze", { ...req, until });
          if (!replay || session !== replaySession) return;
          if (a.as_of <= replayBars[Replay.settled(replay)].t) {
            replayAnalysis = { ...a, interval: replayBase?.interval ?? a.interval };
            replayAnalysisError = null;
          }
        } catch (e) {
          if (session === replaySession) replayAnalysisError = String(e);
        }
      } while (replayAnalysisAgain || (replay && session === replaySession && replayBars[Replay.settled(replay)].t !== until));
    } finally {
      replayAnalysisBusy = false;
      if (session === replaySession) replayAnalyzing = false;
      else if (replayAnalysisAgain) void runReplayAnalysis(true);
    }
  }

  const activeAnalysis = $derived(analysis && analysisKey === cacheKey() ? analysis : null);
  const shownAnalysis = $derived(replay ? shownReplayAnalysis : activeAnalysis);
  const techAnalysis = $derived(shownAnalysis && quiz && quiz.mode !== "move" && quizGuess == null ? { ...shownAnalysis, patterns: [] } : shownAnalysis);
  const chartAnalysis = $derived(techAnalysis && indicators ? { ...techAnalysis, patterns: techAnalysis.patterns.filter((p) => patternPicked(indicators!, "patterns", p.kind)) } : techAnalysis);
  const chartPatterns = $derived.by(() => {
    const a = techAnalysis;
    if (!a || !indicators || (quiz && quiz.mode !== "move" && quizGuess == null)) return [];
    return detectChartPatterns(mainChart?.candles.filter((c) => c.t <= a.as_of) ?? [], chartPatternKinds(indicators), prefs.pattern_min_bars);
  });
  const gapRates = $derived.by(() => {
    const a = techAnalysis;
    if (!a || !indicators || (quiz && quiz.mode !== "move" && quizGuess == null)) return [];
    return gapRatesFor(mainChart?.candles.filter((c) => c.t <= a.as_of) ?? [], chartPatternKinds(indicators));
  });
  let patternFocus = $state<{ from: number; to: number } | null>(null);
  const mainChart = $derived(replay ? replayChart : chart);
  let ticked = $state.raw<{ from: Chart; chart: Chart } | null>(null);
  const liveChart = $derived(prefs.live_candles && ticked && ticked.from === chart ? ticked.chart : chart);
  const grewBy = volumeGrowth();
  function tickChart() {
    const grew = quote ? grewBy(quote) : 0;
    if (!prefs.live_candles || !chart || !quote || practice) return;
    const base = ticked?.from === chart ? ticked.chart : chart;
    const next = withQuote(base, quote, grew);
    if (next !== base) ticked = { from: chart, chart: next };
  }
  function takeLive(quotes: Quote[]) {
    liveAt = Date.now();
    setQuote({ quote: quotes[quotes.length - 1], error: null, updated_at: Math.floor(Date.now() / 1000) });
    tickChart();
    refreshChart();
  }
  $effect(() => (pair ? undefined : watchLive("chart", [symbol], persist ? undefined : takeLive)));
  const split = $derived(layout.split && !practice);
  const analysisOffset = $derived(
    techAnalysis && mainChart
      ? displayOffset(techAnalysis.as_of, chartTimeZone, { timezone: mainChart.meta.timezone, gmtoffset: mainChart.meta.gmtoffset }, techAnalysis.interval)
      : (mainChart?.meta.gmtoffset ?? 0),
  );
  const chartFundamentals = $derived(practice ? [] : Replay.known(fundamentalPoints(earnings), (p) => p.t, replayCutoff));
  const chartEarnings = $derived(dots.earnings && !practice ? (replay ? Replay.known(earnings?.history ?? [], (e) => e.reported, replayCutoff) : earnings?.history) : []);
  const chartRatings = $derived(dots.analysts && !practice ? (replay ? Replay.known(ratingChanges, (r) => r.date, replayCutoff) : ratingChanges) : []);
  const chartNews = $derived(dots.news && !practice ? (replay ? Replay.known(news ?? [], (a) => a.published, replayCutoff) : news) : []);
  const backtestKey = $derived(backtestRun && (backtestRun.from || backtestRun.to) ? `${symbol}|${interval}|${chartExtended}|${chartOvernight}|${backtestRun.from}|${backtestRun.to}` : null);
  let backtestHeld: { run: BacktestRun | null; sig: string; candles: readonly Candle[] } | null = null;
  const backtestCandles = $derived.by((): readonly Candle[] => {
    if (backtestKey) return backtestBars?.key === backtestKey ? backtestBars.candles : [];
    const c = mainChart?.candles ?? [];
    const sig = `${symbol}|${interval}|${c.length}|${c[0]?.t}|${c[0]?.c}|${c[c.length - 1]?.t}`;
    if (backtestHeld?.run !== backtestRun || backtestHeld.sig !== sig) backtestHeld = { run: backtestRun, sig, candles: c };
    return backtestHeld.candles;
  });
  const pineContext = $derived(mainChart ? { symbol: mainChart.meta.symbol, interval: mainChart.interval, timezone: mainChart.meta.timezone } : undefined);
  let backtestOut = $state.raw<{ report: Backtest.Report | null; unfiltered: number | null; error: string | null }>({ report: null, unfiltered: null, error: null });
  let backtestRunning = $state(false);
  let backtestWorker: Worker | undefined;
  let backtestSent: readonly Candle[] | null = null;
  let backtestJob = 0;
  const backtestLowerKey = $derived(backtestRun?.intrabar?.on && backtestCandles.length && mainChart ? intrabarKey(backtestRun.intrabar, mainChart.meta.symbol, interval, !!mainChart.extended, backtestCandles) : null);
  $effect(() => {
    const run = backtestRun;
    const candles = backtestCandles;
    const lowerKey = backtestLowerKey;
    const held = backtestLower;
    untrack(() => {
      const id = ++backtestJob;
      if (backtestRunning) {
        backtestWorker?.terminate();
        backtestWorker = undefined;
        backtestRunning = false;
      }
      if (!run || !mainChart || !candles.length) return void (backtestOut = { report: null, unfiltered: null, error: null });
      if (lowerKey && held?.key !== lowerKey) return;
      const lower = lowerKey ? held!.data : null;
      if (!backtestWorker) {
        backtestWorker = new Worker(new URL("./lib/backtest/backtestWorker.ts", import.meta.url), { type: "module" });
        backtestSent = null;
        backtestSentLower = null;
      }
      backtestWorker.onmessage = (e: MessageEvent<BacktestDone>) => {
        if (e.data.id !== backtestJob) return;
        backtestRunning = false;
        backtestOut = { report: e.data.report, unfiltered: e.data.unfiltered, error: e.data.error };
      };
      backtestWorker.onerror = (e) => {
        backtestWorker?.terminate();
        backtestWorker = undefined;
        backtestRunning = false;
        backtestSent = null;
        backtestSentLower = null;
        backtestOut = { report: null, unfiltered: null, error: e.message || "The backtest could not start. Run it again, or restart tickr if it keeps failing." };
      };
      backtestRunning = true;
      const meta = mainChart.meta;
      const post = (ctx: PineContext | undefined) => {
        if (id !== backtestJob || !backtestWorker) return;
        const job: BacktestJob = { id, ...$state.snapshot({ rules: run.rules, inputs: run.inputs, base: run.base ?? null, ctx, clock: clockFor(meta) }) };
        if (candles !== backtestSent) job.candles = candles as Candle[];
        if (lower) {
          job.useIntrabar = true;
          if (lower !== backtestSentLower) job.intrabar = lower.bars;
          backtestSentLower = lower;
        }
        backtestWorker.postMessage(job);
        backtestSent = candles;
      };
      if (typeof run.rules === "string") void pineContextFor(run.rules, run.inputs, pineContext ?? {}, candles, mainChart.extended).then(post);
      else post(pineContext);
    });
  });
  const backtestReport = $derived(backtestOut.report);

  async function loadBacktestBars(key: string, run: BacktestRun) {
    const base = cache.get(cacheKey())?.chart;
    if (!base) return;
    const mine = ++backtestSeq;
    backtestBusy = true;
    backtestNote = null;
    const span = Backtest.dateWindow(run.from, run.to, base.meta.gmtoffset);
    const w = { start: span.start, end: Math.min(span.end, Math.floor(Date.now() / 1000) + 86_400) };
    let bars: Candle[] = [];
    try {
      bars = await invoke<Candle[]>("get_bars", { symbol: base.meta.symbol, interval: base.interval, start: w.start, end: w.end, extended: base.extended ?? false });
    } catch (e) {
      backtestNote = String(e);
    }
    if (mine !== backtestSeq) return;
    const candles = Backtest.mergeBars(bars ?? [], base.candles, w.start, w.end);
    if (candles.length) backtestNote = null;
    backtestBars = { key, candles: aggregateChart({ ...base, candles }, interval).candles };
    backtestBusy = false;
  }

  let deltaLower = $state.raw<{ key: string; bars: Candle[] } | null>(null);
  const deltaLowerOn = $derived(studies.vdelta || studies.cvd || studySettings.extras.some((x) => x.study === "vdelta" || x.study === "cvd"));
  const deltaLowerKey = $derived(deltaLowerOn && mainChart?.candles.length ? intrabarKey({ on: true, tf: "auto" }, mainChart.meta.symbol, interval, !!mainChart.extended, mainChart.candles) : null);

  $effect(() => {
    const key = deltaLowerKey;
    untrack(() => {
      if (!key || deltaLower?.key === key || !mainChart) return;
      void intrabarFor(mainChart.meta.symbol, mainChart.candles, { on: true, tf: "auto" })
        .catch(() => null)
        .then((data) => {
          if (deltaLowerKey === key) deltaLower = { key, bars: data?.bars ?? [] };
        });
    });
  });

  async function intrabarFor(sym: string, candles: readonly Candle[], setting: IntrabarSetting): Promise<IntrabarData | null> {
    const base = cache.get(cacheKey())?.chart ?? mainChart;
    if (!base) return null;
    const extended = (base.extended ?? false) && !/(d|wk|mo)$/.test(interval);
    return loadIntrabar((tf, start, end) => invoke<Candle[]>("get_bars", { symbol: sym, interval: tf, start, end, extended }), candles, interval, setting);
  }

  $effect(() => {
    const key = backtestLowerKey;
    untrack(() => {
      if (!key) {
        backtestLowerSeq++;
        backtestLowerBusy = false;
        return;
      }
      if (backtestLower?.key === key || !mainChart) return;
      const mine = ++backtestLowerSeq;
      backtestLowerBusy = true;
      void intrabarFor(mainChart.meta.symbol, backtestCandles, backtestRun!.intrabar!)
        .catch(() => null)
        .then((data) => {
          if (mine !== backtestLowerSeq) return;
          backtestLower = { key, data };
          backtestLowerBusy = false;
        });
    });
  });

  async function backtestBarsFor(sym: string, from: string, to: string): Promise<Candle[]> {
    const base = cache.get(cacheKey())?.chart;
    if (!base) throw new Error("No chart loaded");
    const own = sym === base.meta.symbol ? base.candles : [];
    const meta = sym === base.meta.symbol ? base.meta : await symbolMeta(sym).catch(() => ({ ...base.meta, symbol: sym }));
    const span = from || to ? Backtest.dateWindow(from, to, meta.gmtoffset) : { start: base.candles[0]?.t ?? 0, end: (base.candles[base.candles.length - 1]?.t ?? 0) + 1 };
    const w = { start: span.start, end: Math.min(span.end, Math.floor(Date.now() / 1000) + 86_400) };
    let bars: Candle[] = [];
    try {
      bars = await invoke<Candle[]>("get_bars", { symbol: sym, interval: base.interval, start: w.start, end: w.end, extended: base.extended ?? false });
    } catch (e) {
      if (!own.length) throw e;
    }
    const candles = Backtest.mergeBars(bars ?? [], own, w.start, w.end);
    return aggregateChart({ ...base, meta, candles }, interval).candles;
  }

  $effect(() => {
    const key = backtestKey;
    if (!key || replay || !chart || loading) return;
    if (untrack(() => backtestBars?.key) === key) return;
    untrack(() => void loadBacktestBars(key, backtestRun!));
  });
  const chartFills = $derived(practice ? Practice.markers(practiceResult, replayBars) : backtestMarks && backtestReport && !replay ? Backtest.markers(backtestReport) : paperFills);

  function analyzeArgs(shown: Chart | null) {
    const custom = isCustom(interval) && shown?.interval === interval;
    return { symbol, range, interval: baseFor(interval, range) ?? interval, extended: chartExtended, overnight: chartOvernight, candles: custom || pair || olderKept.has(cacheKey()) ? shown?.candles : undefined };
  }

  /** Runs the local technical analysis on the chart on screen. */
  async function runAnalysis(background = false) {
    if (replay) {
      replayAnalyzeOn = true;
      return runReplayAnalysis(background);
    }
    if (!chart || (background && loading)) return;
    const mine = ++analysisSeq;
    const key = cacheKey();
    analyzing = !background;
    analysisError = null;
    try {
      const args = analyzeArgs(chart);
      const own = args.candles && olderOwn.has(key) ? Scrollback.ownCandles(args.candles, olderOwn.get(key)) : null;
      let a = await invoke<Analysis>("analyze", own ? { ...args, candles: own } : args);
      if (own) {
        const full = await invoke<Analysis>("analyze", args).catch(() => null);
        if (full) a = Scrollback.withSeries(a, full);
      }
      if (mine !== analysisSeq || key !== cacheKey()) return;
      analysis = { ...a, interval: chart?.interval ?? a.interval };
      analysisKey = key;
    } catch (e) {
      if (mine === analysisSeq) analysisError = String(e);
    } finally {
      if (mine === analysisSeq) analyzing = false;
    }
  }

  /** Drops results; the Analyze button shows again. */
  function clearAnalysis() {
    analysisSeq++;
    analysis = null;
    analysisKey = "";
    analyzing = false;
    analysisError = null;
    patternFocus = null;
  }

  async function saveIndicators(config: IndicatorConfig) {
    indicators = await invoke<IndicatorConfig>("set_indicators", { config });
    if (replay) {
      replayIndicatorsChanged = true;
      if (replayAnalyzeOn || indicators.keep_analysis) void runReplayAnalysis(true);
      return;
    }
    if (chart && !loading && shouldAnalyze(!!analysis, indicators.keep_analysis)) void runAnalysis(true);
  }

  async function savePreset(name: string, extra: IndicatorPreset["extra"]) {
    indicatorPresets = await invoke<IndicatorPreset[]>("save_indicator_preset", { name, extra });
  }

  async function deletePreset(name: string) {
    indicatorPresets = await invoke<IndicatorPreset[]>("delete_indicator_preset", { name });
  }

  async function renamePreset(from: string, to: string) {
    indicatorPresets = await invoke<IndicatorPreset[]>("rename_indicator_preset", { from, to });
  }

  let mergingAnalyze = false;
  $effect(() => {
    const c = indicators;
    if (!c || !hasAnalyzeLines(c) || mergingAnalyze) return;
    untrack(() => {
      mergingAnalyze = true;
      const m = mergeAnalyze(c, $state.snapshot(studies), $state.snapshot(studySettings));
      setStudies(m.on, m.settings);
      saveIndicators(m.config).catch(console.warn).finally(() => (mergingAnalyze = false));
    });
  });

  async function pickSymbol(next: string): Promise<string | null> {
    if (navigating) return "Still switching symbol";
    picking++;
    try {
      const error = await switchSymbol(next, true);
      if (!error && linkSymbol) emit(LINK_EVENT, { from: windowId, kind: "symbol", symbol }).catch(console.warn);
      return error;
    } finally {
      picking--;
    }
  }

  async function navigate(move: (h: History, current: string) => Move | null) {
    const m = navigating || picking ? null : move(history, symbol);
    if (!m) return;
    navigating = true;
    try {
      const error = await switchSymbol(m.to);
      if (error) showFailure(`Could not open ${m.to}: ${error}`);
      else history = m.history;
    } finally {
      navigating = false;
    }
  }

  let pickSeq = 0;
  let pickedSeq = 0;

  function restoreBackendSymbol() {
    if (!persist || pair) return;
    const at = pickedSeq;
    invoke("set_symbol", { symbol }).then(() => {
      if (at !== pickedSeq) restoreBackendSymbol();
    }, console.warn);
  }

  async function switchSymbol(next: string, record = false): Promise<string | null> {
    const mine = ++pickSeq;
    try {
      const combo = parseFormula(next);
      const text = next.trim().toUpperCase().replace(/\s+/g, "");
      let both = isCombo(text);
      const offline = isCsvSymbol(next) || isEconSymbol(next);
      let state: QuoteState | null = offline ? { quote: null, error: null, updated_at: Date.now() / 1000 } : null;
      if (!offline && !both) {
        try {
          state = persist ? await invoke<QuoteState>("set_symbol", { symbol: next }) : await ownQuote(next);
        } catch (e) {
          if (!combo) throw e;
          await fetchChart(text, { range, interval: baseFor(interval, range) ?? interval, extended: chartExtended, overnight: chartOvernight });
          if (!isCombo(text)) throw e;
          both = true;
        }
      }
      if (mine < pickedSeq) {
        if (state) restoreBackendSymbol();
        return null;
      }
      pickedSeq = mine;
      if (state) qs = state;
      exitReplay();
      const from = symbol;
      symbol = both ? text : (qs.quote?.symbol ?? next.toUpperCase());
      if (record) history = visit(history, from, symbol);
      recent = pushRecent(recent, symbol);
      const remembered = prefs.symbol_memory ? storedView(localStorage, symbol) : null;
      if (remembered) restoreView(remembered);
      clearAnalysis();
      logo = undefined;
      loadChart();
      analyst = undefined;
      earnings = undefined;
      ratingChanges = [];
      stats = undefined;
      financials = undefined;
      financialsSym = "";
      financialsError = null;
      options = undefined;
      if (both || offline) {
        news = [];
        return null;
      }
      loadLogo();
      loadAnalyst();
      loadEarnings();
      loadRatingChanges();
      loadStats();
      if (view === "stats") loadFinancials();
      loadNews();
      if (view === "options") loadOptions();
      return null;
    } catch (e) {
      return mine < pickedSeq ? null : String(e);
    }
  }

  async function saveWatchlist(next: string[]) {
    watchlist = next;
    watchlist = await invoke<string[]>("set_watchlist", { symbols: next }).catch(() => next);
    groups = groups.map((g) => ({ ...g, symbols: g.symbols.filter((s) => watchlist.includes(s)) }));
  }

  async function saveGroups(next: Group[]) {
    groups = next;
    groups = await invoke<Group[]>("set_groups", { groups: next }).catch(() => next);
  }

  function saveSort(next: WatchlistSort) {
    watchlistSort = next;
    invoke("set_watchlist_sort", { sort: next }).catch(console.warn);
  }

  function saveWatchlistLayout(next: WatchlistView) {
    watchlistLayout = next;
    invoke("set_watchlist_view", { view: next }).catch(console.warn);
  }

  function saveWatchlistColumns(next: WatchlistColumns) {
    watchlistColumns = next;
    invoke("set_watchlist_columns", { columns: next }).catch(console.warn);
  }

  function saveScreenColumns(next: string[]) {
    screenColumns = next;
    invoke("set_screen_columns", { columns: next }).catch(console.warn);
  }

  async function saveScreen(name: string, rules: ScreenRule[]): Promise<string | undefined> {
    try {
      screens = await invoke<SavedScreen[]>("save_screen", { name, rules });
    } catch (e) {
      return String(e);
    }
  }

  async function deleteScreen(name: string) {
    screens = await invoke<SavedScreen[]>("delete_screen", { name }).catch(() => screens);
  }

  function toggleStar() {
    toggleWatched(symbol);
  }

  function toggleWatched(next: string) {
    if (needsLive(next, "") && !watchlist.includes(next)) return;
    saveWatchlist(watchlist.includes(next) ? watchlist.filter((s) => s !== next) : [...watchlist, next]);
  }

  async function openSymbol(next: string) {
    const error = await pickSymbol(next);
    if (error) showFailure(`Could not open ${next}: ${error}`);
  }

  function showFailure(text: string) {
    clearTimeout(statusTimer);
    refreshStatus = { text, error: true };
    statusTimer = setTimeout(() => (refreshStatus = null), 10_000);
  }

  async function openWatched(next: string) {
    view = "chart";
    if (next !== symbol) await openSymbol(next);
  }

  function setRange(r: string) {
    if (r === range) return;
    exitReplay();
    range = r;
    interval = validInterval(range, interval);
    clearAnalysis();
    if (persist)
      chartSettingsWrite = chartSettingsWrite
        .then(() => invoke<void>("set_range", { range: r }))
        .catch(console.warn);
    loadChart();
  }

  function changeInterval(next: string) {
    if (next === interval) return;
    if (practice) exitReplay();
    applyInterval(next);
    clearAnalysis();
    loadChart(true, false, !!replay);
  }

  function restoreView(v: SymbolView) {
    if (v.mode !== mode) {
      mode = v.mode;
      if (persist) invoke("set_chart_mode", { mode: v.mode }).catch(console.warn);
    }
    if (v.interval !== interval) applyInterval(v.interval);
  }

  $effect(() => {
    if (prefs.symbol_memory && symbol && !practice && !replay) storeView(localStorage, symbol, { interval, mode });
  });

  function applyInterval(next: string) {
    const r = Scrollback.rangeFor(range, next);
    const moved = r !== range;
    range = r;
    interval = validInterval(range, next);
    const saved = interval;
    if (isCustom(saved)) recentIntervals = pushRecent(recentIntervals, saved);
    if (persist)
      chartSettingsWrite = chartSettingsWrite
        .then(() => (moved ? invoke<void>("set_range", { range: r }) : undefined))
        .then(() => invoke<void>("set_interval", { interval: saved }))
        .catch(console.warn);
  }

  async function loadMarket(manual = false) {
    marketError = null;
    marketLoading = true;
    try {
      market = await invoke<Market>("get_market");
    } catch (e) {
      if (!manual || !market) marketError = String(e);
      return String(e);
    } finally {
      marketLoading = false;
    }
  }

  const today = $derived(localDay(new Date(now * 1000)));
  const eventsRange = $derived(weekRange(today, eventsWeek));
  const shownEvents = $derived(events?.start === eventsRange.start ? events : undefined);

  async function loadEvents(force = false, manual = false) {
    const mine = ++eventsSeq;
    const start = eventsRange.start;
    eventsError = null;
    eventsLoading = true;
    try {
      const r = await invoke<EventsReport>("get_events", { force, start });
      eventsCache.set(r.start, r);
      if (mine === eventsSeq) events = r;
    } catch (e) {
      if ((!manual || !events) && mine === eventsSeq) eventsError = String(e);
      return String(e);
    } finally {
      if (mine === eventsSeq) eventsLoading = false;
    }
  }

  function showEventsWeek(offset: number) {
    eventsWeek = offset;
    events = eventsCache.get(weekRange(today, offset).start);
  }

  $effect(() => {
    void eventsRange.start;
    untrack(() => {
      if (view === "events" && eventsTab !== "watchlist") loadEvents();
    });
  });

  async function loadWatchCalendar(force = false, manual = false) {
    const mine = ++watchCalSeq;
    watchCalError = null;
    watchCalLoading = true;
    try {
      const r = await invoke<WatchDates[]>("get_watch_calendar", { force });
      if (mine === watchCalSeq) {
        watchCal = r;
        watchCalAt = Date.now() / 1000;
      }
    } catch (e) {
      if ((!manual || !watchCal) && mine === watchCalSeq) watchCalError = String(e);
      return String(e);
    } finally {
      if (mine === watchCalSeq) watchCalLoading = false;
    }
  }

  function loadEventsView() {
    if (eventsTab !== "economic") loadWatchCalendar();
    if (eventsTab !== "watchlist") loadEvents();
  }

  function showEventsTab(tab: EventsTab) {
    eventsTab = tab;
    loadEventsView();
  }

  function saveEventFilter(next: EventFilter) {
    eventFilter = next;
    eventFilterWrite = eventFilterWrite
      .then(() => invoke<EventFilter>("set_event_filter", { filter: next }))
      .then((saved) => {
        savedEventFilter = saved;
      })
      .catch((e) => {
        console.warn(e);
        eventFilter = savedEventFilter;
      });
  }

  function toggleEvents() {
    view = view === "events" ? "chart" : "events";
    if (view === "events") loadEventsView();
  }

  async function loadOptions(date?: number, manual = false) {
    const mine = ++optionsSeq;
    const sym = symbol;
    optionsError = null;
    optionsLoading = true;
    try {
      const o = await invoke<Options>("get_options", { symbol: sym, date: date ?? null });
      if (mine === optionsSeq && sym === symbol) options = o;
    } catch (e) {
      if ((!manual || !options) && mine === optionsSeq && sym === symbol) optionsError = String(e);
      return String(e);
    } finally {
      if (mine === optionsSeq) optionsLoading = false;
    }
  }

  const keyTip = (label: string, key: string) => (key ? `${label} (${keyLabel(key)})` : label);

  function toggleOptions() {
    view = view === "options" ? "chart" : "options";
    if (view === "options") loadOptions();
  }

  function toggleMarket() {
    view = view === "market" ? "chart" : "market";
    if (view === "market") loadMarket();
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    refreshStatus = null;
    clearTimeout(statusTimer);
    const activeView = view;
    const context = refreshContext;
    const quoteDone = new Promise<string | undefined>((resolve) => {
      finishQuote = (error) => {
        clearTimeout(refreshTimer);
        finishQuote = undefined;
        resolve(error);
      };
      refreshTimer = setTimeout(() => finishQuote?.("Quote refresh timed out"), 15_000);
    });
    if (persist) invoke("refresh_quote").catch((e) => finishQuote?.(String(e)));
    else void pollOwn();
    const chartDone = loadChart(true, true);
    for (const v of extraViews) void v?.load(true);
    let panelDone: Promise<string | void>;
    switch (pair && activeView in PAIR_BLOCKED ? "chart" : activeView) {
      case "news": panelDone = newsScope === "symbol" ? loadNews(true) : loadFeed(newsScope, [...feedSymbols], true); break;
      case "earnings": panelDone = loadEarnings(true); break;
      case "stats": panelDone = Promise.all([loadStats(true), loadFinancials(true)]).then(([a, b]) => a ?? b); break;
      case "analysts": panelDone = Promise.all([loadAnalyst(true), loadRatingChanges(true)]).then((errors) => errors.find(Boolean)); break;
      case "events": panelDone = eventsTab === "watchlist" ? loadWatchCalendar(true, true) : eventsTab === "calendar" ? Promise.all([loadEvents(true, true), loadWatchCalendar(true, true)]).then((errors) => errors.find(Boolean)) : loadEvents(true, true); break;
      case "market": panelDone = loadMarket(true); break;
      case "options": panelDone = loadOptions(options?.expiry ?? undefined, true); break;
      case "ownership": panelDone = Promise.resolve(ownershipView?.refresh()); break;
      case "watchlist": panelDone = watchlistView?.refresh() ?? Promise.resolve(); break;
      case "portfolio": panelDone = portfolioView?.refresh() ?? Promise.resolve(); break;
      default: panelDone = chartDone;
    }
    const panelError = (await Promise.all([panelDone, quoteDone, chartDone]))[0];
    refreshing = false;
    if (context !== refreshContext) return;
    refreshStatus = refreshOutcome(activeView, panelError || undefined);
    if (!refreshStatus.error) statusTimer = setTimeout(() => (refreshStatus = null), 3_000);
  }

  function setScale(s: ChartScale) {
    scale = s;
    if (persist) invoke("set_chart_scale", { scale: s }).catch(console.warn);
  }

  function saveChartExtended(enabled: boolean) {
    if (enabled === chartExtended) return;
    if (range === "1d") exitReplay();
    chartExtended = enabled;
    invoke("set_chart_extended_hours", { enabled }).catch(console.warn);
    if (range === "1d") loadChart(true);
  }

  function saveChartOvernight(enabled: boolean) {
    if (range === "1d") exitReplay();
    chartOvernight = enabled;
    invoke("set_chart_overnight", { enabled }).catch(console.warn);
    if (range === "1d") loadChart(true);
  }

  function saveShadeSessions(enabled: boolean) {
    shadeSessions = enabled;
    invoke("set_chart_shade_sessions", { enabled }).catch(console.warn);
  }

  function saveChartTimeZone(zone: ChartTimeZone) {
    chartTimeZone = zone;
    invoke("set_chart_time_zone", { zone }).catch(console.warn);
  }

  function saveLayout(patch: Partial<ChartLayout>) {
    const next = { ...layout, ...patch };
    if (!next.split || !next.sync_range) syncWindow = null;
    if (!next.split) syncHover = null;
    if (next.split && view !== "chart") view = "chart";
    if (patch.interval && isCustom(patch.interval)) recentIntervals = pushRecent(recentIntervals, patch.interval);
    layout = next;
    if (persist) layoutWrite = layoutWrite.then(() => invoke<ChartLayout>("set_chart_layout", { layout: next })).then(() => undefined, console.warn);
  }

  function saveGrid(next: GridState) {
    grid = next;
    if (persist) storeGrid(localStorage, next);
  }

  function chooseGrid(id: string) {
    saveGrid({ ...grid, grid: id });
    saveLayout({ split: true, orientation: orientationOf(id) });
  }

  function savePane(i: number, patch: Partial<ExtraPane>) {
    if (patch.interval && isCustom(patch.interval)) recentIntervals = pushRecent(recentIntervals, patch.interval);
    saveGrid(withPane(grid, i, patch));
  }

  let layoutsView: Layouts | undefined = $state();

  function captureSetup(): ChartSetup {
    return cleanSetup({
      symbol,
      range,
      interval,
      mode,
      studies: $state.snapshot(studies),
      study_settings: $state.snapshot(studySettings),
      panes: $state.snapshot(studyPanes),
      split: layout.split,
      sync_range: layout.sync_range,
      grid: $state.snapshot(grid),
      pine_on: pineScripts.list.filter((s) => s.on).map((s) => s.id),
    })!;
  }

  async function applySetup(s: ChartSetup): Promise<string | null> {
    if (practice) return "Exit practice first";
    if (s.symbol !== symbol) {
      const error = await pickSymbol(s.symbol);
      if (error) return error;
    }
    setRange(s.range);
    changeInterval(s.interval);
    if (s.mode !== mode) setMode(s.mode);
    view = "chart";
    for (const st of STUDIES) if (studies[st.id] !== (s.studies[st.id] === true)) toggleStudy(st.id, s.studies[st.id] === true);
    changeSettings((x) => Object.assign(x, structuredClone(s.study_settings)));
    setPanes(structuredClone(s.panes));
    setPineScripts(pineFlags(pineScripts.list, s.pine_on));
    saveGrid(structuredClone(s.grid));
    saveLayout({ split: s.split, sync_range: s.sync_range, orientation: orientationOf(s.grid.grid) });
    return null;
  }

  function hoverFrom(source: Pane, t: number | null) {
    if (t != null) syncHover = { source, t };
    else if (syncHover?.source === source) syncHover = null;
  }

  const DOCKABLE = new Set(["technicals", "watchlist", "analysts", "earnings", "stats", "market", "events", "options", "ownership", "news", "portfolio", "order_book"]);
  const DOCK_MIN = 280;

  function stored(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function store(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
  }

  let dockWidth = $state(Math.max(DOCK_MIN, Number(stored("tickr.dockWidth")) || 440));
  let dockDrag: { x: number; w: number } | null = null;
  const docked = $derived(DOCKABLE.has(view));
  let watchOn = $state(stored("tickr.watchRail") !== "0");
  const watchShown = $derived(watchOn && !practice && view !== "watchlist");
  let lastSide = $state<Side>("watch");
  let chartCompare = $state(false);
  let chartGoto = $state(false);
  const showSecond = $derived(split && view === "chart");
  const gridDef = $derived(gridOf(grid.grid));
  const manyCharts = $derived(view === "chart" && layout.split && chartCount(gridDef) > 2);
  const shownPanes = $derived(showSecond ? extraPanes(grid, chartCount(gridDef)) : []);
  const gridStyle = $derived(shownPanes.length > 1 ? `grid-template-columns: repeat(${gridDef.cols}, minmax(0, 1fr)); grid-template-rows: repeat(${gridDef.rows}, minmax(0, 1fr)); --main-rows: ${gridDef.mainRows}` : undefined);

  function setWatchRail(on: boolean) {
    watchOn = on;
    if (on) lastSide = "watch";
    store("tickr.watchRail", on ? "1" : "0");
  }

  function toggleWatchRail() {
    if (view === "watchlist") {
      view = "chart";
      setWatchRail(true);
    } else setWatchRail(!watchOn || (watchShown && !sides.watch));
  }

  const flip = (v: RefreshView) => (view = view === v ? "chart" : v);

  const RAIL_PICK: Record<RailId, () => void> = {
    technicals: () => flip("technicals"),
    indicators: () => openIndicators(),
    analysts: () => flip("analysts"),
    earnings: () => flip("earnings"),
    stats: toggleStats,
    ownership: () => flip("ownership"),
    options: toggleOptions,
    order_book: () => flip("order_book"),
    news: toggleNews,
    market: toggleMarket,
    events: toggleEvents,
    screener: () => (view === "watchlist" ? flip("watchlist") : void openPanel("screener")),
    watchlist: toggleWatchRail,
    portfolio: () => flip("portfolio"),
    paper: () => flip("paper"),
    backtest: () => (backtestOpen = !backtestOpen),
    dashboard: () => flip("dashboard"),
    replay: toggleReplay,
    practice: togglePractice,
    search: () => (searchOpen = true),
  };

  function railOn(id: RailId): boolean {
    if (id === "screener") return view === "watchlist";
    if (id === "watchlist") return sides.watch;
    if (id === "replay") return !!replay && !practice;
    if (id === "practice") return !!practice || practiceOpen;
    if (id === "backtest") return backtestOpen;
    if (id === "search") return searchOpen;
    if (id === "indicators") return indicatorsPanel.open;
    return view === id;
  }

  function railDisabled(id: RailId): boolean {
    if (id === "technicals" || id === "practice") return false;
    if (id === "search" || id === "indicators") return !!practice;
    if (id === "paper" || id === "watchlist") return !!practice;
    if (id === "replay") return !!practice || (!replay && !canStartReplay);
    if (id === "screener") return !!replay || !!practice;
    return !!replay;
  }

  function railTitle(id: RailId, title: string, key: string): string {
    if (id === "replay") return practice ? "Exit practice first" : replay ? `Exit bar replay (${keyLabel(keybinds.chart_replay)} or Esc)` : canStartReplay ? keyTip(title, key) : "Bar replay needs more candles";
    if (id === "practice" && practice) return `Exit practice (${keyLabel(keybinds.practice)} or Esc)`;
    if (id === "watchlist") return keyTip(sides.watch ? "Hide watchlist" : "Show watchlist", key);
    if (id === "search") return `${title} (${key ? `${keyLabel(key)} or ` : ""}${navigator.platform.startsWith("Mac") ? "Cmd" : "Ctrl"}+K)`;
    return keyTip(title, key);
  }

  const railGroups = $derived(
    RAIL_GROUPS.map((g) => ({
      label: g.label,
      items: g.items.map((it) => ({ ...it, on: railOn(it.id), disabled: railDisabled(it.id), title: railTitle(it.id, it.title, it.key ? keybinds[it.key] : "") })),
    })),
  );

  const BAR_ITEMS = ["interval", "type", "scale", "layout"] as const;
  const barWidths: Record<string, number> = {};
  let barWrap: HTMLDivElement | undefined = $state();
  let barFit = $state<number>(BAR_ITEMS.length);
  let moreOpen = $state(false);

  function measureBar() {
    if (!barWrap) return;
    for (const el of barWrap.querySelectorAll<HTMLElement>(".bar-items > [data-bar]")) barWidths[el.dataset.bar!] = el.offsetWidth;
    barFit = fitCount(BAR_ITEMS.map((id) => barWidths[id] ?? 0), barWrap.clientWidth, 30, 9);
  }

  $effect(() => {
    const wrap = barWrap;
    void barFit;
    if (!wrap) return;
    const ro = new ResizeObserver(measureBar);
    ro.observe(wrap);
    for (const el of wrap.querySelectorAll(".bar-items > [data-bar]")) ro.observe(el);
    return () => ro.disconnect();
  });

  $effect(() => {
    if (barFit >= BAR_ITEMS.length) moreOpen = false;
    if (!moreOpen) return;
    const close = (e: PointerEvent) => {
      if (!barWrap?.querySelector(".more")?.contains(e.target as Node)) moreOpen = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  });

  function setDockWidth(w: number) {
    dockWidth = Math.round(Math.max(DOCK_MIN, Math.min(w, window.innerWidth * 0.7)));
    store("tickr.dockWidth", String(dockWidth));
  }

  const LEFT_MIN = 180;
  const LEFT_MAX = 420;
  let leftOn = $state(stored("tickr.left") !== "0");
  let leftWidth = $state(Math.min(LEFT_MAX, Math.max(LEFT_MIN, Number(stored("tickr.leftWidth")) || 230)));
  let leftDrag: { x: number; w: number } | null = null;
  const crowded = new MediaQuery("max-width: 861px");
  const crowdedDocked = new MediaQuery("max-width: 1152px");
  const sides = $derived(shownSides(leftOn, watchShown, (docked ? crowdedDocked : crowded).current, lastSide));
  let dockBox = $state(0);
  $effect(() => {
    void view;
    untrack(() => {
      if (docked && dockBox < 651) showWeb(null);
    });
  });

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

  function toggleSplit() {
    const split = view !== "chart" || !layout.split;
    view = "chart";
    saveLayout({ split });
  }

  const CHART_VIEWS: RefreshView[] = ["chart", "technicals", "paper", "backtest"];
  const REPLAY_BLOCKED: Panel[] = ["news", "options", "ownership", "market", "events", "analysts", "earnings", "stats", "backtest", "dashboard", "portfolio", "order_book"];

  async function openPanel(panel: Panel): Promise<string | null> {
    if (practice) return "Exit practice first";
    if (replay && REPLAY_BLOCKED.includes(panel)) return "Exit bar replay first";
    if (panel === "alerts") alertsOpen = true;
    else if (panel === "backtest") backtestOpen = true;
    else if (panel === "screener") {
      view = "watchlist";
      await tick();
      watchlistView?.screen();
    } else if (panel === "watchlist") setWatchRail(true);
    else if (view === panel) return null;
    else if (panel === "news") toggleNews();
    else if (panel === "options") toggleOptions();
    else if (panel === "market") toggleMarket();
    else if (panel === "events") toggleEvents();
    else if (panel === "stats") toggleStats();
    else view = panel;
    return null;
  }

  async function showChart() {
    if (!CHART_VIEWS.includes(view)) view = "chart";
    await tick();
    return chartView;
  }

  async function restoreChart(before: { symbol: string; range: string; interval: string }) {
    if (symbol !== before.symbol) {
      if (history.back.at(-1) === before.symbol) await navigate(goBack);
      else await pickSymbol(before.symbol);
    }
    if (range !== before.range) setRange(before.range);
    if (interval !== before.interval) changeInterval(before.interval);
  }

  function watchSnapshot() {
    const saved = { watchlist: [...watchlist], groups: groups.map((g) => ({ ...g, symbols: [...g.symbols] })) };
    return async () => {
      await saveWatchlist(saved.watchlist);
      await saveGroups(saved.groups);
    };
  }

  async function execute(c: Command): Promise<string | (() => unknown) | null> {
    switch (c.kind) {
      case "open":
      case "chart": {
        const before = { symbol, range, interval };
        if (c.kind === "open" && c.symbol !== symbol) {
          const error = await pickSymbol(c.symbol);
          if (error) return error;
        }
        if (c.range) setRange(c.range);
        if (c.interval) changeInterval(c.interval);
        return symbol === before.symbol && range === before.range && interval === before.interval ? null : () => restoreChart(before);
      }
      case "alert": {
        if (needsLive(c.symbol, "Price alerts need")) return needsLive(c.symbol, "Price alerts need");
        const before = alerts;
        try {
          alerts = await invoke<PriceAlert[]>("add_alert", { symbol: c.symbol, kind: c.alert, direction: c.direction, level: c.level, recurring: false, cooldownMins: 15, regularOnly: false });
        } catch (e) {
          return String(e);
        }
        const added = addedAlert(before, alerts);
        return added ? async () => (alerts = await invoke<PriceAlert[]>("delete_alert", { id: added.id })) : null;
      }
      case "chart_alert": {
        if (needsLive(c.symbol, "Indicator alerts need")) return needsLive(c.symbol, "Indicator alerts need");
        const r = addChartAlert(c.symbol, chart?.interval ?? "", c.expr, c.expr, null);
        if ("error" in r) return r.error;
        return () => setChartAlerts(chartAlerts.list.filter((a) => a.id !== r.id));
      }
      case "panel":
        return openPanel(c.panel);
      case "settings":
        settingsJump = c.entry;
        settingsOpen = true;
        return null;
      case "action":
        if (c.action === "tour") tourOpen = true;
        else if (c.action === "shortcuts") shortcutsOpen = true;
        else if (c.action === "why_moving") {
          const blocked = await openPanel("news");
          if (blocked) return blocked;
          newsScope = "symbol";
          whyAsk++;
        }
        else if (c.action === "toggle_overview") toggleLeft();
        else if (c.action === "refresh") void refresh();
        else if (practice) return "Exit practice first";
        else if (c.action === "practice") {
          if (!practiceOpen) togglePractice();
        } else if (c.action === "second_chart") toggleSplit();
        else if (c.action === "layouts") {
          if (BAR_ITEMS.indexOf("layout") >= barFit) moreOpen = true;
          layoutsView?.show();
        } else if (c.action === "new_window") {
          if (replay) return "Exit bar replay first";
          openWindow();
        } else if (c.action === "analyze") {
          await showChart();
          if (!analyzing) void runAnalysis();
        } else if (c.action === "zen") setZen(!zen);
        else if (c.action === "indicators") openIndicators();
        else if (c.action === "export_ics") {
          const blocked = await openPanel("events");
          if (blocked) return blocked;
          await tick();
          return eventsView?.exportIcs() ?? "Open Events first";
        }
        else if (c.action === "whats_new") whatsNew.open = true;
        else if (c.action === "changelog") openChangelog();
        else if (c.action === "save_image") {
          const shown = await showChart();
          if (!shown?.saveImage()) return "Load a chart first";
        }
        return null;
      case "replay":
        if (practice) return "Exit practice first";
        if (!replay) {
          if (!canStartReplay) return "Bar replay needs more candles";
          enterReplay();
        }
        if (c.date) restartReplay(c.date);
        return null;
      case "layout": {
        if (practice) return "Exit practice first";
        const before = captureSetup();
        const error = c.save ? (layoutsView?.save(c.name) ?? "Layouts are not available") : await (layoutsView?.load(c.name) ?? "Layouts are not available");
        return error ?? (c.save ? null : () => applySetup(before));
      }
      case "mode": {
        const before = mode;
        if (before === c.mode) return null;
        if (c.mode === "footprint" && footOff) return `Footprint: ${footOff}`;
        setMode(c.mode);
        return () => setMode(before);
      }
      case "scale": {
        const before = scale;
        if (before === c.scale) return null;
        setScale(c.scale);
        return () => setScale(before);
      }
      case "goto": {
        const shown = await showChart();
        if (!shown) return "Load a chart first";
        shown.goTo(c.date);
        return null;
      }
      case "compare": {
        const before = [...compare.symbols];
        const beforeScale = scale;
        if (c.on && c.symbol) {
          if (!before.includes(c.symbol) && before.length >= prefs.compare_max) return `Compare up to ${prefs.compare_max} symbols`;
          addCompare(c.symbol);
          if (scale !== "percent") setScale("percent");
        } else if (c.symbol) removeCompare(c.symbol);
        else before.forEach(removeCompare);
        return () => { before.forEach(addCompare); compare.symbols.filter((s) => !before.includes(s)).forEach(removeCompare); setScale(beforeScale); };
      }
      case "extended": {
        const before = chartExtended;
        if (before === c.on) return null;
        saveChartExtended(c.on);
        return () => saveChartExtended(before);
      }
      case "watch": {
        if (c.on && isCsvSymbol(c.symbol)) return "The watchlist needs live data, not an imported CSV";
        if (c.on && isEconSymbol(c.symbol)) return "The watchlist needs live market data, not an economic series";
        if (c.on && isCombo(c.symbol)) return "The watchlist needs real symbols, not a spread or ratio";
        if (watchlist.includes(c.symbol) === c.on) return null;
        const undo = watchSnapshot();
        await saveWatchlist(c.on ? [...watchlist, c.symbol] : watchlist.filter((s) => s !== c.symbol));
        return undo;
      }
      case "member": {
        const g = groups.find((x) => x.name === c.group);
        if (!g) return `No group named ${c.group}`;
        if (g.symbols.includes(c.symbol) === c.on) return null;
        const undo = watchSnapshot();
        if (c.on && !watchlist.includes(c.symbol)) await saveWatchlist([...watchlist, c.symbol]);
        await saveGroups(groups.map((x) => (x.name === g.name ? { ...x, symbols: c.on ? [...x.symbols, c.symbol] : x.symbols.filter((s) => s !== c.symbol) } : x)));
        return undo;
      }
      case "group":
        if (view !== "watchlist") setWatchRail(true);
        groupTab = c.group;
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
        if (!indicators || !overlays) return "Indicators are still loading";
        const was = overlays[t.key];
        const on = c.on ?? !was;
        if (on === was) return null;
        try {
          await saveIndicators(toggleOverlay(indicators, t.key, on));
        } catch (e) {
          return String(e);
        }
        return () => indicators && saveIndicators(toggleOverlay(indicators, t.key, was));
      }
      case "draw": {
        const shown = await showChart();
        if (!shown) return "Load a chart first";
        shown.drawTool(c.tool);
        return null;
      }
      case "drawings": {
        const shown = await showChart();
        if (!shown) return "Load a chart first";
        if (c.op !== "delete") {
          const was = shown.drawingsHidden();
          const on = c.op === "hide";
          if (was === on) return null;
          shown.setDrawingsHidden(on);
          return () => chartView?.setDrawingsHidden(was);
        }
        const key = (mainChart?.meta.symbol ?? symbol).toUpperCase();
        const save = replay ? saveTempDrawings : saveDrawings;
        const before = (replay ? tempDrawings : drawings)[key] ?? [];
        const kept = before.filter((d) => d.locked);
        if (kept.length === before.length) return "No unlocked drawings on this chart";
        if (!(await save(key, kept))) return "Could not delete the drawings";
        return () => save(key, before);
      }
      case "link":
        openWeb(c.url);
        return null;
      case "order": {
        if (practice) return "Exit practice first";
        if (c.symbol !== symbol) return `Open ${c.symbol} first`;
        const before = paperAccount;
        if (!before) return paperError ?? "The paper account is still loading";
        const side = c.verb === "buy" || c.verb === "cover" ? "buy" : "sell";
        if (!paperOrder({ symbol: c.symbol, side, qty: c.qty, kind: c.order, price: c.price, bracket: null })) return paperError ?? "Order rejected";
        const inReplay = !!replay;
        return () => {
          if (!!replay === inReplay) setPaperAccount(before);
        };
      }
    }
  }

  async function runCommand(c: Command, label: string, keepOpen = false): Promise<string | null> {
    const r = await execute(c);
    if (typeof r === "string") return r;
    if (!keepOpen) searchOpen = false;
    if (r) undoEntry = { id: ++undoSeq, label, undo: () => Promise.resolve(r()).catch(console.warn) };
    return null;
  }

  function setZen(on: boolean) {
    zen = on;
    if (on) view = "chart";
    getCurrentWindow().setFullscreen(on).catch(console.warn);
  }

  function setMode(m: ChartMode) {
    mode = m;
    if (persist) invoke("set_chart_mode", { mode: m }).catch(console.warn);
  }

  function openChangelog(version = "") {
    changelog.version = version;
    changelog.open = true;
  }

  async function onKey(e: KeyboardEvent) {
    if (!ready || settingsOpen || tourOpen || shortcutsOpen || pineEditor.open || indicatorsPanel.open || changelog.open) return;
    const typing = e.target instanceof Element && !!e.target.closest("input, textarea, select, [contenteditable]");
    // The chart marks Esc handled when it only clears its crosshair, so zen checks before defaultPrevented.
    if (zen && e.key === "Escape" && !searchOpen && !alertsOpen && !backtestOpen && !typing && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      setZen(false);
      return;
    }
    if (e.defaultPrevented) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && latinKey(e) === "k") {
      e.preventDefault();
      if (!e.repeat && !practice) searchOpen = !searchOpen;
      return;
    }
    if (searchOpen) return;
    if (alertsOpen && e.key === "Escape") {
      e.preventDefault();
      alertsOpen = false;
      return;
    }
    if (backtestOpen && e.key === "Escape") {
      e.preventDefault();
      backtestOpen = false;
      return;
    }
    if (typing) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      if (!e.repeat) navigate(e.key === "ArrowLeft" ? goBack : goForward);
      return;
    }
    if (replay && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (e.key === " ") {
        if (e.target instanceof Element && e.target.closest("button, a")) return;
        e.preventDefault();
        if (!e.repeat) replayUpdate(Replay.toggle);
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.key === "ArrowRight") replayUpdate(Replay.step);
        else if (!practice) replayUpdate(Replay.stepBack);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (!e.repeat) exitReplay();
        return;
      }
    }
    if (practiceOpen && !replay && e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      cancelPractice();
      return;
    }
    const key = bindKey(e);
    const action = key && (actionFor(keybinds, key) ?? actionFor(keybinds, latinKey(e)));
    if ((alertsOpen && action !== "alerts") || (backtestOpen && action !== "backtest")) return;
    if (!action && !practice && !e.repeat && CHART_VIEWS.includes(view) && typesToSearch(keybinds, e)) {
      e.preventDefault();
      searchText = e.key;
      openedByKey();
      searchOpen = true;
      await tick();
      searchText = "";
      return;
    }
    if (!action || (practice ? !practiceAllows(action) : replay && !replayAllows(action))) return;
    e.preventDefault();
    if (isChartHotkey(action)) {
      if (!e.repeat) (await showChart())?.hotkey(action);
      return;
    }
    switch (action) {
      case "chart_replay":
        if (!e.repeat) toggleReplay();
        break;
      case "practice":
        if (!e.repeat) togglePractice();
        break;
      case "settings":
        if (!e.repeat) {
          openedByKey();
          settingsOpen = true;
        }
        break;
      case "side_panel":
        if (!e.repeat) toggleLeft();
        break;
      case "toggle_watchlist":
        if (!e.repeat) toggleWatchRail();
        break;
      case "next_group":
        if (!e.repeat) {
          if (view !== "watchlist") setWatchRail(true);
          groupTab = nextGroupTab(groups.map((g) => g.name), groupTab);
        }
        break;
      case "chart_mode":
        setMode(nextMode(mode, !footOff));
        break;
      case "chart_scale":
        setScale(scale === "linear" ? "log" : scale === "log" ? "percent" : scale === "percent" ? "indexed" : "linear");
        break;
      case "chart_interval":
        changeInterval(nextInterval(range, interval, recentIntervals));
        break;
      case "chart_split":
        if (!e.repeat) toggleSplit();
        break;
      case "new_window":
        if (!e.repeat) openWindow();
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
        if (view !== "chart" && view !== "technicals" && view !== "paper" && view !== "backtest") view = "chart";
        await tick();
        const tools = { draw_level: "hline", draw_trend: "trend", draw_text: "text", draw_ruler: "ruler", draw_pen: "pen", draw_rect: "rect", draw_ray: "ray", draw_fib: "fib", draw_position: "position", draw_avwap: "avwap", draw_note: "note" } as const;
        chartView?.drawTool(action in tools ? tools[action as keyof typeof tools] : moreToolFor(action)!);
        break;
      }
      case "refresh":
        refresh();
        break;
      case "range":
        setRange(RANGES[(RANGES.findIndex((r) => r.id === range) + 1) % RANGES.length].id);
        break;
      case "technicals":
      case "analysts":
      case "earnings":
        view = view === action ? "chart" : action;
        break;
      case "alerts":
        if (!e.repeat) alertsOpen = !alertsOpen;
        break;
      case "paper":
        if (!e.repeat) view = view === "paper" ? "chart" : "paper";
        break;
      case "toggle_opening_range":
      case "toggle_levels":
      case "toggle_volume_ma":
      case "toggle_volume_profile": {
        const overlay = overlayFor(action);
        if (!e.repeat && overlay && indicators && overlays) saveIndicators(toggleOverlay(indicators, overlay, !overlays[overlay])).catch(console.warn);
        break;
      }
      case "backtest":
        if (!e.repeat) backtestOpen = !backtestOpen;
        break;
      case "market":
        if (!e.repeat) toggleMarket();
        break;
      case "events":
        if (!e.repeat) toggleEvents();
        break;
      case "options":
        if (!e.repeat) toggleOptions();
        break;
      case "options_side":
        if (!e.repeat && view === "options" && options) optionsSide = optionsSide === "calls" ? "puts" : optionsSide === "puts" ? "both" : "calls";
        break;
      case "options_expiry":
        if (view === "options" && options?.expiry != null && options.expirations.length) {
          const i = options.expirations.indexOf(options.expiry);
          loadOptions(options.expirations[(i + 1) % options.expirations.length]);
        }
        break;
      case "add_watchlist":
        if (!e.repeat && symbol && !watchlist.includes(symbol)) toggleStar();
        break;
      case "news":
        if (!e.repeat) toggleNews();
        break;
      case "analyze":
        if (!e.repeat && ["technicals", "chart", "paper", "backtest"].includes(view) && !analyzing) runAnalysis();
        break;
      case "watchlist": {
        const next = watchlist[(watchlist.indexOf(symbol) + 1) % watchlist.length];
        if (next && next !== symbol) void openSymbol(next);
        break;
      }
      case "search":
        if (!e.repeat) {
          openedByKey();
          searchOpen = true;
        }
        break;
      case "zen_mode":
        if (!e.repeat) setZen(!zen);
        break;
      case "shortcuts":
        if (!e.repeat) {
          openedByKey();
          shortcutsOpen = true;
        }
        break;
      case "indicators":
        if (!e.repeat) openIndicators();
        break;
      case "previous_symbol":
        if (!e.repeat) navigate(previous);
        break;
      case "extended_hours":
        if (!e.repeat) saveChartExtended(!chartExtended);
        break;
      case "layouts":
        if (!e.repeat) layoutsView?.show();
        break;
      case "chart_sync":
        if (!e.repeat && layout.split) saveLayout({ sync_range: !layout.sync_range });
        break;
      case "stats":
      case "ownership":
      case "screener":
      case "portfolio":
      case "order_book":
      case "dashboard":
        if (e.repeat) break;
        if (view === action) view = "chart";
        else void openPanel(action);
        break;
    }
  }

  const alertsNeedChart = () => refreshMode !== "low_power" && chartAlerts.list.some((a) => a.enabled && a.symbol === symbol && a.interval === interval && !(chartAlerts.background && inBackground(a)));

  function refreshChart() {
    if ((document.hidden && !alertsNeedChart()) || loading || !isIntraday(chart?.interval ?? "")) return;
    const settled = qs.quote?.session === "closed" && chartSession === "closed" && (!chart?.overnight || !!chart.overnight_note);
    if (chartDue(chartAt, Date.now(), prefs.refresh_secs, settled)) loadChart(true);
  }

  if (boot) apply(boot);

  $effect(() => {
    if (!isTradeInterval(interval)) return;
    let live = 0;
    const sym = symbol;
    const free = () => !document.hidden && !replay && !practice && !loading;
    const stop = pair ? undefined : followTrades(sym, interval, range, () => chartExtended, (next) => {
      if (sym !== symbol || replay || practice || !chart) return;
      if (!live) void loadChart(true, true);
      live = Date.now();
      const key = cacheKey();
      const merged = withOlder(key, next);
      keepChart(key, { chart: merged, at: chartAt });
      chart = merged;
    });
    const tradePoll = setInterval(() => {
      if (free() && Date.now() - chartAt >= (live ? 15_000 : 2_000)) void loadChart(true, true);
    }, 2_000);
    return () => {
      clearInterval(tradePoll);
      stop?.();
    };
  });

  $effect(() => {
    if (!persist && symbol) getCurrentWindow().setTitle(`tickr · ${symbol}`).catch(console.warn);
  });

  $effect(() => {
    if (!persist && ready && symbol) invoke("set_chart_view", { symbol, range, interval }).catch(console.warn);
  });

  onMount(() => {
    const onVisible = () => {
      if (document.hidden) return;
      now = Date.now() / 1000;
      refreshChart();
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
    if (!boot) invoke<Init>("get_init").then(apply);
    const un = listen<QuoteState>("quote", (e) => {
      if ((!persist || csv) && e.payload.quote?.symbol !== symbol) return;
      if (!persist && e.payload.quote?.delay_secs === 0) liveAt = Date.now();
      setQuote(e.payload);
      finishQuote?.(e.payload.error ?? undefined);
      tickChart();
      // Keep intraday-candle charts (1D, 5D, 1M) current; daily ones barely move.
      refreshChart();
    });
    void un.then(async () => {
      if (!persist || csv || qs.updated_at) return;
      const init = await invoke<Init>("get_init");
      if (!qs.updated_at && init.symbol === symbol) qs = init.quote;
    }).catch(console.warn);
    const tick = setInterval(() => {
      if (!document.hidden) now = Date.now() / 1000;
      syncOffset();
    }, 15_000);
    const unProvider = listen<DataProvider>("data-provider", (e) => {
      dataProvider = e.payload;
      exitReplay();
      cache.clear();
      olderKept.clear();
      olderOwn.clear();
      olderDone.clear();
      clearAnalysis();
      void loadChart(true);
      for (const v of extraViews) {
        v?.clearCache();
        void v?.load(true);
      }
    });
    const unStream = listen<StreamStatus>("stream-status", (e) => (dataProvider.stream = e.payload));
    invoke<DataProvider>("get_data_provider").then((c) => (dataProvider = c)).catch(console.warn);
    const unAlerts = listen<PriceAlert[]>("alerts", (e) => (alerts = e.payload));
    const stopChartAlerts = startBackgroundChartAlerts();
    const stopAlertMode = startAlertMode();
    const onFocus = () => {
      const at = drawingSeq;
      invoke<Init>("get_init").then((init) => syncShared(init, at)).catch(console.warn);
    };
    window.addEventListener("focus", onFocus);
    const poll = persist ? undefined : setInterval(() => {
      if ((refreshMode !== "low_power" || !document.hidden) && shouldPoll(liveAt, polledAt, Date.now())) void pollOwn();
    }, 15_000);
    const unLink = listen(LINK_EVENT, (e) => {
      const m = readLink(e.payload, windowId);
      if (!m) return;
      if (m.kind === "hover") windowHover = m.t;
      else if (linkSymbol && m.symbol !== symbol && !replay && !practice) void switchSymbol(m.symbol);
    });
    const unTraySymbol = persist ? listen<string>("tray-symbol", (e) => { if (e.payload !== symbol) void openSymbol(e.payload); }) : undefined;
    const saveLocal = () => { if (persist) invoke("set_backup_local", { local: collectLocal(localStorage) }).catch(console.warn); };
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
      clearInterval(tick);
      clearTimeout(refreshTimer);
      clearTimeout(statusTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });
</script>

<svelte:window onkeydown={onKey} />

{#if ready}
  <div class="app" class:zen>
    <main>
      {#if sides.left}
      <div class="left-wrap" transition:sideIn>
      <Left
        {now}
        width={leftWidth}
        symbol={practice?.symbol ?? symbol}
        {quote}
        logo={practice ? null : logo}
        {analyst}
        staleNote={replay ? null : quoteStale}
        starred={watchlist.includes(practice?.symbol ?? symbol)}
        onanalysts={() => {
          if (!replay) view = "analysts";
        }}
        onstar={() => {
          if (!practice) toggleStar();
        }}
        replay={replayHeader}
        period={rangeMove}
      />
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div
        class="left-grip"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize stock overview"
        aria-valuenow={leftWidth}
        tabindex="0"
        onpointerdown={(e) => { leftDrag = { x: e.clientX, w: leftWidth }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onpointermove={(e) => { if (leftDrag) setLeftWidth(leftDrag.w + e.clientX - leftDrag.x); }}
        onpointerup={() => (leftDrag = null)}
        onpointercancel={() => (leftDrag = null)}
        onkeydown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation();
          setLeftWidth(leftWidth + (e.key === "ArrowRight" ? 24 : -24));
        }}
      ></div>
      </div>
      {/if}
      <div class="rail rail-left" role="toolbar" tabindex="-1" aria-label="Chart tools" aria-orientation="vertical" onkeydown={railKey}>
        <div class="rail-group">
          <button title="{sides.left ? "Hide" : "Show"} stock overview ({keyLabel(keybinds.side_panel)})" aria-label="Stock overview" aria-pressed={sides.left} onclick={toggleLeft}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M10 5v14" /></svg>
          </button>
        </div>
        <div class="rail-group" role="group" aria-label="Compare and sessions">
          <button class:on={chartCompare || compare.symbols.length > 0} aria-label="Compare with other symbols" aria-pressed={chartCompare || compare.symbols.length > 0} title="Compare with other symbols" disabled={!!practice || !mainChart} onclick={() => (chartCompare = !chartCompare)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l5-6 4 3 8-9M3 21l6-4 5 2 6-5" /></svg>
          </button>
          {#if range === "1d"}
            <button class:on={chartExtended} aria-pressed={chartExtended} aria-label="Extended hours" title={keyTip("Show pre-market and after-hours candles", keybinds.extended_hours)} disabled={!!practice} onclick={() => saveChartExtended(!chartExtended)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
            </button>
            <button class:on={chartOvernight} aria-pressed={chartOvernight} aria-label="Overnight" title={dataProvider.has_keys ? "Overnight: show 8 pm to 4 am ET candles from Alpaca (with extended hours, US stocks)" : "Overnight: needs Alpaca keys (Settings)"} disabled={!!practice} onclick={() => saveChartOvernight(!chartOvernight)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M6 14l2-2M12 11V8M18 14l-2-2M8 18a4 4 0 0 1 8 0" /></svg>
            </button>
          {/if}
        </div>
        {#if chartView && !zen}{@render chartView.railTools()}{/if}
      </div>
      <section>
        {#snippet barItem(id: string)}
          {#if id === "interval"}
            <IntervalPicker label="Candle interval" value={interval} recent={recentIntervals} disabled={!!practice} trades={tradeReason(symbol, dataProvider.has_keys)} onchange={changeInterval} />
          {:else if id === "type"}
            <div class="seg" role="group" aria-label="Chart type">
              <select aria-label="Chart type" title={keyTip("Chart type", keybinds.chart_mode)} value={mode} onchange={(event) => setMode(event.currentTarget.value as ChartMode)}>
                {#each CHART_MODES as m}{@const off = m.id === "footprint" ? footOff : null}<option value={m.id} disabled={!!off && mode !== m.id} title={off ?? undefined}>{m.label}{off ? " (crypto)" : ""}</option>{/each}
              </select>
              {#if mode === "range"}
                <input class="type-num" type="number" min="0" step="any" aria-label="Range bar size (0 for ATR)" title="Range size in price, 0 for ATR(14)" value={typeSettings.rangeSize} onchange={(e) => changeTypeSettings((s) => (s.rangeSize = e.currentTarget.valueAsNumber))} />
              {:else if mode === "linebreak"}
                <input class="type-num" type="number" min="2" max="5" step="1" aria-label="Line break count" title="Lines to break" value={typeSettings.lineBreak} onchange={(e) => changeTypeSettings((s) => (s.lineBreak = e.currentTarget.valueAsNumber))} />
              {:else if mode === "kagi"}
                <input class="type-num" type="number" min="0" step="any" aria-label="Kagi reversal (0 for ATR)" title="Reversal amount, 0 for ATR(14)" value={typeSettings.kagiAmount} onchange={(e) => changeTypeSettings((s) => (s.kagiAmount = e.currentTarget.valueAsNumber))} />
                <select aria-label="Kagi reversal unit" value={typeSettings.kagiPercent ? "percent" : "price"} onchange={(e) => changeTypeSettings((s) => (s.kagiPercent = e.currentTarget.value === "percent"))}>
                  <option value="price">Price</option>
                  <option value="percent">%</option>
                </select>
              {:else if mode === "pointfigure"}
                <input class="type-num" type="number" min="0" step="any" aria-label="Box size (0 for ATR)" title="Box size in price, 0 for ATR(14)" value={typeSettings.pfBox} onchange={(e) => changeTypeSettings((s) => (s.pfBox = e.currentTarget.valueAsNumber))} />
                <input class="type-num" type="number" min="1" max="9" step="1" aria-label="Reversal boxes" title="Boxes to reverse" value={typeSettings.pfReversal} onchange={(e) => changeTypeSettings((s) => (s.pfReversal = e.currentTarget.valueAsNumber))} />
              {/if}
            </div>
          {:else if id === "scale"}
            <div class="seg" role="group" aria-label="Price scale">
              <select aria-label="Price scale" title={keyTip("Price scale", keybinds.chart_scale)} value={scale} onchange={(e) => setScale(e.currentTarget.value as ChartScale)}>
                <option value="linear">Lin</option>
                <option value="log">Log</option>
                <option value="percent">%</option>
                <option value="indexed" title="Indexed to 100 at the first visible candle">100</option>
              </select>
            </div>
          {:else if id === "layout"}
            <div class="bar-group">
              <div class="seg" role="group" aria-label="Chart layout">
                {#each [{ id: "single", title: "One chart" }, { id: "side", title: "Two charts side by side" }, { id: "stacked", title: "Two charts stacked" }] as const as l (l.id)}
                  {@const on = view === "chart" && (l.id === "single" ? !layout.split : layout.split && grid.grid === l.id)}
                  <button class="icon" class:on aria-pressed={on} title={l.id === "single" ? l.title : keyTip(l.title, keybinds.chart_split)} aria-label={l.title} disabled={!!practice} onclick={() => (l.id === "single" ? saveLayout({ split: false }) : chooseGrid(l.id))}><Icon name={l.id} /></button>
                {/each}
                <select class="grid-pick" class:on={manyCharts} aria-label="Chart grid" title="Show three to {MAX_CHARTS} charts" disabled={!!practice} value={manyCharts ? grid.grid : ""} onchange={(e) => { if (e.currentTarget.value) chooseGrid(e.currentTarget.value); }}>
                  <option value="" disabled>Grid</option>
                  {#each [...new Set(GRIDS.map(chartCount))].filter((n) => n > 2) as n (n)}
                    <optgroup label="{n} charts">
                      {#each GRIDS.filter((g) => chartCount(g) === n) as g (g.id)}
                        <option value={g.id} title={g.title}>{g.label}</option>
                      {/each}
                    </optgroup>
                  {/each}
                </select>
                <Layouts bind:this={layoutsView} hotkey={keybinds.layouts} capture={captureSetup} onapply={applySetup} disabled={!!practice} />
                <button class="icon" title="Open {symbol} in a new window ({keyLabel(keybinds.new_window)})" aria-label="Open in new window" disabled={!!replay || (pair && !csv)} onclick={openWindow}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></svg>
                </button>
                <button class="icon" class:on={linkSymbol} aria-pressed={linkSymbol} title="Link the symbol across chart windows" aria-label="Link the symbol across chart windows" onclick={() => { linkSymbol = !linkSymbol; store("tickr.linkSymbol", linkSymbol ? "1" : "0"); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
                </button>
              </div>
              {#if layout.split}
                <div class="seg" role="group" aria-label="Chart sync">
                  <button class:on={layout.sync_range} aria-pressed={layout.sync_range} title={keyTip("Pan and zoom the charts together", keybinds.chart_sync)} disabled={!!practice} onclick={() => saveLayout({ sync_range: !layout.sync_range })}>Sync</button>
                </div>
              {/if}
            </div>
          {/if}
        {/snippet}
        <div class="toolbar" class:web={web.state.active != null} role="toolbar" tabindex="-1" aria-label="Chart controls">
          <div class="nav">
            <button title="Back (Alt+←)" aria-label="Back (Alt+←)" disabled={!history.back.length} onclick={() => navigate(goBack)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button title="Forward (Alt+→)" aria-label="Forward (Alt+→)" disabled={!history.forward.length} onclick={() => navigate(goForward)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
            <span class="spin" style:visibility={(view === "news" ? (newsScope === "symbol" ? newsLoading : feedLoading) : view === "market" ? marketLoading : view === "events" ? (eventsTab === "watchlist" ? watchCalLoading : eventsTab === "calendar" ? eventsLoading || watchCalLoading : eventsLoading) : view === "options" ? optionsLoading : loading || (view === "technicals" && analyzing)) ? "visible" : "hidden"} aria-label="Loading"></span>
          </div>
          <WebTabs symbol={practice?.symbol ?? symbol} currency={quote?.currency ?? null} />
          <div class="bar-fit" bind:this={barWrap}>
            <div class="bar-items">
              {#each BAR_ITEMS.slice(0, barFit) as id (id)}
                <div class="bar-item" data-bar={id}>{@render barItem(id)}</div>
              {/each}
            </div>
            {#if barFit < BAR_ITEMS.length}
              <div class="more">
                <button class="more-btn" class:on={moreOpen} aria-label="More chart controls" title="More chart controls" aria-haspopup="true" aria-expanded={moreOpen} onclick={() => (moreOpen = !moreOpen)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></svg>
                </button>
                <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                <div class="more-menu" role="group" aria-label="More chart controls" hidden={!moreOpen} onkeydown={(e) => { if (e.key === "Escape") { e.stopPropagation(); moreOpen = false; } }}>
                  {#each BAR_ITEMS.slice(barFit) as id (id)}
                    <div class="bar-item">{@render barItem(id)}</div>
                  {/each}
                </div>
              </div>
            {/if}
          </div>
          <div class="seg ranges" role="tablist" aria-label="Date range" title={keyTip("Date range", keybinds.range)}>
            {#each RANGES as r (r.id)}
              {@const on = !practice && range === r.id}
              <button role="tab" aria-selected={on} class:on disabled={!!practice} onclick={() => setRange(r.id)}>
                {r.label}
              </button>
            {/each}
          </div>
          <button class="foot-btn" class:on={chartGoto} title="Go to date" aria-label="Go to date" aria-pressed={chartGoto} disabled={!mainChart} onclick={() => (chartGoto = !chartGoto)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          </button>
        </div>
            {#snippet panel()}
            {#if pair && view in PAIR_BLOCKED}
              <NotAvailable {symbol} what={`${PAIR_BLOCKED[view]} (${econ ? "economic series" : csv ? "imported CSV data" : "spreads and ratios"} chart only)`} />
            {:else if view === "technicals"}
              <Technicals
                analysis={techAnalysis}
                loading={replay ? replayAnalyzing || (replayAnalyzeOn && !shownReplayAnalysis && !replayAnalysisError) : analyzing}
                error={replay ? replayAnalysisError : analysisError}
                bars={mainChart?.candles.length ?? 0}
                gmtoffset={analysisOffset}
                onanalyze={() => runAnalysis()}
                symbol={replay || practice ? "" : symbol}
                {chartPatterns}
                {gapRates}
                onpattern={(p) => (patternFocus = { from: p.points[0].t, to: p.lines[0][1].t })}
                onalert={replay ? undefined : async (l) => {
                  alerts = await invoke<PriceAlert[]>("add_alert", { symbol, kind: "price", direction: l.direction, level: l.level, recurring: false, cooldownMins: 15, regularOnly: true });
                }}
              />
            {:else if view === "watchlist"}
              <Watchlist bind:this={watchlistView} screenKey={keybinds.screener} {refreshMode} symbols={watchlist} {groups} current={symbol} sort={watchlistSort} view={watchlistLayout} columns={watchlistColumns} {screens} {screenColumns} bind:tab={groupTab} onopen={openWatched} onstar={toggleWatched} onwatchlist={saveWatchlist} ongroups={saveGroups} onsort={saveSort} onview={saveWatchlistLayout} oncolumns={saveWatchlistColumns} onsavescreen={saveScreen} ondeletescreen={deleteScreen} onscreencolumns={saveScreenColumns} />
            {:else if view === "analysts" && isDerivativeMarket(symbol)}
              <NotAvailable {symbol} what="Analyst ratings" />
            {:else if view === "earnings" && isDerivativeMarket(symbol)}
              <NotAvailable {symbol} what="Earnings" />
            {:else if (view === "options" || view === "ownership") && isDerivativeMarket(symbol)}
              <NotAvailable {symbol} what={view === "options" ? "Options" : "Ownership data"} />
            {:else if view === "analysts"}
              <Analysts {symbol} {quote} {analyst} />
            {:else if view === "earnings"}
              <EarningsView {symbol} {earnings} />
            {:else if view === "stats"}
              <div class="stats-scroll">
                <StatsView {symbol} {stats} />
                <PriceStats {symbol} />
                <Peers {symbol} onopen={openWatched} />
                {#if isDerivativeMarket(symbol)}
                  <NotAvailable {symbol} what="Financials" />
                {:else}
                  <FinancialsView {symbol} {financials} error={financialsError} onretry={() => loadFinancials()} />
                {/if}
              </div>
            {:else if view === "market"}
              <MarketView {market} error={marketError} onretry={() => loadMarket()} onopen={openWatched} symbols={watchlist} {groups} />
            {:else if view === "events"}
              <EventsView
                bind:this={eventsView}
                report={shownEvents}
                error={eventsError}
                loading={eventsLoading}
                {now}
                tab={eventsTab}
                week={eventsRange}
                weekOffset={eventsWeek}
                {today}
                filter={eventFilter}
                watchDates={watchCal}
                watchError={watchCalError}
                watchLoading={watchCalLoading}
                watchAt={watchCalAt}
                watchCount={watchlist.length}
                onrefresh={() => loadEvents(true)}
                onwatchrefresh={() => loadWatchCalendar(true)}
                ontab={showEventsTab}
                onweek={showEventsWeek}
                onfilter={saveEventFilter}
                onopensymbol={openWatched}
              />
            {:else if view === "options"}
              <OptionsView {symbol} {options} error={optionsError} onretry={() => loadOptions(options?.expiry ?? undefined)} onexpiry={loadOptions} onopen={openWatched} bind:side={optionsSide} />
            {:else if view === "ownership"}
              <OwnershipView bind:this={ownershipView} {symbol} />
            {:else if view === "order_book"}
              <OrderBook {symbol} price={quote?.price} />
            {:else if view === "portfolio"}
              <PortfolioView bind:this={portfolioView} {refreshMode} onopen={openWatched} />
            {:else if view === "news"}
              <News {symbol} {groups} {watchlist} bind:scope={newsScope} articles={news} {feed}
                emptyScope={feedSymbols.length === 0} error={newsScope === "symbol" ? newsError : feedError}
                {now} onretry={() => newsScope === "symbol" ? loadNews() : loadFeed()} changePct={quote?.change_pct ?? null} why={whyAsk} />
            {/if}
            {/snippet}
          <div class="pane">
            <div class="dock" class:narrow={dockBox < 651} class:web={web.state.active != null} bind:clientWidth={dockBox}>
              <div class="chart-col">
              {#if web.state.active != null}<WebPane />{/if}
              <div class="charts" class:stacked={showSecond && grid.grid === "stacked"} class:grid={!!gridStyle} style={gridStyle}>
                {#if mainChart}
                  <ChartView
                    bind:this={chartView}
                    {keybinds}
                    redrawKey={displayKey}
                    chart={replay ? replayChart : liveChart}
                    staleNote={replay ? null : chartStale}
                    {mode}
                    {scale}
                    {shadeSessions}
                    timeZone={chartTimeZone}
                    drawings={replay ? tempDrawings : drawings}
                    {drawingBusy}
                    saveDrawings={replay ? saveTempDrawings : saveDrawings}
                    analysis={chartAnalysis}
                    {overlays}
                    earnings={chartEarnings}
                    ratings={chartRatings}
                    news={chartNews}
                    linkedTime={(showSecond && syncHover && syncHover.source !== "main" ? syncHover.t : null) ?? windowHover}
                    onhovertime={(t) => { if (showSecond) hoverFrom("main", t); sendHover(t); }}
                    linkedWindow={showSecond && layout.sync_range && syncWindow && syncWindow.source !== "main" ? syncWindow.w : null}
                    onwindow={showSecond && layout.sync_range ? (w) => (syncWindow = { source: "main", w }) : undefined}
                    replay={!!replay}
                    fills={chartFills}
                    highlight={quizHighlight ?? patternFocus}
                    {chartPatterns}
                    lower={deltaLowerOn ? deltaLower?.bars : null}
                    quote={replay ? null : quote}
                    orderLines={paperLines}
                    onmoveorder={paperMove}
                    fundamentals={chartFundamentals}
                    earningsDates={practice ? [] : Replay.known(earnings?.history ?? [], (e) => e.reported, replayCutoff).map((e) => e.reported)}
                    onpriceaction={replay ? undefined : chartPriceAction}
                    onolder={() => void loadOlder()}
                    loadTo={replay ? undefined : gotoOlder}
                    loadingOlder={olderBusy}
                    bind:compareOpen={chartCompare}
                    bind:gotoOpen={chartGoto}
                    barControls={!zen}
                  />
                {:else if chartError}
                  <div class="msg">
                    {chartError}
                    <button class="btn" onclick={() => loadChart(true)}>Retry</button>
                  </div>
                {:else}
                  <ChartSkeleton />
                {/if}
                {#each shownPanes as pane, i (i)}
                  <ExtraChart
                    bind:this={extraViews[i]}
                    layout={pane}
                    index={i}
                    mainSymbol={symbol}
                    mainRange={range}
                    mainInterval={interval}
                    extended={chartExtended}
                    {refreshMode}
                    {recent}
                    {recentIntervals}
                    redrawKey={displayKey}
                    {mode}
                    {scale}
                    {shadeSessions}
                    timeZone={chartTimeZone}
                    drawings={replay ? tempDrawings : drawings}
                    {drawingBusy}
                    saveDrawings={replay ? saveTempDrawings : saveDrawings}
                    replayAt={replay ? replayCutoff : null}
                    finer={replayChart?.candles ?? []}
                    linkedTime={syncHover && syncHover.source !== i ? syncHover.t : null}
                    onhovertime={(t) => hoverFrom(i, t)}
                    linkedWindow={layout.sync_range && syncWindow && syncWindow.source !== i ? syncWindow.w : null}
                    onwindow={layout.sync_range ? (w) => (syncWindow = { source: i, w }) : undefined}
                    onlayout={(patch) => savePane(i, patch)}
                  />
                {/each}
              </div>
              </div>
              {#if docked}
                <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
                <div
                  class="dock-grip"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize panel"
                  aria-valuenow={dockWidth}
                  tabindex="0"
                  in:dockIn
                  out:dockOut
                  onpointerdown={(e) => { dockDrag = { x: e.clientX, w: dockWidth }; e.currentTarget.setPointerCapture(e.pointerId); }}
                  onpointermove={(e) => { if (dockDrag) setDockWidth(dockDrag.w + dockDrag.x - e.clientX); }}
                  onpointerup={() => (dockDrag = null)}
                  onpointercancel={() => (dockDrag = null)}
                  onkeydown={(e) => {
                    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                    e.preventDefault();
                    e.stopPropagation();
                    setDockWidth(dockWidth + (e.key === "ArrowLeft" ? 24 : -24));
                  }}
                ></div>
                <div class="dock-panel" style:width="{dockWidth}px" in:dockIn out:dockOut>
                  {#key view}
                    <div class="pane" in:paneIn={{}}>{@render panel()}</div>
                  {/key}
                </div>
              {/if}
            </div>
            <div class="drawer">
            {#if replay && replayBars.length}
              <div class="below bar" transition:expand>
              <ReplayBar
                practice={!!practice}
                state={replay}
                intraday={replayIntraday}
                start={replayInput(replayBars[replay.start].t)}
                min={replayInput(replayBars[Replay.MIN_CONTEXT].t)}
                max={replayInput(replayBars[replayBars.length - 1].t)}
                when={replayHeader?.when ?? ""}
                note={replayNote}
                onstart={restartReplay}
                ontoggle={() => replayUpdate(Replay.toggle)}
                onstep={() => replayUpdate(Replay.step)}
                onback={() => replayUpdate(Replay.stepBack)}
                onspeed={(speed) => replayUpdate((s) => Replay.setSpeed(s, speed))}
                onexit={exitReplay}
              />
              </div>
            {/if}
            {#if practice || practiceOpen}
              <div class="below bar" transition:expand>
              <PracticeView
                setup={practiceSetup}
                {groups}
                count={practiceCount}
                exercise={practice}
                result={practiceResult}
                summary={practiceSummary}
                busy={practiceBusy}
                error={practiceError}
                notice={practiceNotice}
                imports={practiceImports}
                onimport={importPracticeBars}
                currency={replayBase?.meta.currency ?? "USD"}
                canDecide={practiceCanDecide}
                canClose={practiceCanClose}
                whenAt={(i) => (replayBars[i] ? replayWhen(replayBars[i].t) : "")}
                mode={practiceMode}
                onmode={(next) => (practiceMode = next)}
                {quiz}
                {quizGuess}
                {quizScore}
                {quizOutcome}
                onanswer={answerQuiz}
                onsetup={(next) => (practiceSetup = next)}
                onstart={startPractice}
                oncancel={cancelPractice}
                ondecide={practiceDecide}
                onclose={practiceClose}
                onend={endPractice}
                onnext={startPractice}
                onchange={changePractice}
                runs={practiceRuns}
                saved={practiceRunId != null}
                saving={practiceSaving}
                onsave={savePracticeRun}
                onopen={openPracticeRun}
                ondelete={deletePracticeRun}
                onannotate={annotatePracticeRun}
              />
              </div>
            {/if}
            {#if view === "paper"}
              <div class="below" transition:expand>
              {#if paperAccount}
                <PaperView
                  account={paperAccount}
                  {symbol}
                  currency={mainChart?.meta.currency ?? quote?.currency ?? "USD"}
                  replay={!!replay}
                  mark={paperMark}
                  markLabel={replay ? "Last revealed close" : "Last quote"}
                  marketBlock={paperMarketBlock}
                  error={paperError}
                  notice={paperNotice}
                  when={paperWhen}
                  onorder={paperOrder}
                  prefill={paperPrefill}
                  snapshot={() => chartView?.chartPng() ?? null}
                  oncancel={paperCancel}
                  oncosts={paperCosts}
                  onreset={paperReset}
                  accounts={paperList}
                  fxRate={paperRate ?? null}
                  oncreate={(name, currency, startingCash, leverage) => paperAccountOp("create_paper_account", { name, currency, startingCash, leverage }, `Created paper account ${name}`)}
                  onrename={(id, name) => paperAccountOp("rename_paper_account", { id, name }, "Paper account renamed")}
                  onswitch={(id) => paperAccountOp("switch_paper_account", { id }, "Switched paper account")}
                  ondelete={(id) => paperAccountOp("delete_paper_account", { id }, "Paper account deleted")}
                  brokerAvailable={brokerAvailable(dataProvider.has_keys, !!replay, !!practice)}
                  brokerOn={paperAlpaca}
                  onbroker={(on) => { paperAlpaca = on; invoke("set_paper_alpaca", { enabled: on }).catch(console.warn); }}
                />
              {:else}
                <div class="msg">{paperError ?? "Loading the simulated account…"}</div>
              {/if}
              </div>
            {:else if view === "dashboard"}
              <div class="below" transition:expand>
              <StrategyDashboard loadBars={backtestBarsFor} ctx={pineContext} clock={mainChart ? clockFor(mainChart.meta) : undefined} currency={mainChart?.meta.currency ?? "USD"} when={chartWhen} onbacktest={() => (backtestOpen = true)} />
              </div>
            {/if}
            </div>
          </div>
      </section>
      {#if sides.watch}
        <aside class="watch-rail" aria-label="Watchlist" transition:sideIn>
          <header>
            <h2>Watchlist</h2>
            <button class="close" aria-label="Hide watchlist" title={keyTip("Hide watchlist", keybinds.toggle_watchlist)} onclick={() => setWatchRail(false)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </header>
          <Watchlist bind:this={watchlistView} {refreshMode} symbols={watchlist} {groups} current={symbol} sort={watchlistSort} view={watchlistLayout} columns={watchlistColumns} {screens} {screenColumns} bind:tab={groupTab} onopen={(s) => { if (s !== symbol) void openSymbol(s); }} onstar={toggleWatched} onwatchlist={saveWatchlist} ongroups={saveGroups} onsort={saveSort} onview={saveWatchlistLayout} oncolumns={saveWatchlistColumns} onsavescreen={saveScreen} ondeletescreen={deleteScreen} onscreencolumns={saveScreenColumns} />
        </aside>
      {/if}
      <PanelRail groups={railGroups} onpick={(id) => RAIL_PICK[id]()} />
    </main>
    <Footer
      {quote}
      {dataProvider}
      error={hotkeyError}
      {status}
      {quoteLabel}
      {chartLabel}
      {delayText}
      settingsOn={settingsOpen}
      onsettings={() => (settingsOpen = !settingsOpen)}
      changelogOn={changelog.open}
      onchangelog={() => (changelog.open ? (changelog.open = false) : openChangelog())}
      alertsOn={alertsOpen}
      alertsTitle={keyTip("Alerts", keybinds.alerts)}
      onalerts={replay || practice ? undefined : () => (alertsOpen = !alertsOpen)}
      {refreshing}
      {refreshStatus}
      onrefresh={refresh}
    />
    {#if shortcutsOpen}<ShortcutSheet {keybinds} onclose={() => (shortcutsOpen = false)} />{/if}
    {#if settingsOpen}
      <Settings bind:custom bind:theme bind:textSize bind:palette bind:refreshMode extended={chartExtended} shade={shadeSessions} timeZone={chartTimeZone} onextended={saveChartExtended} onshade={saveShadeSessions} ontimezone={saveChartTimeZone} bind:hotkey bind:error={hotkeyError} {defaultHotkey} bind:keybinds bind:dots jump={settingsJump} ontour={() => { settingsOpen = false; settingsJump = null; tourOpen = true; }} onclose={() => { settingsOpen = false; settingsJump = null; }} />
    {/if}
    {#if changelog.open}
      <Changelog version={changelog.version} onclose={() => (changelog.open = false)} />
    {/if}
    {#if alertsOpen}
      <AlertsOverlay {symbol} {quote} {alerts} {groups} closeTitle={keyTip("Close alerts", keybinds.alerts)} onclose={() => (alertsOpen = false)} blocked={econ ? `Price alerts need live market data; ${symbol} is an economic series.` : csv ? `Price alerts need live data; ${symbol} is an imported CSV.` : pair ? `Price alerts need one real symbol; ${symbol} is a spread or ratio.` : null} onchange={(next) => (alerts = next)} onopen={(s) => { alertsOpen = false; openWatched(s); }} interval={chart?.interval ?? ""} drawings={drawings[symbol.toUpperCase()] ?? []} onnote={(id) => { alertsOpen = false; view = "chart"; void tick().then(() => chartView?.showNote(id)); }} />
    {/if}
    <BacktestOverlay open={backtestOpen} closeTitle={keyTip("Close backtest", keybinds.backtest)} onclose={() => (backtestOpen = false)} report={backtestReport} candles={backtestCandles} busy={backtestBusy || backtestRunning || backtestLowerBusy} running={backtestRunning} error={backtestOut.error ?? backtestNote} intrabar={backtestLower?.key === backtestLowerKey ? backtestLower?.data : null} loadIntrabar={intrabarFor} unfiltered={backtestOut.unfiltered} ctx={pineContext} clock={mainChart ? clockFor(mainChart.meta) : undefined} currency={mainChart?.meta.currency ?? "USD"} when={chartWhen} symbol={mainChart?.meta.symbol ?? symbol} {watchlist} loadBars={backtestBarsFor} onrun={(run) => (backtestRun = run)} />
    {#if indicatorsPanel.open}
      <Indicators config={indicators ?? null} presets={indicatorPresets} onsave={saveIndicators} onsavepreset={savePreset} ondeletepreset={deletePreset} onrenamepreset={renamePreset} onclose={() => (indicatorsPanel.open = false)} />
    {/if}
    {#if pineEditor.open}
      <PineEditor {symbol} interval={chart?.interval ?? ""} {chart} onclose={() => (pineEditor.open = false)} />
    {/if}
    {#if tourOpen}
      <Tour {hotkey} onclose={() => { tourOpen = false; invoke("set_tour_seen").catch(console.warn); }} />
    {/if}
    {#if searchOpen}
      <CommandSearch initial={searchText} {recent} current={symbol} groups={groups.map((g) => g.name)} onrun={runCommand} onclose={() => (searchOpen = false)} />
    {/if}
    <UndoFuse entry={undoEntry} ondone={() => (undoEntry = null)} />
    <WhatsNew />
  </div>
{/if}

<style>
  .app.zen .left-wrap,
  .app.zen .toolbar,
  .app.zen .watch-rail,
  .app.zen :global(.rail),
  .app.zen > :global(footer) {
    display: none;
  }
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  main {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  section {
    flex: 1 1 386px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 12px 12px 6px 14px;
  }
  section:has(.dock-panel) {
    flex-basis: 677px;
  }
  .pane {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .charts {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    gap: 10px;
  }
  .charts.stacked {
    flex-direction: column;
  }
  .charts.grid {
    display: grid;
  }
  .charts.grid > :global(:first-child) {
    grid-row: span var(--main-rows);
  }
  .dock {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
  }
  .dock:has(.dock-panel) .charts {
    overflow: hidden;
  }
  .chart-col {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .dock:has(.dock-panel) .chart-col {
    min-width: 360px;
  }
  .foot-btn {
    flex: none;
    width: 26px;
    height: 26px;
    padding: 5px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .foot-btn:hover:not(:disabled),
  .foot-btn.on {
    background: var(--surface);
    color: var(--text);
  }
  .foot-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .foot-btn svg,
  .more-btn svg,
  .watch-rail .close svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .drawer {
    display: contents;
  }
  .below {
    flex: 0 1 auto;
    min-height: 0;
    max-height: 56%;
    display: flex;
    flex-direction: column;
  }
  .drawer .below > :global(*) {
    max-height: none;
  }
  .below.bar {
    flex: none;
    max-height: none;
  }
  .dock-grip {
    flex: none;
    width: 7px;
    margin: 0 2px;
    border-left: 1px solid var(--faint);
    cursor: col-resize;
    touch-action: none;
  }
  .watch-rail header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .watch-rail h2 {
    margin: 0;
    font-size: 13px;
  }
  .watch-rail .close {
    border: 0;
    background: none;
    font-size: 18px;
    line-height: 1;
    color: var(--muted);
    cursor: pointer;
  }
  .watch-rail .close:hover {
    color: var(--text);
  }
  .watch-rail {
    flex: 0 1000 auto;
    width: 250px;
    min-width: 200px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 12px 10px 6px;
    border-left: 1px solid var(--faint);
    overflow: hidden;
  }
  .watch-rail .close {
    width: 22px;
    height: 22px;
    padding: 4px;
  }
  aside.watch-rail :global(.grid) {
    grid-template-columns: minmax(0, 1fr);
    --row-h: 92px;
  }
  aside.watch-rail :global(.sort) {
    flex-wrap: wrap;
  }
  .stats-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .stats-scroll > :global(*) {
    overflow: visible;
  }
  .left-wrap {
    flex: 0 1000 auto;
    min-width: 180px;
    display: flex;
    min-height: 0;
  }
  .left-wrap > :global(aside) {
    flex-shrink: 1;
    min-width: 0;
  }
  .left-grip {
    flex: none;
    width: 7px;
    margin: 0 -3px 0 -4px;
    position: relative;
    z-index: 1;
    cursor: col-resize;
    touch-action: none;
  }
  .left-grip:hover,
  .left-grip:focus-visible {
    background: linear-gradient(90deg, transparent 3px, var(--accent) 3px 4px, transparent 4px);
    outline: none;
  }
  .dock-grip:hover,
  .dock-grip:focus-visible {
    border-left-color: var(--accent);
    outline: none;
  }
  .dock-panel {
    flex: 0 1 auto;
    max-width: 70%;
    min-width: 280px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0 8px;
  }
  .dock.narrow:has(.dock-panel) .chart-col,
  .dock.narrow .dock-grip {
    display: none;
  }
  .dock.narrow.web:has(.dock-panel) .chart-col {
    display: flex;
  }
  .dock.narrow.web .dock-panel {
    display: none;
  }
  .dock.narrow .dock-panel {
    flex: 1;
    width: auto !important;
    min-width: 0;
    max-width: none;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    padding: 3px 5px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--surface);
  }
  .toolbar .seg {
    border: 0;
    background: none;
    padding: 0;
    gap: 1px;
    align-items: center;
  }
  .toolbar :global(select:not([multiple])) {
    height: 26px;
    field-sizing: content;
    border-color: transparent;
    background-color: transparent;
    font-size: 12px;
    transition: background-color var(--motion-fast) var(--ease-out);
  }
  .toolbar :global(select:not([multiple]):hover:not(:disabled)),
  .toolbar :global(select[data-open]) {
    background-color: var(--bg);
  }
  .toolbar .seg button {
    height: 26px;
    padding: 0 9px;
    font-size: 12px;
  }
  .toolbar .ranges button {
    padding: 0 7px;
  }
  .toolbar .seg button.icon {
    padding: 0 6px;
  }
  .toolbar .seg button:hover:not(:disabled):not(.on) {
    color: var(--text);
  }
  .toolbar .nav button,
  .toolbar .more-btn {
    width: 26px;
    height: 26px;
    padding: 5px;
    border: 0;
    background: none;
  }
  .toolbar .nav button:hover:not(:disabled),
  .toolbar .more-btn:hover,
  .toolbar .more-btn.on,
  .toolbar .foot-btn:hover:not(:disabled),
  .toolbar .foot-btn.on {
    background: var(--bg);
    color: var(--text);
  }
  .toolbar .type-num {
    height: 22px;
    margin-left: 2px;
  }
  .toolbar .bar-items > .bar-item + .bar-item::before {
    content: "";
    position: absolute;
    left: -5px;
    top: 6px;
    bottom: 6px;
    width: 1px;
    background: var(--faint);
  }
  .toolbar.web :is(.bar-fit, .ranges, .foot-btn) {
    display: none;
  }
  .bar-fit {
    flex: 1;
    min-width: 26px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .bar-items,
  .bar-group {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .bar-item {
    position: relative;
    flex: none;
    display: flex;
  }
  .more {
    position: relative;
    flex: none;
  }
  .more-btn {
    width: 24px;
    height: 24px;
    padding: 3px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--muted);
    cursor: pointer;
  }
  .more-btn:hover,
  .more-btn.on {
    color: var(--text);
  }
  .more-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    padding: 8px;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .more-menu[hidden] {
    display: none;
  }
  .nav {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .nav button {
    width: 24px;
    height: 24px;
    padding: 3px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .nav button:hover:not(:disabled) {
    background: var(--surface);
    color: var(--text);
  }
  .nav button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .nav svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .seg {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .type-num {
    width: 56px;
    border: 0;
    background: none;
    color: var(--text);
  }
  .seg button {
    border: 0;
    background: none;
    padding: 3px 10px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
    transition:
      background-color var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out),
      box-shadow var(--motion-fast) var(--ease-out);
  }
  .seg button.icon {
    display: flex;
    align-items: center;
    padding: 3px 6px;
  }
  .seg button.icon svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .seg button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .grid-pick {
    border: 0;
    background: none;
    color: var(--muted);
    border-radius: 5px;
    font-size: 12px;
  }
  .grid-pick.on {
    background: var(--bg);
    color: var(--text);
  }
  .ranges {
    flex: 0 1 auto;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .ranges button {
    padding: 3px 8px;
    font-weight: 600;
    font-size: 12px;
  }
  .spin {
    width: 12px;
    height: 12px;
    margin-left: 8px;
    border: 2px solid var(--faint);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation-duration: 2.4s;
    }
  }
</style>
