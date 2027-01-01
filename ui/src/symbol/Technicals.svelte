<script module lang="ts">
  import type { MtfEntry } from "../lib/studies/mtf";

  let mtfCache = $state.raw(new Map<string, MtfEntry>());
  const mtfPending = new Set<string>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { biasLabel, biasTone, confidenceLabel, direction, fullTime, num, price, signed, upside, volume } from "../lib/format";
  import type { Analysis, Direction, Target } from "../lib/types";
  import { alertLevels, type AlertLevel } from "../lib/studies/indicators";
  import { openIndicators } from "../lib/studies/indicatorStore.svelte";
  import { ANALYSIS_HOME } from "../lib/ui/settingsSearch";
  import { MTF_FRAMES, mtfDue, mtfKey, mtfPut } from "../lib/studies/mtf";
  import { SWING_KINDS, patternHistory, type ChartPattern } from "../lib/studies/chartPatterns";
  import { patternInfo } from "../lib/studies/patternInfo";
  import { GAP_RATE_HELP, gapRateText, type GapRate } from "../lib/studies/gapRates";
  import FoldSection from "../ui/FoldSection.svelte";
  import type { Gex } from "../lib/options/gex";
  import { loadPositioning, positioningError } from "../lib/studies/positioning";

  let {
    analysis,
    loading,
    error,
    bars,
    gmtoffset,
    onanalyze,
    onalert,
    symbol = "",
    chartPatterns = [],
    gapRates = [],
    onpattern,
  }: {
    chartPatterns?: ChartPattern[];
    gapRates?: GapRate[];
    onpattern?: (p: ChartPattern) => void;
    analysis: Analysis | null;
    loading: boolean;
    error: string | null;
    /** Candles in the chart on screen. */
    bars: number;
    gmtoffset: number;
    onanalyze: () => void;
    onalert?: (level: AlertLevel) => Promise<void>;
    /** Symbol for the multi-timeframe ratings; empty hides them. */
    symbol?: string;
  } = $props();
  const listed = $derived(chartPatterns.filter((p) => !SWING_KINDS.has(p.kind)));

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
      mtfCache = mtfPut(mtfCache, sym, f.interval, entry);
    }
  }

  $effect(() => {
    const sym = symbol;
    if (!sym) return;
    void mtfClock;
    untrack(() => void loadMtf(sym));
  });

  $effect(() => {
    const tick = setInterval(() => (mtfClock = Date.now() / 1000), 60_000);
    return () => clearInterval(tick);
  });

  let posData = $state.raw<{ symbol: string; g: Gex | null; error: string | null } | null>(null);
  let posTry = $state(0);
  $effect(() => {
    const sym = symbol;
    if (!sym) return;
    let alive = true;
    const retry = posTry > 0 && !!untrack(() => posData?.symbol === sym && posData.error);
    if (retry) posData = null;
    void loadPositioning(sym, retry).then((g) => { if (alive) posData = { symbol: sym, g, error: positioningError(sym) }; });
    return () => { alive = false; };
  });
  const pos = $derived(posData && posData.symbol === symbol ? posData.g : undefined);
  const near = (a: number, b: number) => Math.abs(a - b) / b <= 0.01;
  const gexMoney = (v: number) => `${v < 0 ? "−" : "+"}$${volume(Math.abs(v))}`;
  const posSignals = $derived.by((): { direction: Direction; label: string }[] => {
    if (!pos || !analysis) return [];
    const close = analysis.close;
    const out: { direction: Direction; label: string }[] = [];
    const regime = pos.regime === "positive" ? "positive gamma, moves tend to be damped" : "negative gamma, moves can accelerate";
    const where = pos.flip == null ? "" : `${close >= pos.flip ? "Above" : "Below"} gamma flip ${price(pos.flip, cur)}: `;
    out.push({ direction: "neutral", label: where ? where + regime : regime[0].toUpperCase() + regime.slice(1) });
    if (pos.callWall != null && near(close, pos.callWall)) out.push({ direction: "bearish", label: `Price near call wall ${price(pos.callWall, cur)} (resistance)` });
    if (pos.putWall != null && near(close, pos.putWall)) out.push({ direction: "bullish", label: `Price near put wall ${price(pos.putWall, cur)} (support)` });
    if (pos.pcOi != null && pos.pcOi >= 1.2) out.push({ direction: "neutral", label: `Put/call OI ${num(pos.pcOi, 2)}: heavy put positioning` });
    if (pos.pcOi != null && pos.pcOi <= 0.5) out.push({ direction: "neutral", label: `Put/call OI ${num(pos.pcOi, 2)}: heavy call positioning` });
    return out;
  });
  const capUp = $derived(pos?.callWall != null && analysis && analysis.close < pos.callWall && pos.callWall < analysis.targets.upside.price ? pos.callWall : null);
  const capDown = $derived(pos?.putWall != null && analysis && analysis.close > pos.putWall && pos.putWall > analysis.targets.downside.price ? pos.putWall : null);
  const confAdj = $derived.by(() => {
    if (!pos || !analysis) return 0;
    if (pos.regime === "negative") return analysis.bias === "neutral" ? 0 : 5;
    const c = analysis.close;
    return pos.putWall != null && pos.callWall != null && c > pos.putWall && c < pos.callWall ? -10 : 0;
  });
  const shownConfidence = $derived(analysis ? Math.min(100, Math.max(0, analysis.confidence + confAdj)) : 0);
  const shownLabel = $derived(confAdj && analysis ? confidenceLabel(shownConfidence) : (analysis?.confidence_label ?? "low"));
  const confNote = $derived(confAdj < 0
    ? `Shown ${confAdj} points: positive gamma with price between the GEX put and call walls, so the range tends to hold and directional calls are less reliable. Score and bias are unchanged.`
    : confAdj > 0
      ? `Shown +${confAdj} points: negative gamma, so moves can accelerate in the signalled direction. Score and bias are unchanged.`
      : "");
  const gexLevels = $derived.by((): AlertLevel[] => {
    if (!pos || !analysis) return [];
    const close = analysis.close;
    return ([["Gamma flip", pos.flip], ["Call wall (GEX)", pos.callWall], ["Put wall (GEX)", pos.putWall]] as [string, number | null][])
      .flatMap(([label, level]) => (level == null ? [] : [{ label, level, direction: level > close ? ("above" as const) : ("below" as const) }]));
  });
  const levels = $derived([...(analysis ? alertLevels(analysis.series) : []), ...gexLevels]);
  let alerted = $state<string | null>(null);
  $effect(() => {
    void symbol;
    alerted = null;
  });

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
      <button class="btn primary" onclick={onanalyze} disabled={loading || bars === 0}>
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
        Confidence <b class="conf-{shownLabel}">{shownLabel}</b>
        {#if confAdj}
          <span title={confNote} aria-label="{shownConfidence}%, adjusted from {a.confidence}%. {confNote}">{shownConfidence}%<small> {confAdj > 0 ? "+" : "−"}{Math.abs(confAdj)} gamma</small></span>
        {:else}
          {a.confidence}%
        {/if}
      </span>
      <span class="grow"></span>
      <span class="muted asof">as of {fullTime(a.as_of, gmtoffset, a.interval)}</span>
      <button class="btn icon" title="Re-analyze" aria-label="Re-analyze" aria-busy={loading} onclick={onanalyze} disabled={loading}><Icon name="refresh" /></button>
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
          {#if capUp != null}
            <dd class="up" title="Uncapped {price(t.upside.price, cur)}" aria-label="{price(capUp, cur)}, capped at call wall, uncapped {price(t.upside.price, cur)}">{price(capUp, cur)} <small>{pct({ ...t.upside, price: capUp })}</small></dd>
            <dd class="fib">capped at call wall</dd>
          {:else}
            <dd class="up">{price(t.upside.price, cur)} <small>{pct(t.upside)}</small></dd>
          {/if}
          {#if t.upside.fib}<dd class="fib">Fib {t.upside.fib}</dd>{/if}
          <dt>Downside</dt>
          {#if capDown != null}
            <dd class="down" title="Uncapped {price(t.downside.price, cur)}" aria-label="{price(capDown, cur)}, capped at put wall, uncapped {price(t.downside.price, cur)}">{price(capDown, cur)} <small>{pct({ ...t.downside, price: capDown })}</small></dd>
            <dd class="fib">capped at put wall</dd>
          {:else}
            <dd class="down">{price(t.downside.price, cur)} <small>{pct(t.downside)}</small></dd>
          {/if}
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
        <FoldSection id="tech-signals" label="Signals" count={a.signals.length} storageKey="tickr.technicalsSignalsOpen">
          <ul>
            {#each a.signals as s, i (i)}
              <li>
                <span class={tone(s.direction)} aria-label={s.direction}>{mark(s.direction)}</span>
                {s.label}{#if s.limited}<span class="lim" title="Based on limited data">*</span>{/if}
              </li>
            {/each}
          </ul>
        </FoldSection>
        {#if listed.length || gapRates.length}
          <FoldSection id="tech-patterns" label="Chart patterns" count={listed.length} storageKey="tickr.technicalsPatternsOpen">
            <ul>
              {#each gapRates as r (r.label)}
                <li title={GAP_RATE_HELP}>{r.label} <small>{gapRateText(r)}</small></li>
              {/each}
              {#each patternHistory(listed) as p, i (i)}
                <li>
                  <button class="pat" title={patternInfo(p.kind)?.text} onclick={() => onpattern?.(p)}>
                    <span class={tone(p.bias)} aria-label={p.bias}>{mark(p.bias)}</span>
                    {p.name} <small>{p.confirmed ? "confirmed" : "forming"} · quality {Math.round(p.quality * 100)}% · {fullTime(p.points[p.points.length - 1].t, gmtoffset, a.interval)}</small>
                  </button>
                </li>
              {/each}
            </ul>
          </FoldSection>
        {/if}
      </div>

      {#if symbol}
        <div class="col">
          <h3>Options positioning</h3>
          {#if pos === undefined}
            <p class="muted" role="status">Loading options…</p>
          {:else if pos === null && posData?.error}
            <p class="muted">Could not load options: {posData.error} <button class="btn" onclick={() => posTry++}>Retry</button></p>
          {:else if pos === null}
            <p class="muted">No options data</p>
          {:else}
            <dl>
              <dt title="Put open interest divided by call open interest over the nearest expiries" aria-label="Put/call by open interest">Put/call (OI)</dt>
              <dd>{pos.pcOi == null ? "—" : num(pos.pcOi, 2)}</dd>
              <dt title="Put volume divided by call volume today over the nearest expiries" aria-label="Put/call by volume">Put/call (volume)</dt>
              <dd>{pos.pcVolume == null ? "—" : num(pos.pcVolume, 2)}</dd>
              <dt title="Net dealer gamma exposure in dollars per 1% move in the underlying, from open interest and Black-Scholes gamma (calls positive, puts negative)" aria-label="Net gamma exposure, dollars per 1% move">Net GEX</dt>
              <dd class={pos.total >= 0 ? "up" : "down"}>{gexMoney(pos.total)}<small>/1%</small></dd>
              <dt title="Positive gamma: dealer hedging tends to damp moves. Negative gamma: hedging can make moves accelerate." aria-label="Gamma regime">Regime</dt>
              <dd>{pos.regime === "positive" ? "Positive gamma" : "Negative gamma"}</dd>
              <dt title="Price where net GEX crosses zero, nearest the current price" aria-label="Gamma flip">Gamma flip</dt>
              <dd>{pos.flip == null ? "—" : price(pos.flip, cur)}</dd>
              <dt title="Strike with the largest positive net GEX" aria-label="Call wall by gamma exposure">Call wall (GEX)</dt>
              <dd>{pos.callWall == null ? "—" : price(pos.callWall, cur)}</dd>
              <dt title="Strike with the most negative net GEX" aria-label="Put wall by gamma exposure">Put wall (GEX)</dt>
              <dd>{pos.putWall == null ? "—" : price(pos.putWall, cur)}</dd>
            </dl>
            {#if posSignals.length}
              <ul class="pos-signals">
                {#each posSignals as s, i (i)}
                  <li><span class={tone(s.direction)} aria-label={s.direction}>{mark(s.direction)}</span> {s.label}</li>
                {/each}
              </ul>
            {/if}
          {/if}
        </div>
      {/if}
    </div>

    {#if onalert && levels.length}
      <div class="indicator-row" role="group" aria-label="Alerts at key levels">
        <span class="muted">Alert when price crosses</span>
        {#each levels as l (l.label)}
          <button class="btn" disabled={saving} title={`Price alert when ${analysis.symbol} is at or ${l.direction} ${price(l.level, cur)} (regular session, fires once)`} onclick={() => addAlert(l)}>{l.label} {price(l.level, cur)}</button>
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
            {@const e = mtfCache.get(mtfKey(symbol, f.interval))}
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
    <button type="button" class="btn" title="Turn on and set up indicators, studies, Pine scripts and templates" onclick={() => openIndicators()}>Indicators…</button>
    <button type="button" class="btn" title="Auto analyze and the analysis overlays are set in Indicators" onclick={() => openIndicators(ANALYSIS_HOME)}>Auto analyze…</button>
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
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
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
    color: var(--on-flat);
    background: var(--flat);
  }
  .badge.up {
    color: var(--on-up);
    background: var(--up);
  }
  .badge.down {
    color: var(--on-down);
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
  .lim {
    color: var(--warn-text);
    margin-left: 1px;
  }
  .pos-signals {
    margin-top: 4px;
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
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
</style>
