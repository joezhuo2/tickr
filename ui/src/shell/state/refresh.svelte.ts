import { invoke } from "@tauri-apps/api/core";
import { refreshOutcome } from "../../lib/watchlist/refresh";
import { PAIR_BLOCKED } from "./panels.svelte";
import type { Workspace } from "./workspace.svelte";

export function createRefresh(app: Workspace) {
  let refreshing = $state(false);
  let refreshStatus = $state<ReturnType<typeof refreshOutcome> | null>(null);
  let finishQuote: ((error?: string) => void) | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshContext = 0;
  function resetStatus() {
    app.panels.view;
    app.nav.symbol;
    app.news.scope;
    refreshContext++;
    refreshStatus = null;
    clearTimeout(statusTimer);
  }

  function showFailure(text: string) {
    clearTimeout(statusTimer);
    refreshStatus = { text, error: true };
    statusTimer = setTimeout(() => (refreshStatus = null), 10_000);
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    refreshStatus = null;
    clearTimeout(statusTimer);
    const activeView = app.panels.view;
    const context = refreshContext;
    const quoteDone = new Promise<string | undefined>((resolve) => {
      finishQuote = (error) => {
        clearTimeout(refreshTimer);
        finishQuote = undefined;
        resolve(error);
      };
      refreshTimer = setTimeout(() => finishQuote?.("Quote refresh timed out"), 15_000);
    });
    if (app.nav.csv) finishQuote?.();
    else if (app.win.persist) invoke("refresh_quote").catch((e) => finishQuote?.(String(e)));
    else void app.quote.poll();
    const chartDone = app.chart.load(true, true);
    for (const v of app.layout.extraViews) void v?.load(true);
    let panelDone: Promise<string | void>;
    switch (app.nav.pair && activeView in PAIR_BLOCKED ? "chart" : activeView) {
      case "news": panelDone = app.news.scope === "symbol" ? app.news.load(true) : app.news.loadFeed(app.news.scope, [...app.news.feedSymbols], true); break;
      case "earnings": panelDone = app.info.loadEarnings(true); break;
      case "stats": panelDone = Promise.all([app.info.loadStats(true), app.info.loadFinancials(true)]).then(([a, b]) => a ?? b); break;
      case "analysts": panelDone = Promise.all([app.info.loadAnalyst(true), app.info.loadRatingChanges(true)]).then((errors) => errors.find(Boolean)); break;
      case "events": panelDone = app.market.eventsTab === "watchlist" ? app.market.loadWatchCalendar(true, true) : app.market.eventsTab === "calendar" ? Promise.all([app.market.loadEvents(true, true), app.market.loadWatchCalendar(true, true)]).then((errors) => errors.find(Boolean)) : app.market.loadEvents(true, true); break;
      case "market": panelDone = app.market.load(true); break;
      case "options": panelDone = app.info.loadOptions(app.info.options?.expiry ?? undefined, true); break;
      case "ownership": panelDone = Promise.resolve(app.panels.ownershipView?.refresh()); break;
      case "watchlist": panelDone = app.panels.watchlistView?.refresh() ?? Promise.resolve(); break;
      case "portfolio": panelDone = app.panels.portfolioView?.refresh() ?? Promise.resolve(); break;
      default: panelDone = chartDone;
    }
    const panelError = (await Promise.all([panelDone, quoteDone, chartDone]))[0];
    refreshing = false;
    if (context !== refreshContext) return;
    refreshStatus = refreshOutcome(activeView, panelError || undefined);
    if (!refreshStatus.error) statusTimer = setTimeout(() => (refreshStatus = null), 3_000);
  }

  return {
    get busy() { return refreshing; },
    get status() { return refreshStatus; },
    get finishQuote() { return finishQuote; },
    get refreshTimer() { return refreshTimer; },
    get statusTimer() { return statusTimer; },
    run: refresh,
    showFailure,
    resetStatus,
  };
}
