import { getCurrentWindow } from "@tauri-apps/api/window";
import { tick } from "svelte";
import type ChartView from "../../chart/Chart.svelte";
import type { Panel } from "../../lib/ui/command";
import type { SettingEntry } from "../../lib/ui/settingsSearch";
import { changelog } from "../../lib/ui/whatsNew.svelte";
import type { RefreshView } from "../../lib/watchlist/refresh";
import type EventsView from "../../market/Events.svelte";
import type PortfolioView from "../../paper/Portfolio.svelte";
import type OwnershipView from "../../symbol/Ownership.svelte";
import type Watchlist from "../../watchlist/Watchlist.svelte";
import type Toolbar from "../Toolbar.svelte";
import type { Workspace } from "./workspace.svelte";

export const PAIR_BLOCKED: Record<string, string> = { news: "News", analysts: "Analyst ratings", earnings: "Earnings", stats: "Stats and financials", options: "Options", ownership: "Ownership data", order_book: "Order books" };
export const CHART_VIEWS: RefreshView[] = ["chart", "technicals", "paper", "backtest"];
const REPLAY_BLOCKED: Panel[] = ["news", "options", "ownership", "market", "events", "analysts", "earnings", "stats", "backtest", "dashboard", "portfolio", "order_book"];

export function createPanels(app: Workspace) {
  let settingsOpen = $state(false);
  let tourOpen = $state(false);
  let shortcutsOpen = $state(false);
  let alertsOpen = $state(false);
  let searchOpen = $state(false);
  let searchText = $state("");
  let zen = $state(false);
  let settingsJump = $state<SettingEntry | null>(null);
  let view = $state<RefreshView>("chart");
  let watchlistView: Watchlist | undefined = $state();
  let ownershipView: OwnershipView | undefined = $state();
  let portfolioView: PortfolioView | undefined = $state();
  let eventsView: EventsView | undefined = $state();
  let chartView: ChartView | undefined = $state();
  let toolbar: Toolbar | undefined = $state();

  function closeSettings() {
    settingsOpen = false;
    settingsJump = null;
  }

  function startTour() {
    closeSettings();
    tourOpen = true;
  }

  function toggleStats() {
    view = view === "stats" ? "chart" : "stats";
    if (view === "stats" && app.info.financialsSym !== app.nav.symbol) app.info.loadFinancials();
  }

  function toggleNews() {
    view = view === "news" ? "chart" : "news";
    if (view === "news") app.news.load();
  }

  function limitViews() {
    if (app.replay.state && view !== "chart" && view !== "technicals" && (app.practice.exercise || view !== "paper")) view = "chart";
    if (app.replay.state) app.backtest.open = false;
    if (app.backtest.open) app.backtest.marks = true;
    else if (view !== "chart") app.backtest.marks = false;
  }

  function toggleEvents() {
    view = view === "events" ? "chart" : "events";
    if (view === "events") app.market.loadEventsView();
  }

  function toggleOptions() {
    view = view === "options" ? "chart" : "options";
    if (view === "options") app.info.loadOptions();
  }

  function toggleMarket() {
    view = view === "market" ? "chart" : "market";
    if (view === "market") app.market.load();
  }
  let chartCompare = $state(false);
  let chartGoto = $state(false);

  const flip = (v: RefreshView) => (view = view === v ? "chart" : v);

  async function openPanel(panel: Panel): Promise<string | null> {
    if (app.practice.exercise) return "Exit practice first";
    if (app.replay.state && REPLAY_BLOCKED.includes(panel)) return "Exit bar replay first";
    if (panel === "alerts") alertsOpen = true;
    else if (panel === "backtest") app.backtest.open = true;
    else if (panel === "screener") {
      view = "watchlist";
      await tick();
      watchlistView?.screen();
    } else if (panel === "watchlist") app.sides.setWatchRail(true);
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

  function setZen(on: boolean) {
    zen = on;
    if (on) view = "chart";
    getCurrentWindow().setFullscreen(on).catch(console.warn);
  }

  function openChangelog(version = "") {
    changelog.version = version;
    changelog.open = true;
  }

  return {
    get view() { return view; },
    set view(next) { view = next; },
    get settingsOpen() { return settingsOpen; },
    set settingsOpen(next) { settingsOpen = next; },
    get tourOpen() { return tourOpen; },
    set tourOpen(next) { tourOpen = next; },
    get shortcutsOpen() { return shortcutsOpen; },
    set shortcutsOpen(next) { shortcutsOpen = next; },
    get alertsOpen() { return alertsOpen; },
    set alertsOpen(next) { alertsOpen = next; },
    get searchOpen() { return searchOpen; },
    set searchOpen(next) { searchOpen = next; },
    get searchText() { return searchText; },
    set searchText(next) { searchText = next; },
    get zen() { return zen; },
    get settingsJump() { return settingsJump; },
    set settingsJump(next) { settingsJump = next; },
    closeSettings,
    startTour,
    setZen,
    openChangelog,
    open: openPanel,
    showChart,
    get toolbar() { return toolbar; },
    set toolbar(next) { toolbar = next; },
    get chartView() { return chartView; },
    set chartView(next) { chartView = next; },
    get compareOpen() { return chartCompare; },
    set compareOpen(next) { chartCompare = next; },
    get gotoOpen() { return chartGoto; },
    set gotoOpen(next) { chartGoto = next; },
    get watchlistView() { return watchlistView; },
    set watchlistView(next) { watchlistView = next; },
    get ownershipView() { return ownershipView; },
    set ownershipView(next) { ownershipView = next; },
    get portfolioView() { return portfolioView; },
    set portfolioView(next) { portfolioView = next; },
    get eventsView() { return eventsView; },
    set eventsView(next) { eventsView = next; },
    flip,
    toggleStats,
    toggleNews,
    toggleEvents,
    toggleOptions,
    toggleMarket,
    limitViews,
  };
}
