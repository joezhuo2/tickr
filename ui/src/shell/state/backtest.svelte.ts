import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import * as Backtest from "../../lib/backtest/backtest";
import type { BacktestDone, BacktestJob } from "../../lib/backtest/backtestWorker";
import { aggregateChart } from "../../lib/chart/aggregate";
import { type IntrabarData, intrabarKey, type IntrabarSetting } from "../../lib/chart/intrabar";
import { clockFor } from "../../lib/options/strategy";
import type { PineContext, PineInputs } from "../../lib/pine/pine";
import { pineContextFor } from "../../lib/pine/pineData";
import type { Bars, Candle } from "../../lib/types";
import { symbolMeta } from "../../lib/watchlist/symbolMeta";
import type { Workspace } from "./workspace.svelte";

type BacktestRun = { rules: Backtest.Rules | string; inputs: PineInputs; from: string; to: string; base?: Backtest.Rules | null; intrabar?: IntrabarSetting };

export function createBacktest(app: Workspace) {
  let backtestOpen = $state(false);
  let backtestMarks = $state(false);
  let backtestRun = $state.raw<BacktestRun | null>(null);
  let backtestLower = $state.raw<{ key: string; data: IntrabarData | null } | null>(null);
  let backtestLowerBusy = $state(false);
  let backtestSentLower: IntrabarData | null = null;
  let backtestLowerSeq = 0;
  let backtestBars = $state.raw<{ key: string; candles: Candle[] } | null>(null);
  let backtestBusy = $state(false);
  let backtestNote = $state<string | null>(null);
  let backtestSeq = 0;
  const backtestKey = $derived(backtestRun && (backtestRun.from || backtestRun.to) ? `${app.nav.symbol}|${app.nav.interval}|${app.settings.extended}|${app.settings.overnight}|${backtestRun.from}|${backtestRun.to}` : null);
  let backtestHeld: { run: BacktestRun | null; sig: string; candles: readonly Candle[] } | null = null;
  const backtestCandles = $derived.by((): readonly Candle[] => {
    if (backtestKey) return backtestBars?.key === backtestKey ? backtestBars.candles : [];
    const c = app.chart.main?.candles ?? [];
    const sig = `${app.nav.symbol}|${app.nav.interval}|${c.length}|${c[0]?.t}|${c[0]?.c}|${c[c.length - 1]?.t}`;
    if (backtestHeld?.run !== backtestRun || backtestHeld.sig !== sig) backtestHeld = { run: backtestRun, sig, candles: c };
    return backtestHeld.candles;
  });
  const pineContext = $derived(app.chart.main ? { symbol: app.chart.main.meta.symbol, interval: app.chart.main.interval, timezone: app.chart.main.meta.timezone } : undefined);
  let backtestOut = $state.raw<{ report: Backtest.Report | null; unfiltered: number | null; error: string | null }>({ report: null, unfiltered: null, error: null });
  let backtestRunning = $state(false);
  let backtestWorker: Worker | undefined;
  let backtestSent: readonly Candle[] | null = null;
  let backtestJob = 0;
  const backtestLowerKey = $derived(backtestRun?.intrabar?.on && backtestCandles.length && app.chart.main ? intrabarKey(backtestRun.intrabar, app.chart.main.meta.symbol, app.nav.interval, !!app.chart.main.extended, backtestCandles) : null);
  function runJob() {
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
      if (!run || !app.chart.main || !candles.length) return void (backtestOut = { report: null, unfiltered: null, error: null });
      if (lowerKey && held?.key !== lowerKey) return;
      const lower = lowerKey ? held!.data : null;
      if (!backtestWorker) {
        backtestWorker = new Worker(new URL("../../lib/backtest/backtestWorker.ts", import.meta.url), { type: "module" });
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
      const meta = app.chart.main.meta;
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
      if (typeof run.rules === "string") void pineContextFor(run.rules, run.inputs, pineContext ?? {}, candles, app.chart.main.extended).then(post);
      else post(pineContext);
    });
  }
  const backtestReport = $derived(backtestOut.report);

  async function loadBacktestBars(key: string, run: BacktestRun) {
    const base = app.chart.cache.get(app.chart.key())?.chart;
    if (!base) return;
    const mine = ++backtestSeq;
    backtestBusy = true;
    backtestNote = null;
    const span = Backtest.dateWindow(run.from, run.to, base.meta.gmtoffset);
    const w = { start: span.start, end: Math.min(span.end, Math.floor(Date.now() / 1000) + 86_400) };
    const { bars, failed } = await invoke<Bars>("get_bars", { symbol: base.meta.symbol, interval: base.interval, start: w.start, end: w.end, extended: base.extended ?? false })
      .catch((e): Bars => ({ bars: [], failed: String(e) }));
    if (mine !== backtestSeq) return;
    const candles = Backtest.mergeBars(bars, base.candles, w.start, w.end);
    backtestNote = candles.length ? Backtest.partialHistory(candles, w.start, Math.min(w.end, Date.now() / 1000), failed) : failed;
    backtestBars = { key, candles: aggregateChart({ ...base, candles }, app.nav.interval).candles };
    backtestBusy = false;
  }

  function followLower() {
    const key = backtestLowerKey;
    untrack(() => {
      if (!key) {
        backtestLowerSeq++;
        backtestLowerBusy = false;
        return;
      }
      if (backtestLower?.key === key || !app.chart.main) return;
      const mine = ++backtestLowerSeq;
      backtestLowerBusy = true;
      void app.chart.intrabarFor(app.chart.main.meta.symbol, backtestCandles, backtestRun!.intrabar!)
        .catch(() => null)
        .then((data) => {
          if (mine !== backtestLowerSeq) return;
          backtestLower = { key, data };
          backtestLowerBusy = false;
        });
    });
  }

  async function backtestBarsFor(sym: string, from: string, to: string): Promise<Candle[]> {
    const base = app.chart.cache.get(app.chart.key())?.chart;
    if (!base) throw new Error("No chart loaded");
    const own = sym === base.meta.symbol ? base.candles : [];
    const meta = sym === base.meta.symbol ? base.meta : await symbolMeta(sym).catch(() => ({ ...base.meta, symbol: sym }));
    const span = from || to ? Backtest.dateWindow(from, to, meta.gmtoffset) : { start: base.candles[0]?.t ?? 0, end: (base.candles[base.candles.length - 1]?.t ?? 0) + 1 };
    const w = { start: span.start, end: Math.min(span.end, Math.floor(Date.now() / 1000) + 86_400) };
    const { bars, failed } = await invoke<Bars>("get_bars", { symbol: sym, interval: base.interval, start: w.start, end: w.end, extended: base.extended ?? false })
      .catch((e): Bars => ({ bars: [], failed: String(e) }));
    const candles = Backtest.mergeBars(bars, own, w.start, w.end);
    const partial = candles.length ? Backtest.partialHistory(candles, w.start, Math.min(w.end, Date.now() / 1000), failed) : failed;
    if (partial) throw new Error(partial);
    return aggregateChart({ ...base, meta, candles }, app.nav.interval).candles;
  }

  function followDates() {
    const key = backtestKey;
    if (!key || app.replay.state || !app.chart.data || app.chart.loading) return;
    if (untrack(() => backtestBars?.key) === key) return;
    untrack(() => void loadBacktestBars(key, backtestRun!));
  }

  return {
    get open() { return backtestOpen; },
    set open(next) { backtestOpen = next; },
    get marks() { return backtestMarks; },
    set marks(next) { backtestMarks = next; },
    get run() { return backtestRun; },
    set run(next) { backtestRun = next; },
    get lower() { return backtestLower; },
    get lowerBusy() { return backtestLowerBusy; },
    get busy() { return backtestBusy; },
    get note() { return backtestNote; },
    get candles() { return backtestCandles; },
    get pineContext() { return pineContext; },
    get out() { return backtestOut; },
    get running() { return backtestRunning; },
    get lowerKey() { return backtestLowerKey; },
    get report() { return backtestReport; },
    barsFor: backtestBarsFor,
    runJob,
    followLower,
    followDates,
  };
}
