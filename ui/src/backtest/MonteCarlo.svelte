<script lang="ts">
  import { num, signed } from "../lib/format";
  import { MC_MIN_TRADES, MC_PERCENTILES, monteCarlo, type McMode, type McResult } from "../lib/monteCarlo";
  import type { Report } from "../lib/backtest";

  let { report }: { report: Report } = $props();

  let sims = $state(1000);
  let mode = $state<McMode>("bootstrap");
  let running = $state(false);
  let done = $state.raw<{ report: Report; result: McResult | null } | null>(null);
  const result = $derived(done?.report === report ? done.result : null);

  async function run() {
    running = true;
    await new Promise((r) => setTimeout(r));
    done = { report, result: monteCarlo(report, sims, mode) };
    running = false;
  }

  const tone = (v: number) => (v > 0 ? "up" : v < 0 ? "down" : "");
  const W = 600;
  const H = 110;
  const fan = $derived.by(() => {
    if (!result) return null;
    const { steps, bands } = result.fan;
    const last = steps[steps.length - 1] || 1;
    const lo = Math.min(1, ...bands[0]);
    const hi = Math.max(1, ...bands[4]);
    const x = (i: number) => ((steps[i] / last) * W).toFixed(1);
    const y = (e: number) => (4 + (1 - (e - lo) / (hi - lo || 1)) * (H - 8)).toFixed(1);
    const line = (b: number[]) => b.map((e, i) => `${i ? "L" : "M"}${x(i)} ${y(e)}`).join("");
    const band = (top: number[], bottom: number[]) => `${line(top)}${bottom.map((e, i) => `L${x(i)} ${y(e)}`).reverse().join("")}Z`;
    return { outer: band(bands[4], bands[0]), inner: band(bands[3], bands[1]), median: line(bands[2]), base: y(1) };
  });
</script>

<section aria-label="Monte Carlo">
  <h3>Monte Carlo</h3>
  <div class="bar">
    <label>Simulations <select bind:value={sims}>{#each [500, 1000, 5000] as n (n)}<option value={n}>{num(n, 0)}</option>{/each}</select></label>
    <label>Method <select bind:value={mode}><option value="bootstrap">Resample with replacement</option><option value="shuffle">Shuffle order</option></select></label>
    <button type="button" disabled={running || !report.count} onclick={run}>{running ? "Running…" : "Run"}</button>
  </div>
  {#if report.count < MC_MIN_TRADES}<p class="warn">Only {num(report.count, 0)} trades; Monte Carlo needs about {MC_MIN_TRADES} or more to say much.</p>{/if}
  {#if result && fan}
    <div class="callouts" role="group" aria-label="Monte Carlo results">
      <div><span>95th-percentile profit</span><strong class={tone(result.profit[4])}>{signed(result.profit[4])}%</strong></div>
      <div><span>Median profit</span><strong class={tone(result.profit[2])}>{signed(result.profit[2])}%</strong></div>
      <div><span>Worst-case drawdown</span><strong class="down">−{num(result.drawdown_worst, 2)}%</strong></div>
      <div><span>95th-percentile drawdown</span><strong class="down">−{num(result.drawdown_p95, 2)}%</strong></div>
      <div><span>Chance of a loss</span><strong>{num(result.loss_chance, 1)}%</strong></div>
    </div>
    <table aria-label="Monte Carlo final profit percentiles">
      <thead><tr><th>Percentile</th>{#each MC_PERCENTILES as p (p)}<th>{p}th</th>{/each}</tr></thead>
      <tbody><tr><th>Final profit</th>{#each result.profit as v, i (i)}<td class={tone(v)}>{signed(v)}%</td>{/each}</tr></tbody>
    </table>
    <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="Equity paths by percentile: 5th to 95th, 25th to 75th and the median">
      <line class="base" x1="0" x2={W} y1={fan.base} y2={fan.base} />
      <path class="outer" d={fan.outer} />
      <path class="inner" d={fan.inner} />
      <path class="eq" d={fan.median} />
    </svg>
    <p class="note">
      {num(result.sims, 0)} simulations of {num(result.trades, 0)} trades, {result.mode === "shuffle" ? "reordering the same trades, so the final profit never changes and only the path and drawdown do" : "drawing trades at random with replacement"}. Each trade's account return compounds as in the backtest; drawdowns are measured at trade exits.
      {#if result.capped}The trade list is long, so the run was capped at {num(result.sims, 0)} simulations.{/if}
    </p>
  {/if}
</section>

<style>
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .bar,
  .callouts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .callouts {
    gap: 6px 18px;
    margin: 8px 0 4px;
  }
  .callouts div {
    display: flex;
    flex-direction: column;
  }
  .callouts strong {
    font-size: 14px;
    font-weight: 600;
  }
  label,
  .note,
  .callouts span,
  th {
    color: var(--muted);
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  select,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .warn,
  .down {
    color: var(--down);
  }
  .up {
    color: var(--up);
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    padding: 3px 8px 3px 0;
    text-align: left;
    white-space: nowrap;
  }
  th {
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  svg {
    display: block;
    width: 100%;
    height: 110px;
    margin: 6px 0 2px;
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
  .outer,
  .inner {
    fill: var(--accent);
    stroke: none;
  }
  .outer {
    fill-opacity: 0.12;
  }
  .inner {
    fill-opacity: 0.25;
  }
  .eq {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
</style>
