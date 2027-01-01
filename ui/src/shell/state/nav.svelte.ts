import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { fetchChart } from "../../lib/chart/chartFetch";
import { isCombo, parseFormula } from "../../lib/chart/combo";
import { isCsvSymbol } from "../../lib/chart/csvSymbol";
import { emptyHistory, goBack, type History, type Move, pushRecent, visit } from "../../lib/chart/history";
import * as Scrollback from "../../lib/chart/scrollback";
import { LINK_EVENT } from "../../lib/chart/windowLink";
import { isEconSymbol } from "../../lib/market/econSeries";
import { baseFor, isCustom, type QuoteState, validInterval } from "../../lib/types";
import { prefs } from "../../lib/ui/prefsStore.svelte";
import { local } from "../../lib/ui/storage";
import { storedView, storeView, type SymbolView } from "../../lib/watchlist/symbolMemory";
import type { Workspace } from "./workspace.svelte";

export function createNav(app: Workspace) {
  let symbol = $state("");
  let range = $state("1d");
  let interval = $state("auto");
  let recent = $state<string[]>([]);
  let recentIntervals = $state<string[]>([]);
  let history = $state<History>(emptyHistory());
  let navigating = false;
  let picking = 0;
  let chartSettingsWrite = Promise.resolve();

  const econ = $derived(isEconSymbol(symbol));
  const csv = $derived(isCsvSymbol(symbol) || econ);
  const pair = $derived(isCombo(symbol) || csv);

  async function pickSymbol(next: string): Promise<string | null> {
    if (navigating) return "Still switching symbol";
    picking++;
    try {
      const error = await switchSymbol(next, true);
      if (!error && app.win.linked) emit(LINK_EVENT, { from: app.win.id, kind: "symbol", symbol }).catch(console.warn);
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
      if (error) app.refresh.showFailure(`Could not open ${m.to}: ${error}`);
      else history = m.history;
    } finally {
      navigating = false;
    }
  }

  let pickSeq = 0;
  let pickedSeq = 0;

  function restoreBackendSymbol() {
    if (!app.win.persist || pair) return;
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
          state = app.win.persist ? await invoke<QuoteState>("set_symbol", { symbol: next }) : await app.quote.ownQuote(next);
        } catch (e) {
          if (!combo) throw e;
          await fetchChart(text, { range, interval: baseFor(interval, range) ?? interval, extended: app.settings.extended, overnight: app.settings.overnight });
          if (!isCombo(text)) throw e;
          both = true;
        }
      }
      if (mine < pickedSeq) {
        if (state) restoreBackendSymbol();
        return null;
      }
      pickedSeq = mine;
      if (state) app.quote.state = state;
      app.replay.exit();
      const from = symbol;
      symbol = both ? text : (app.quote.state.quote?.symbol ?? next.toUpperCase());
      if (record) history = visit(history, from, symbol);
      recent = pushRecent(recent, symbol);
      const remembered = prefs.symbol_memory ? storedView(local, symbol) : null;
      if (remembered) restoreView(remembered);
      app.analysis.clear();
      app.info.logo = undefined;
      app.chart.load();
      app.info.analyst = undefined;
      app.info.earnings = undefined;
      app.info.ratingChanges = [];
      app.info.stats = undefined;
      app.info.financials = undefined;
      app.info.financialsSym = "";
      app.info.financialsError = null;
      app.info.options = undefined;
      if (both || offline) {
        app.news.articles = [];
        return null;
      }
      app.info.loadLogo();
      app.info.loadAnalyst();
      app.info.loadEarnings();
      app.info.loadRatingChanges();
      app.info.loadStats();
      if (app.panels.view === "stats") app.info.loadFinancials();
      app.news.load();
      if (app.panels.view === "options") app.info.loadOptions();
      return null;
    } catch (e) {
      return mine < pickedSeq ? null : String(e);
    }
  }

  async function openSymbol(next: string) {
    const error = await pickSymbol(next);
    if (error) app.refresh.showFailure(`Could not open ${next}: ${error}`);
  }

  async function openWatched(next: string) {
    app.panels.view = "chart";
    if (next !== symbol) await openSymbol(next);
  }

  function setRange(r: string) {
    if (r === range) return;
    app.replay.exit();
    range = r;
    interval = validInterval(range, interval);
    app.analysis.clear();
    if (app.win.persist)
      chartSettingsWrite = chartSettingsWrite
        .then(() => invoke<void>("set_range", { range: r }))
        .catch(console.warn);
    app.chart.load();
  }

  function changeInterval(next: string) {
    if (next === interval) return;
    if (app.practice.exercise) app.replay.exit();
    applyInterval(next);
    app.analysis.clear();
    app.chart.load(true, false, !!app.replay.state);
  }

  function restoreView(v: SymbolView) {
    if (v.mode !== app.settings.mode) app.settings.setMode(v.mode);
    if (v.interval !== interval) applyInterval(v.interval);
  }

  function rememberView() {
    if (prefs.symbol_memory && symbol && !app.practice.exercise && !app.replay.state) storeView(local, symbol, { interval, mode: app.settings.mode });
  }

  function applyInterval(next: string) {
    const r = Scrollback.rangeFor(range, next);
    const moved = r !== range;
    range = r;
    interval = validInterval(range, next);
    const saved = interval;
    if (isCustom(saved)) recentIntervals = pushRecent(recentIntervals, saved);
    if (app.win.persist)
      chartSettingsWrite = chartSettingsWrite
        .then(() => (moved ? invoke<void>("set_range", { range: r }) : undefined))
        .then(() => invoke<void>("set_interval", { interval: saved }))
        .catch(console.warn);
  }

  async function restoreChart(before: { symbol: string; range: string; interval: string }) {
    if (symbol !== before.symbol) {
      if (history.back.at(-1) === before.symbol) await navigate(goBack);
      else await pickSymbol(before.symbol);
    }
    if (range !== before.range) setRange(before.range);
    if (interval !== before.interval) changeInterval(before.interval);
  }

  return {
    get symbol() { return symbol; },
    set symbol(next) { symbol = next; },
    get range() { return range; },
    set range(next) { range = next; },
    get interval() { return interval; },
    set interval(next) { interval = next; },
    get recent() { return recent; },
    set recent(next) { recent = next; },
    get recentIntervals() { return recentIntervals; },
    set recentIntervals(next) { recentIntervals = next; },
    get history() { return history; },
    get econ() { return econ; },
    get csv() { return csv; },
    get pair() { return pair; },
    pick: pickSymbol,
    go: navigate,
    switchSymbol,
    open: openSymbol,
    openWatched,
    setRange,
    changeInterval,
    restore: restoreChart,
    rememberView,
  };
}
