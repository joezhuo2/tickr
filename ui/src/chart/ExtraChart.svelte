<script lang="ts" module>
  import { fetchQueue } from "../lib/fetchQueue";

  const paneFetch = fetchQueue(4);
</script>

<script lang="ts">
  import { prefs } from "../lib/ui/prefsStore.svelte";
  import { keepRecent, mergeOlder, olderWindow, rangeFor } from "../lib/chart/scrollback";
  import { untrack } from "svelte";
  import ChartView from "./Chart.svelte";
  import ChartSkeleton from "./ChartSkeleton.svelte";
  import IntervalPicker from "./IntervalPicker.svelte";
  import Search from "../shell/Search.svelte";
  import { aggregateChart, volumeGrowth, withQuote } from "../lib/chart/aggregate";
  import { isCombo } from "../lib/chart/combo";
  import { isCsvSymbol } from "../lib/chart/csvSymbol";
  import { isEconSymbol } from "../lib/market/econSeries";
  import { watchLive } from "../lib/live";
  import { fetchChart as getChart, fetchOlder } from "../lib/chart/chartFetch";
  import type { ExtraPane } from "../lib/chart/chartgrid";
  import { secondaryDefaults, type TimeWindow } from "../lib/chart/chartsync";
  import { chartAt } from "../lib/paper/replay";
  import { isIntraday } from "../lib/session";
  import { RANGES, baseFor, validInterval, type Candle, type Chart, type ChartMode, type ChartScale, type ChartTimeZone, type Drawing, type RefreshMode } from "../lib/types";

  let {
    layout,
    index = 0,
    mainSymbol,
    mainRange,
    mainInterval,
    extended,
    refreshMode,
    recent,
    recentIntervals = [],
    redrawKey = 0,
    mode,
    scale,
    shadeSessions,
    timeZone,
    drawings,
    drawingBusy,
    saveDrawings,
    replayAt = null,
    finer = [],
    linkedTime = null,
    onhovertime,
    linkedWindow = null,
    onwindow,
    onlayout,
  }: {
    layout: ExtraPane;
    index?: number;
    mainSymbol: string;
    mainRange: string;
    mainInterval: string;
    extended: boolean;
    refreshMode: RefreshMode;
    recent: string[];
    recentIntervals?: string[];
    redrawKey?: number;
    mode: ChartMode;
    scale: ChartScale;
    shadeSessions: boolean;
    timeZone: ChartTimeZone;
    drawings: Record<string, Drawing[]>;
    drawingBusy: boolean;
    saveDrawings: (symbol: string, drawings: Drawing[]) => Promise<boolean>;
    replayAt?: number | null;
    finer?: Candle[];
    linkedTime?: number | null;
    onhovertime?: (t: number | null) => void;
    linkedWindow?: TimeWindow | null;
    onwindow?: (w: TimeWindow) => void;
    onlayout: (patch: Partial<ExtraPane>) => void;
  } = $props();

  const name = $derived(index ? `Chart ${index + 2}` : "Second chart");

  const symbol = $derived(layout.symbol || mainSymbol);
  const defaults = $derived(secondaryDefaults(mainRange, mainInterval));
  const range = $derived(layout.range || defaults.range);
  const interval = $derived(validInterval(range, layout.range ? layout.interval : defaults.interval));
  const key = $derived(`${symbol}|${range}|${interval}|${extended && range === "1d"}`);

  let chart = $state.raw<Chart | null>(null);
  const shown = $derived(chart && replayAt != null ? chartAt(chart, replayAt, layout.symbol ? [] : finer) : chart);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let at = 0;
  let seq = 0;
  let pickSeq = 0;
  const cache = new Map<string, { chart: Chart; at: number }>();
  const older = new Map<string, Candle[]>();
  const olderDone = new Set<string>();
  let olderBusy = $state(false);
  const keepChart = (k: string, hit: { chart: Chart; at: number }) => keepRecent(cache, k, hit, [older, olderDone]);

  function fetchChart(sym: string) {
    const args = { range, interval: baseFor(interval, range) ?? interval, extended, secondary: true };
    return paneFetch(`${sym}|${args.range}|${args.interval}|${extended}`, () => getChart(sym, args));
  }

  function withOlder(k: string, c: Chart): Chart {
    const candles = mergeOlder(older.get(k) ?? [], c.candles);
    return candles === c.candles ? c : { ...c, candles };
  }

  export async function load(force = false): Promise<string | undefined> {
    const mine = ++seq;
    const k = key;
    const hit = cache.get(k);
    if (hit) keepChart(k, hit);
    if (!force) chart = hit ? aggregateChart(hit.chart, interval) : null;
    error = null;
    if (hit && !force && Date.now() - hit.at < prefs.refresh_secs * 1000) {
      at = hit.at;
      loading = false;
      return;
    }
    loading = true;
    try {
      const c = withOlder(k, await fetchChart(symbol));
      if (mine !== seq) return;
      keepChart(k, { chart: c, at: Date.now() });
      chart = aggregateChart(c, interval);
      at = Date.now();
    } catch (e) {
      if (mine === seq && (!force || !chart)) error = String(e);
      return String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }

  async function loadOlder() {
    const k = key;
    const base = cache.get(k)?.chart;
    if (olderBusy || replayAt != null || !base?.candles.length || olderDone.has(k)) return;
    const first = base.candles[0].t;
    const w = base.candles.length < prefs.max_candles ? olderWindow(base.interval, first, base.candles[base.candles.length - 1].t) : null;
    if (!w) return;
    olderBusy = true;
    try {
      const add = (await fetchOlder(base.meta.symbol, { interval: base.interval, start: w.start, end: w.end, extended: base.extended ?? false })).filter((c) => c.t < first);
      if (!add.length) {
        olderDone.add(k);
        return;
      }
      older.set(k, [...add, ...(older.get(k) ?? [])]);
      const hit = cache.get(k);
      if (!hit) return;
      keepChart(k, { chart: withOlder(k, hit.chart), at: hit.at });
      if (key === k) chart = aggregateChart(cache.get(k)!.chart, interval);
    } catch {
      olderDone.add(k);
      setTimeout(() => olderDone.delete(k), 30_000);
    } finally {
      olderBusy = false;
    }
  }

  export function clearCache() {
    cache.clear();
    older.clear();
    olderDone.clear();
  }

  $effect(() => {
    void key;
    untrack(() => load());
  });

  const grewBy = volumeGrowth();
  $effect(() => {
    if (replayAt != null || isCombo(symbol) || isCsvSymbol(symbol) || isEconSymbol(symbol)) return;
    return watchLive("grid", [symbol], (quotes) => {
      const quote = quotes[quotes.length - 1];
      const grew = grewBy(quote);
      if (chart && prefs.live_candles) chart = withQuote(chart, quote, grew);
    });
  });

  $effect(() => {
    const every = refreshMode === "low_power" ? 600_000 : 300_000;
    const poll = () => {
      if (document.hidden || loading || !isIntraday(chart?.interval ?? "")) return;
      if (Date.now() - at >= every) void load(true);
    };
    const timer = setInterval(poll, 60_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  });

  async function pick(next: string): Promise<string | null> {
    const sym = next.trim().toUpperCase();
    if (!sym) return "empty symbol";
    const mine = ++pickSeq;
    if (sym === symbol) return null;
    const k = `${sym}|${range}|${interval}|${extended && range === "1d"}`;
    try {
      const c = await fetchChart(sym);
      keepChart(k, { chart: c, at: Date.now() });
      if (mine === pickSeq) onlayout({ symbol: sym === mainSymbol.toUpperCase() ? "" : sym });
      return null;
    } catch (e) {
      return String(e);
    }
  }

  function setRange(r: string) {
    onlayout({ range: r, interval: validInterval(r, interval) });
  }

  function chooseInterval(i: string) {
    const r = rangeFor(range, i);
    onlayout({ range: r, interval: validInterval(r, i) });
  }
</script>

<div class="second">
  <div class="head">
    <Search onpick={pick} {recent} current={symbol} />
    <span class="sym" title={layout.symbol ? `${name} symbol` : "Follows the main chart symbol"}>{symbol}</span>
    {#if layout.symbol}
      <button class="btn" title="Follow the main chart symbol" aria-label="Follow the main chart symbol" onclick={() => { pickSeq++; onlayout({ symbol: "" }); }}>Follow</button>
    {/if}
    <select aria-label="{name} range" value={range} onchange={(e) => setRange(e.currentTarget.value)}>
      {#each RANGES as r (r.id)}
        <option value={r.id}>{r.label}</option>
      {/each}
    </select>
    <IntervalPicker label="{name} interval" value={interval} recent={recentIntervals} onchange={chooseInterval} />
    {#if loading}<span class="spin" aria-label="Loading"></span>{/if}
  </div>
  {#if shown}
    <ChartView {redrawKey} chart={shown} {mode} {scale} {shadeSessions} {timeZone} {drawings} {drawingBusy} {saveDrawings} {linkedTime} {onhovertime} {linkedWindow} {onwindow} replay={replayAt != null} onolder={() => void loadOlder()} loadingOlder={olderBusy} />
  {:else if chart}
    <div class="msg">No {symbol} candles at the replay moment</div>
  {:else if error}
    <div class="msg">
      {error}
      <button class="btn" onclick={() => load(true)}>Retry</button>
    </div>
  {:else}
    <ChartSkeleton />
  {/if}
</div>

<style>
  .second {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding: 2px 0 4px;
  }
  .head :global(.search) {
    width: 140px;
  }
  .second {
    container-type: inline-size;
  }
  @container (max-width: 320px) {
    .head {
      gap: 3px;
    }
    .head :global(.search) {
      width: 76px;
    }
    .sym {
      display: none;
    }
    select,
    .btn {
      font-size: 11px;
      padding: 2px;
    }
  }
  .sym {
    font-weight: 600;
    font-size: 12px;
  }
  select {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px;
    font-size: 12px;
  }
  .spin {
    width: 12px;
    height: 12px;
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
