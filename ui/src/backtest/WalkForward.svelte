<script lang="ts">
  import { num, signed } from "../lib/format";
  import { prefs } from "../lib/ui/prefsStore.svelte";
  import { thin, type Param, type Report } from "../lib/backtest/backtest";
  import { DEFAULT_FOLDS, DEFAULT_SPLIT, WARMUP, annualized, inOutSample, walkForward, windows, type Runner, type Split, type WalkResult } from "../lib/backtest/walkForward";
  import type { Candle } from "../lib/types";

  let {
    candles,
    run,
    sweep,
    when,
  }: {
    candles: readonly Candle[];
    run: Runner;
    sweep: { params: Param[]; points: number[][]; total: number };
    when: (t: number) => string;
  } = $props();

  let pct = $state(DEFAULT_SPLIT);
  let split = $state.raw<Split | null>(null);
  let folds = $state(DEFAULT_FOLDS);
  let anchored = $state(false);
  let walk = $state.raw<WalkResult | null>(null);
  let busy = $state(false);
  let walking = $state(false);
  let done = $state(0);
  let error = $state<string | null>(null);

  $effect(() => {
    void run;
    void candles;
    split = null;
    walk = null;
  });

  const wins = $derived(windows(candles.length, folds, pct, anchored));
  const optimising = $derived(sweep.params.length > 0);
  const total = $derived(wins.length * ((optimising ? sweep.points.length : 1) + 1));
  const over = $derived(optimising && folds * sweep.total > prefs.sweep_runs);
  const empty = $derived(optimising && !over && !sweep.points.length);

  const pause = () => new Promise((r) => setTimeout(r));
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : String(e));

  async function runSplit() {
    busy = true;
    error = null;
    await pause();
    try {
      split = inOutSample(candles, run, pct);
      if (!split) error = "Not enough candles on each side of the split.";
    } catch (e) {
      fail(e);
    }
    busy = false;
  }

  async function runWalk() {
    busy = walking = true;
    error = null;
    done = 0;
    walk = null;
    const [bars, runner] = [candles, run];
    const ids = optimising ? sweep.params.map((p) => p.id) : [];
    try {
      const out = await walkForward(bars, runner, wins, { ids, points: optimising ? sweep.points : [] }, (d) => (done = d));
      if (bars === candles && runner === run) walk = out;
      if (!out) error = "Every in-sample run failed.";
    } catch (e) {
      fail(e);
    }
    busy = walking = false;
  }

  type Row = { label: string; get: (r: Report, annual: number | null) => number | null; fmt: (v: number) => string };
  const pctFmt = (v: number) => `${signed(v)}%`;
  const ratioFmt = (v: number) => (v === Infinity ? "∞" : num(v, 2));
  const ROWS: Row[] = [
    { label: "Total return", get: (r) => r.total_return, fmt: pctFmt },
    { label: "Annualized return", get: (_, a) => a, fmt: pctFmt },
    { label: "Sharpe", get: (r) => r.sharpe, fmt: ratioFmt },
    { label: "Profit factor", get: (r) => r.profit_factor, fmt: ratioFmt },
    { label: "Max drawdown", get: (r) => -r.max_drawdown, fmt: pctFmt },
    { label: "Win rate", get: (r) => r.win_rate, fmt: (v) => `${num(v, 1)}%` },
    { label: "Trades", get: (r) => r.count, fmt: (v) => num(v, 0) },
  ];

  function show(v: number | null, fmt: (v: number) => string): string {
    return v == null || Number.isNaN(v) ? "–" : fmt(v);
  }

  function delta(a: number | null, b: number | null, row: Row): string {
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return "–";
    return row.label === "Trades" ? signed(b - a, 0) : row.fmt === pctFmt ? `${signed(b - a)} pts` : signed(b - a);
  }

  function tone(v: number | null | undefined): string {
    return v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
  }

  function range([a, b]: [number, number]): string {
    return `${when(candles[a].t)} – ${when(candles[b - 1].t)}`;
  }

  function chosen(values: number[] | null): string {
    return values ? sweep.params.map((p, i) => `${p.label} ${values[i]}`).join(", ") : "As set";
  }

  const W = 600;
  const H = 110;
  const shape = $derived.by(() => {
    const pts = thin(walk?.curve ?? [], 1200).points;
    const n = pts.length;
    if (n < 2) return null;
    const lo = Math.min(1, ...pts.map((p) => p.equity));
    const hi = Math.max(1, ...pts.map((p) => p.equity));
    const x = (i: number) => (i / (n - 1)) * W;
    const y = (e: number) => 4 + (1 - (e - lo) / (hi - lo || 1)) * (H - 8);
    return { line: pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.equity).toFixed(1)}`).join(""), base: y(1) };
  });
</script>

<div class="row">
  <label>In-sample <input type="range" min="10" max="90" step="5" bind:value={pct} aria-label="In-sample share of candles" /></label>
  <label><input class="n" type="number" min="10" max="90" step="1" bind:value={pct} aria-label="In-sample percent" />%</label>
  <button type="button" class="btn" disabled={busy || candles.length < 4 || !(pct >= 10 && pct <= 90)} onclick={runSplit}>Run split</button>
</div>
<p class="note">The first {pct}% of candles is in-sample and the rest out-of-sample. The out-of-sample run starts up to {WARMUP} candles early so indicators warm up, then counts equity and trades only from the split on; a position already open at the split carries its gains into the out-of-sample curve but is not listed as a trade.</p>
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if split}
  <table aria-label="In-sample versus out-of-sample">
    <thead><tr><th></th><th>In-sample</th><th>Out-of-sample</th><th>Change</th></tr></thead>
    <tbody>
      {#each ROWS as row (row.label)}
        {@const a = row.get(split.is, split.annual.is)}
        {@const b = row.get(split.oos, split.annual.oos)}
        <tr><th>{row.label}</th><td>{show(a, row.fmt)}</td><td>{show(b, row.fmt)}</td><td>{delta(a, b, row)}</td></tr>
      {/each}
    </tbody>
  </table>
  <p class="note">
    {when(candles[0].t)} – {when(candles[split.at - 1].t)} in-sample, {when(candles[split.at].t)} – {when(candles[candles.length - 1].t)} out-of-sample.
    Efficiency (out-of-sample over in-sample): annualized return {show(split.efficiency.annual, ratioFmt)}, Sharpe {show(split.efficiency.sharpe, ratioFmt)}.
  </p>
{/if}

<h4>Walk-forward</h4>
<div class="row">
  <label>Folds <input class="n" type="number" min="2" max="20" step="1" bind:value={folds} /></label>
  <label><select bind:value={anchored} aria-label="In-sample window"><option value={false}>Rolling</option><option value={true}>Anchored</option></select></label>
  <button type="button" class="btn" disabled={busy || !wins.length || over || empty} onclick={runWalk}>{walking ? `Running ${done} of ${total}…` : `Run walk-forward (${total})`}</button>
</div>
<p class="note">
  The last {100 - pct}% of candles is cut into {folds} out-of-sample windows, each tested after {anchored ? "all candles before it" : "an in-sample window of the same length"}.
  {optimising ? `Each fold sweeps ${sweep.params.map((p) => p.label).join(" and ")} over the Parameter sweep ranges in-sample, keeps the best Sharpe (total return when Sharpe is missing) and runs it out-of-sample.` : "Pick sweep parameters above to optimize each fold in-sample; otherwise each fold runs the strategy as set."}
</p>
{#if over}<p class="error" role="alert">{folds} folds × {num(sweep.total, 0)} sweep runs is {num(folds * sweep.total, 0)} runs; the limit is {num(prefs.sweep_runs, 0)}. Use fewer folds, narrow the sweep, or raise the limit in Settings.</p>{/if}
{#if empty}<p class="error" role="alert">The sweep ranges have no values to try.</p>{/if}
{#if !wins.length}<p class="muted">Not enough candles for {folds} folds.</p>{/if}
{#if walk && !busy}
  {#if walk.skipped}<p class="note">{walk.skipped} in-sample runs were skipped because the strategy failed with those values.</p>{/if}
  <table aria-label="Walk-forward folds">
    <thead><tr><th>Fold</th><th>In-sample</th><th>Out-of-sample</th>{#if optimising}<th>Parameters</th>{/if}<th>IS return</th><th>IS Sharpe</th><th>OOS return</th><th>OOS Sharpe</th></tr></thead>
    <tbody>
      {#each walk.folds as f, i (i)}
        <tr>
          <td>{i + 1}</td>
          <td>{range(f.is)}</td>
          <td>{range(f.oos)}</td>
          {#if optimising}<td>{chosen(f.values)}</td>{/if}
          <td class={tone(f.is_report.total_return)}>{pctFmt(f.is_report.total_return)}</td>
          <td>{show(f.is_report.sharpe, ratioFmt)}</td>
          <td class={tone(f.oos_report.total_return)}>{pctFmt(f.oos_report.total_return)}</td>
          <td>{show(f.oos_report.sharpe, ratioFmt)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="stats" role="group" aria-label="Walk-forward out-of-sample results">
    <div><span>OOS return</span><strong class={tone(walk.oos.total_return)}>{pctFmt(walk.oos.total_return)}</strong></div>
    <div><span>OOS annualized</span><strong>{show(annualized(walk.oos), pctFmt)}</strong></div>
    <div><span>OOS Sharpe</span><strong>{show(walk.oos.sharpe, ratioFmt)}</strong></div>
    <div><span>OOS max drawdown</span><strong class={walk.oos.max_drawdown > 0 ? "down" : ""}>{walk.oos.max_drawdown > 0 ? "−" : ""}{num(walk.oos.max_drawdown, 2)}%</strong></div>
    <div><span title="Annualized out-of-sample return over the mean annualized in-sample return">Walk-forward efficiency</span><strong>{show(walk.efficiency, ratioFmt)}</strong></div>
  </div>
  {#if shape}
    <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="Stitched out-of-sample equity curve, starting at 100%">
      <line class="base" x1="0" x2={W} y1={shape.base} y2={shape.base} />
      <path class="eq" d={shape.line} />
    </svg>
  {/if}
{/if}

<style>
  h4 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 4px 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  input,
  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input[type="range"] {
    padding: 0;
    border: 0;
    background: none;
    accent-color: var(--accent);
  }
  .n {
    width: 56px;
  }
  .muted,
  .note,
  .stats span {
    color: var(--muted);
  }
  .error,
  .down {
    color: var(--down);
  }
  .up {
    color: var(--up);
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 4px 0;
  }
  th,
  td {
    padding: 3px 8px 3px 0;
    text-align: left;
    white-space: nowrap;
  }
  th {
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 8px 0 2px;
  }
  .stats div {
    display: flex;
    flex-direction: column;
  }
  .stats strong {
    font-size: 14px;
    font-weight: 600;
  }
  svg {
    display: block;
    width: 100%;
    height: 110px;
    overflow: visible;
  }
  svg path,
  svg line {
    vector-effect: non-scaling-stroke;
  }
  .base {
    stroke: var(--faint);
    stroke-width: 1;
  }
  .eq {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
</style>
