<script module lang="ts">
  import type { MtfEntry } from "./lib/mtf";

  let mtfCache = new Map<string, MtfEntry>();
  const mtfPending = new Set<string>();
</script>

<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { biasLabel, biasTone, direction, fullTime, num, price, signed, upside } from "./lib/format";
  import type { Analysis, Direction, Target, IndicatorConfig } from "./lib/types";
  import { alertLevels, type AlertLevel } from "./lib/indicators";
  import { openIndicators } from "./lib/indicatorStore.svelte";
  import { MTF_FRAMES, mtfDue, mtfKey, mtfPut } from "./lib/mtf";
  import type { ChartPattern } from "./lib/chartPatterns";
  import { patternInfo } from "./lib/patternInfo";
  import { expand } from "./lib/motion";

  let {
    analysis,
    loading,
    error,
    bars,
    gmtoffset,
    config, onsave,
    onanalyze,
    onalert,
    symbol = "",
    chartPatterns = [],
    onpattern,
  }: {
    chartPatterns?: ChartPattern[];
    onpattern?: (p: ChartPattern) => void;
    analysis: Analysis | null;
    loading: boolean;
    error: string | null;
    /** Candles in the chart on screen. */
    bars: number;
    gmtoffset: number;
    config: IndicatorConfig | null;
    onsave: (config: IndicatorConfig) => Promise<void>;
    onanalyze: () => void;
    onalert?: (level: AlertLevel) => Promise<void>;
    /** Symbol for the multi-timeframe ratings; empty hides them. */
    symbol?: string;
  } = $props();

  let mtf = $state.raw(mtfCache);
  let mtfClock = $state(Date.now() / 1000);

  async function loadMtf(sym: string) {
    for (const f of mtfDue(mtfCache, sym, Date.now() / 1000)) {
      const key = mtfKey(sym, f.interval);
      if (mtfPending.has(key)) continue;
      mtfPending.add(key);
      let entry: MtfEntry;
      try {
        const a = await invoke<Analysis>("analyze", { symbol: sym, range: f.range, interval: f.interval, extended: false, secondary: true });
        entry = { at: Date.now() / 1000, rating: { score: a.score, bias: a.bias, confidence_label: a.confidence_label }, error: null };
      } catch (e) {
        entry = { at: Date.now() / 1000, rating: null, error: String(e) };
      } finally {
        mtfPending.delete(key);
      }
      mtf = mtfCache = mtfPut(mtfCache, sym, f.interval, entry);
    }
  }

  $effect(() => {
    if (!symbol) return;
    void mtfClock;
    void loadMtf(symbol);
  });

  $effect(() => {
    const tick = setInterval(() => (mtfClock = Date.now() / 1000), 60_000);
    return () => clearInterval(tick);
  });

  const levels = $derived(analysis ? alertLevels(analysis.series) : []);
  let alerted = $state<string | null>(null);

  function addAlert(l: AlertLevel) {
    void edit(async () => {
      await onalert?.(l);
      alerted = `Alert set: ${l.label} ${l.direction} ${price(l.level, cur)}`;
    });
  }

  const tone = (d: Direction) => (d === "bullish" ? "up" : d === "bearish" ? "down" : "flat");
  const mark = (d: Direction) => (d === "bullish" ? "▲" : d === "bearish" ? "▼" : "•");
  const cur = $derived(analysis?.currency ?? "USD");
  // Gauge position, 0..100 from -100..+100.
  const gauge = $derived(analysis ? (analysis.score + 100) / 2 : 50);

  function pct(t: Target | null | undefined): string {
    const u = upside(t?.price, analysis?.close);
    return u == null ? "" : `${signed(u, 1)}%`;
  }

  function reading(key: string, v: number | null): string {
    if (v == null) return "—";
    if (key === "rsi" || key === "adx") return num(v, 1);
    if (key === "rvol") return `${num(v, 2)}×`;
    if (key === "sigma") return `${num(v, 2)}%`;
    return price(v, cur);
  }

  const SIGNALS_KEY = "tickr.technicalsSignalsOpen";
  let signalsOpen = $state((() => { try { return localStorage.getItem(SIGNALS_KEY) === "1"; } catch { return false; } })());

  function toggleSignals() {
    signalsOpen = !signalsOpen;
    try { localStorage.setItem(SIGNALS_KEY, signalsOpen ? "1" : "0"); } catch { /* storage unavailable */ }
  }

  let settingsError = $state<string | null>(null);
  let saving = $state(false);

  async function edit(action: () => Promise<void>) {
    saving = true;
    settingsError = null;
    try { await action(); }
    catch (e) { settingsError = String(e); }
    finally { saving = false; }
  }
</script>

<div class="tech" aria-busy={loading}>
  {#if !analysis}
    <div class="start">
      <p>
        Runs RSI, moving averages, candlestick and chart patterns and volatility/Fibonacci targets on the {bars} candles in this chart.
        Computed locally; refreshes with the chart once enabled.
      </p>
      <button class="primary" onclick={onanalyze} disabled={loading || bars === 0}>
        {loading ? "Analyzing…" : "Analyze"}
      </button>
      {#if error}<p class="err" role="alert">{error}</p>{/if}
    </div>
  {:else}
    {@const a = analysis}
    {@const t = a.targets}
    <div class="head">
      <span class="badge {biasTone(a.bias)}">{biasLabel(a.bias)}</span>
      <span class="score {direction(a.score)}" title="Composite score, −100 to +100">{signed(a.score, 0)}</span>
      <div class="gauge" role="img" aria-label="Score {a.score} of −100 to +100">
        <div class="track"></div>
        <div class="zero"></div>
        <div class="needle" style:left="{gauge}%"></div>
      </div>
      <span class="muted" title="Agreement between signals and score strength, reduced for short data">
        Confidence <b class="conf-{a.confidence_label}">{a.confidence_label}</b> {a.confidence}%
      </span>
      <span class="grow"></span>
      <span class="muted asof">as of {fullTime(a.as_of, gmtoffset, a.interval)}</span>
      <button onclick={onanalyze} disabled={loading}>{loading ? "Analyzing…" : "Re-analyze"}</button>
    </div>
    {#if error}<p class="err" role="alert">{error}</p>{/if}
    {#if a.limited}
      <div class="warn" role="status">
        ⚠ Limited data ({a.bars} bars): results may be less accurate. A full warm-up needs {a.full_warmup} bars; values
        marked * are estimates.
      </div>
    {/if}

    <div class="grid">
      <div class="col">
        <h3>Targets · next {t.horizon} bars ({a.interval})</h3>
        <dl>
          <dt>Upside</dt>
          <dd class="up">{price(t.upside.price, cur)} <small>{pct(t.upside)}</small></dd>
          {#if t.upside.fib}<dd class="fib">Fib {t.upside.fib}</dd>{/if}
          <dt>Downside</dt>
          <dd class="down">{price(t.downside.price, cur)} <small>{pct(t.downside)}</small></dd>
          {#if t.downside.fib}<dd class="fib">Fib {t.downside.fib}</dd>{/if}
          {#if t.invalidation}
            <dt>Invalidation</dt>
            <dd>{price(t.invalidation.price, cur)} <small>{pct(t.invalidation)}</small></dd>
          {/if}
          <dt title="Average true range × √horizon">ATR move</dt>
          <dd>±{price(t.atr_move, cur)}</dd>
          {#if t.sigma_move != null}
            <dt title="One standard deviation of returns over the horizon">1σ move</dt>
            <dd>±{price(t.sigma_move, cur)}</dd>
          {/if}
        </dl>
        <h3>Score breakdown</h3>
        <div class="comps">
          {#each a.components as c (c.key)}
            {@const w = Math.abs(c.value) * 50}
            <span class="muted">{c.label} <small>{Math.round(c.weight * 100)}%</small></span>
            <span class="cbar" title="{signed(c.value, 2)}">
              <i class={direction(c.value)} style:left="{c.value >= 0 ? 50 : 50 - w}%" style:width="{w}%"></i>
            </span>
          {/each}
        </div>
      </div>

      <div class="col">
        <h3>Indicators</h3>
        <dl>
          {#each a.readings as r (r.key)}
            <dt title={r.limited ? `Needs ${r.needed} bars for a full warm-up` : undefined}>
              {r.label}{#if r.limited}<span class="lim">*</span>{/if}
            </dt>
            <dd>{reading(r.key, r.value)}</dd>
          {/each}
          {#if a.fib}
            <dt title={a.fib.confirmed ? undefined : "No confirmed pivots; using the chart's extremes"}>
              Fib swing{#if !a.fib.confirmed}<span class="lim">*</span>{/if}
            </dt>
            <dd>{price(a.fib.from.price, cur)} → {price(a.fib.to.price, cur)}</dd>
          {/if}
        </dl>
      </div>

      <div class="col">
        <h3>
          <button type="button" class="fold" aria-expanded={signalsOpen} aria-controls="tech-signals" title={signalsOpen ? "Collapse signals" : "Expand signals"} aria-label={`Signals, ${a.signals.length}`} onclick={toggleSignals}>
            <svg class="chev" class:open={signalsOpen} viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            Signals <span class="count">{a.signals.length}</span>
          </button>
        </h3>
        {#if signalsOpen}
          <ul id="tech-signals" transition:expand>
            {#each a.signals as s, i (i)}
              <li>
                <span class={tone(s.direction)} aria-label={s.direction}>{mark(s.direction)}</span>
                {s.label}{#if s.limited}<span class="lim" title="Based on limited data">*</span>{/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if chartPatterns.length}
          <h3>Chart patterns</h3>
          <ul>
            {#each [...chartPatterns].reverse() as p, i (i)}
              <li>
                <button class="pat" title={patternInfo(p.kind)?.text} onclick={() => onpattern?.(p)}>
                  <span class={tone(p.bias)} aria-label={p.bias}>{mark(p.bias)}</span>
                  {p.name} <small>{p.confirmed ? "confirmed" : "forming"} · quality {Math.round(p.quality * 100)}%</small>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>

    {#if onalert && levels.length}
      <div class="indicator-row" role="group" aria-label="Alerts at key levels">
        <span class="muted">Alert when price crosses</span>
        {#each levels as l (l.label)}
          <button disabled={saving} title={`Price alert when ${analysis.symbol} is at or ${l.direction} ${price(l.level, cur)} (regular session, fires once)`} onclick={() => addAlert(l)}>{l.label} {price(l.level, cur)}</button>
        {/each}
        {#if alerted}<span class="muted" role="status">{alerted}</span>{/if}
      </div>
    {/if}

    <div class="foot">
      <span class="muted">Deterministic, computed on this device. Not investment advice.</span>
    </div>
  {/if}
  {#if symbol}
    <h3>Rating by timeframe</h3>
    <table class="mtf">
      <thead><tr>{#each MTF_FRAMES as f (f.interval)}<th scope="col">{f.label}</th>{/each}</tr></thead>
      <tbody>
        <tr>
          {#each MTF_FRAMES as f (f.interval)}
            {@const e = mtf.get(mtfKey(symbol, f.interval))}
            <td title={e?.error ?? (e?.rating ? `Score ${signed(e.rating.score, 0)}, confidence ${e.rating.confidence_label}` : "Loading…")}>
              {#if e?.rating}
                <span class="badge {biasTone(e.rating.bias)}">{biasLabel(e.rating.bias)}</span>
                <b class="score {direction(e.rating.score)}">{signed(e.rating.score, 0)}</b>
              {:else}
                <span class="muted">{e?.error ? "—" : "…"}</span>
              {/if}
            </td>
          {/each}
        </tr>
      </tbody>
    </table>
  {/if}
  <div class="indicator-row">
    <button type="button" title="Turn on and set up indicators, studies, Pine scripts and templates" onclick={() => openIndicators()}>Indicators…</button>
    {#if config}
      <label title="Run the analysis whenever the chart loads or refreshes"><input type="checkbox" checked={config.keep_analysis} disabled={saving} onchange={(e) => { const next = { ...config, keep_analysis: e.currentTarget.checked }; void edit(() => onsave(next)); }} /> Auto analyze</label>
    {/if}
  </div>
  {#if settingsError}<p class="err" role="alert">{settingsError}</p>{/if}
</div>

<style>
  .indicator-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0 0; }
  .mtf { width: 100%; border-collapse: collapse; table-layout: fixed; text-align: center; }
  .mtf th { font-size: 11px; font-weight: 600; color: var(--muted); }
  .mtf td { padding: 2px; }
  .mtf .badge { display: block; margin-bottom: 2px; font-size: 11px; }
  .mtf .score { font-size: 13px; }

  .tech {
    box-sizing: border-box;
    height: 100%;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 6px 8px;
    font-size: 12px;
  }
  .start {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    padding: 6px 0;
  }
  .start p {
    margin: 0;
    flex: 1 1 260px;
    color: var(--muted);
  }
  button {
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
    font-weight: 600;
    padding: 5px 16px;
  }
  .err {
    margin: 4px 0;
    color: var(--down);
    flex-basis: 100%;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .grow {
    flex: 1;
  }
  .badge {
    padding: 1px 8px;
    border-radius: 5px;
    font-weight: 650;
    color: #fff;
    background: var(--flat);
  }
  .badge.up {
    background: var(--up);
  }
  .badge.down {
    background: var(--down);
  }
  .score {
    font-size: 16px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .gauge {
    position: relative;
    width: 110px;
    height: 12px;
  }
  .track {
    position: absolute;
    inset: 4px 0;
    border-radius: 2px;
    background: linear-gradient(90deg, var(--down), var(--flat) 50%, var(--up));
    opacity: 0.55;
  }
  .zero {
    position: absolute;
    left: 50%;
    top: 2px;
    bottom: 2px;
    width: 1px;
    background: var(--muted);
  }
  .needle {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 3px;
    margin-left: -1.5px;
    border-radius: 1px;
    background: var(--text);
  }
  .muted,
  small {
    color: var(--muted);
  }
  .asof {
    font-variant-numeric: tabular-nums;
  }
  .conf-high {
    color: var(--up);
  }
  .conf-low {
    color: var(--down);
  }
  .warn {
    margin-top: 6px;
    padding: 4px 8px;
    border-radius: 6px;
    background: var(--warn-bg);
    color: var(--warn-text);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 14px;
    margin-top: 6px;
  }
  .col {
    min-width: 0;
  }
  h3 {
    margin: 4px 0 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 1px 10px;
    margin: 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  dd.fib {
    grid-column: 1 / -1;
    font-size: 11px;
    color: var(--muted);
  }
  .comps {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 3px 8px;
  }
  .cbar {
    position: relative;
    height: 6px;
    border-radius: 3px;
    background: var(--surface);
  }
  .cbar i {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 3px;
    background: var(--flat);
  }
  .cbar i.up {
    background: var(--up);
  }
  .cbar i.down {
    background: var(--down);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 1px;
  }
  .fold {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-transform: inherit;
    letter-spacing: inherit;
  }
  .chev {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    transition: transform var(--motion-base) var(--ease-out);
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .count {
    padding: 0 5px;
    border-radius: 8px;
    background: var(--surface);
    font-variant-numeric: tabular-nums;
  }
  .lim {
    color: var(--warn-text);
    margin-left: 1px;
  }
  .pat {
    border: 0;
    background: none;
    padding: 0;
    color: inherit;
    text-align: left;
  }
  .pat:hover {
    text-decoration: underline;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    margin-top: 6px;
    padding-top: 4px;
    border-top: 1px solid var(--faint);
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
</style>
