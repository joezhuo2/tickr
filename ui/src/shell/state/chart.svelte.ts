import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import * as ChartAlertRules from "../../lib/alerts/chartAlerts";
import { inBackground } from "../../lib/alerts/chartAlertSchedule";
import { chartAlerts, fireChartAlerts } from "../../lib/alerts/chartAlertStore.svelte";
import { aggregateChart, volumeGrowth, withQuote } from "../../lib/chart/aggregate";
import { chartCacheKey, fetchChart, fetchOlder as olderBars } from "../../lib/chart/chartFetch";
import { footprintReason } from "../../lib/chart/footprint";
import { type IntrabarData, intrabarKey, type IntrabarSetting, loadIntrabar } from "../../lib/chart/intrabar";
import * as Scrollback from "../../lib/chart/scrollback";
import { followTrades } from "../../lib/chart/tickFeed.svelte";
import { fullTime } from "../../lib/format";
import { rangeChange } from "../../lib/market/performance";
import { clockFor } from "../../lib/options/strategy";
import { displayOffset, isIntraday } from "../../lib/session";
import { shouldAnalyze } from "../../lib/studies/indicators";
import { studies, studySettings } from "../../lib/studies/studyStore.svelte";
import { type Bars, baseFor, type Candle, type Chart, intervalLabel, isTradeInterval, type QuoteState, RANGES } from "../../lib/types";
import { prefs } from "../../lib/ui/prefsStore.svelte";
import { chartDue } from "../../lib/watchlist/ticker";
import type { Workspace } from "./workspace.svelte";

export function createChart(app: Workspace) {
  let chart = $state.raw<Chart | null>(null);
  let chartError = $state<string | null>(null);
  let loading = $state(false);
  let chartSeq = 0;
  let chartAt = 0;
  let chartSession: NonNullable<QuoteState["quote"]>["session"] | undefined;
  /** Charts fetched this session, keyed "SYMBOL|range|interval". */
  const cache = new Map<string, { chart: Chart; at: number }>();
  const cacheKey = () => chartCacheKey(app.nav.symbol, app.nav.range, app.nav.interval, app.settings.extended, app.settings.overnight);
  const footOff = $derived(footprintReason(app.nav.symbol));

  const shownChart = $derived(chart && chart.meta.symbol.toUpperCase() === app.nav.symbol.toUpperCase() ? chart : null);
  const rangeMove = $derived.by(() => {
    const move = shownChart && rangeChange(app.nav.range, Scrollback.ownCandles(shownChart.candles, olderOwn.get(cacheKey())), app.quote.current?.price);
    return move ? { ...move, label: RANGES.find((r) => r.id === app.nav.range)?.label ?? app.nav.range } : null;
  });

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
      if (chart && shouldAnalyze(!!app.analysis.result, app.analysis.indicators?.keep_analysis ?? false)) void app.analysis.run(true);
    }, 400);
  }

  async function fetchOlder(): Promise<boolean> {
    const c = chart;
    const key = cacheKey();
    const base = cache.get(key)?.chart;
    if (!c || !base || app.replay.state || olderDone.has(key) || !base.candles.length) return false;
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
        chart = aggregateChart(merged, app.nav.interval);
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
    if (app.replay.state && !retime) return;
    const mine = ++chartSeq;
    const key = cacheKey();
    const hit = cache.get(key);
    if (hit) keepChart(key, hit);
    if (!manual) chart = hit ? aggregateChart(hit.chart, app.nav.interval) : null;
    chartError = null;
    if (hit && !force && !shouldAnalyze(!!app.analysis.result, app.analysis.indicators?.keep_analysis ?? false) && Date.now() - hit.at < prefs.refresh_secs * 1000) {
      loading = false;
      chartAt = hit.at;
      chartSession = undefined;
      return;
    }
    loading = true;
    try {
      const c = await fetchChart(app.nav.symbol, { range: app.nav.range, interval: baseFor(app.nav.interval, app.nav.range) ?? app.nav.interval, extended: app.settings.extended, overnight: app.settings.overnight });
      if (mine !== chartSeq) return;
      const merged = withOlder(key, c);
      keepChart(key, { chart: merged, at: Date.now() });
      chart = aggregateChart(merged, app.nav.interval);
      if (retime) app.replay.retime(chart);
      chartAt = Date.now();
      chartSession = app.quote.state.quote?.session;
      loading = false;
      if (shouldAnalyze(!!app.analysis.result, app.analysis.indicators?.keep_analysis ?? false)) void app.analysis.run(true);
    } catch (e) {
      if ((!manual || !chart) && mine === chartSeq) chartError = String(e);
      if (retime && mine === chartSeq && app.replay.state) app.replay.note = `Could not load ${intervalLabel(app.nav.interval)} candles: ${e}`;
      return String(e);
    } finally {
      if (mine === chartSeq) loading = false;
    }
  }

  function checkAlerts() {
    const c = chart;
    if (!c || app.replay.state) return;
    untrack(() => fireChartAlerts((list) => ChartAlertRules.due(list, c.meta.symbol, c.interval, c.candles, clockFor(c.meta))));
  }

  function chartWhen(t: number): string {
    const c = mainChart;
    return c ? fullTime(t, displayOffset(t, app.settings.timeZone, { timezone: c.meta.timezone, gmtoffset: c.meta.gmtoffset }, c.interval), c.interval) : "";
  }
  const mainChart = $derived(app.replay.state ? app.replay.chart : chart);
  let ticked = $state.raw<{ from: Chart; chart: Chart } | null>(null);
  const liveChart = $derived(prefs.live_candles && ticked && ticked.from === chart ? ticked.chart : chart);
  const grewBy = volumeGrowth();
  function tickChart() {
    const grew = app.quote.current ? grewBy(app.quote.current) : 0;
    if (!prefs.live_candles || !chart || !app.quote.current || app.practice.exercise) return;
    const base = ticked?.from === chart ? ticked.chart : chart;
    const next = withQuote(base, app.quote.current, grew);
    if (next !== base) ticked = { from: chart, chart: next };
  }

  let deltaLower = $state.raw<{ key: string; bars: Candle[] } | null>(null);
  const deltaLowerOn = $derived(studies.vdelta || studies.cvd || studySettings.extras.some((x) => x.study === "vdelta" || x.study === "cvd"));
  const deltaLowerKey = $derived(deltaLowerOn && mainChart?.candles.length ? intrabarKey({ on: true, tf: "auto" }, mainChart.meta.symbol, app.nav.interval, !!mainChart.extended, mainChart.candles) : null);

  function followDelta() {
    const key = deltaLowerKey;
    untrack(() => {
      if (!key || deltaLower?.key === key || !mainChart) return;
      void intrabarFor(mainChart.meta.symbol, mainChart.candles, { on: true, tf: "auto" })
        .catch(() => null)
        .then((data) => {
          if (deltaLowerKey === key) deltaLower = { key, bars: data?.bars ?? [] };
        });
    });
  }

  async function intrabarFor(sym: string, candles: readonly Candle[], setting: IntrabarSetting): Promise<IntrabarData | null> {
    const base = cache.get(cacheKey())?.chart ?? mainChart;
    if (!base) return null;
    const extended = (base.extended ?? false) && !/(d|wk|mo)$/.test(app.nav.interval);
    return loadIntrabar((tf, start, end) => invoke<Bars>("get_bars", { symbol: sym, interval: tf, start, end, extended }).then((b) => b.bars), candles, app.nav.interval, setting);
  }

  const alertsNeedChart = () => app.settings.refreshMode !== "low_power" && chartAlerts.list.some((a) => a.enabled && a.symbol === app.nav.symbol && a.interval === app.nav.interval && !(chartAlerts.background && inBackground(a)));

  function refreshChart() {
    if ((document.hidden && !alertsNeedChart()) || loading || !isIntraday(chart?.interval ?? "")) return;
    const settled = app.quote.state.quote?.session === "closed" && chartSession === "closed" && (!chart?.overnight || !!chart.overnight_note);
    if (chartDue(chartAt, Date.now(), prefs.refresh_secs, settled)) loadChart(true);
  }

  function followTicks() {
    if (!isTradeInterval(app.nav.interval)) return;
    let live = 0;
    const sym = app.nav.symbol;
    const free = () => !document.hidden && !app.replay.state && !app.practice.exercise && !loading;
    const stop = app.nav.pair ? undefined : followTrades(sym, app.nav.interval, app.nav.range, () => app.settings.extended, (next) => {
      if (sym !== app.nav.symbol || app.replay.state || app.practice.exercise || !chart) return;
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
  }

  return {
    get data() { return chart; },
    get error() { return chartError; },
    get loading() { return loading; },
    set loading(next) { loading = next; },
    get seq() { return chartSeq; },
    set seq(next) { chartSeq = next; },
    cache,
    key: cacheKey,
    get shown() { return shownChart; },
    get rangeMove() { return rangeMove; },
    get olderBusy() { return olderBusy; },
    olderDone,
    olderKept,
    olderOwn,
    loadOlder,
    gotoOlder,
    load: loadChart,
    get footOff() { return footOff; },
    get main() { return mainChart; },
    get live() { return liveChart; },
    tick: tickChart,
    refresh: refreshChart,
    get deltaLower() { return deltaLower; },
    get deltaLowerOn() { return deltaLowerOn; },
    intrabarFor,
    when: chartWhen,
    checkAlerts,
    followDelta,
    followTicks,
  };
}
