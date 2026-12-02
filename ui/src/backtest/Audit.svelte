<script lang="ts">
  import { audit, GRADE_RULES, topWarnings, type AuditResult } from "../lib/audit";
  import type { Report, SweepRow } from "../lib/backtest";
  import { moreMetrics } from "../lib/metrics";
  import { monteCarlo } from "../lib/monteCarlo";
  import type { Costs } from "../lib/paper";
  import type { Candle } from "../lib/types";
  import { inOutSample, type Runner, type Split } from "../lib/walkForward";

  let {
    report,
    candles,
    runner,
    costs = null,
    sweep = null,
    ongrade,
  }: { report: Report; candles: readonly Candle[]; runner: Runner; costs?: Costs | null; sweep?: readonly SweepRow[] | null; ongrade?: (grade: string) => void } = $props();

  let running = $state(false);
  let done = $state.raw<{ report: Report; result: AuditResult } | null>(null);
  const result = $derived(done?.report === report ? done.result : null);
  const MARK = { pass: "✓", warn: "!", fail: "✗" };
  const pause = () => new Promise((r) => setTimeout(r));

  export async function run() {
    if (running) return;
    running = true;
    const r = report;
    await pause();
    let split: Split | null = null;
    try { split = inOutSample(candles, runner); } catch { split = null; }
    await pause();
    const res = audit({ report: r, more: moreMetrics(r), split, mc: monteCarlo(r, 1000), sweep, costs });
    done = { report: r, result: res };
    running = false;
    if (r === report) ongrade?.(res.grade);
  }
</script>

<section aria-label="Audit">
  <h3>Audit</h3>
  <div class="bar">
    <button type="button" disabled={running || !report.count} onclick={run}>{running ? "Auditing…" : "Run audit"}</button>
    <span class="note">Runs a 70/30 out-of-sample split and 1,000 Monte Carlo simulations, then grades the strategy{sweep?.length ? " using the latest sweep for parameter sensitivity" : ""}.</span>
  </div>
  {#if result}
    <p class="grade"><span class="badge {result.grade.toLowerCase()}">{result.grade}</span>
      {#each topWarnings(result.checks) as w (w)}<span class="warn">{w}.</span> {/each}
    </p>
    <table aria-label="Audit checks">
      <thead><tr><th>Result</th><th>Check</th><th>Detail</th></tr></thead>
      <tbody>
        {#each result.checks as c (c.id)}
          <tr><td class={c.status}>{MARK[c.status]} {c.status === "pass" ? "Pass" : c.status === "warn" ? "Warn" : "Fail"}</td><td>{c.label}</td><td>{c.detail}</td></tr>
        {/each}
      </tbody>
    </table>
    <details>
      <summary class="note">How grades work</summary>
      <ul class="note">{#each GRADE_RULES as g (g.grade)}<li><strong>{g.grade}</strong>: {g.rule}</li>{/each}</ul>
    </details>
  {/if}
</section>

<style>
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p,
  ul {
    margin: 2px 0;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .note,
  th {
    color: var(--muted);
  }
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .grade {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    margin: 6px 0;
  }
  .badge {
    font-weight: 600;
    border: 1px solid currentColor;
    border-radius: 6px;
    padding: 1px 8px;
  }
  .fail,
  .warn {
    color: var(--down);
  }
  td.warn,
  .bronze {
    color: var(--warn-text);
  }
  .silver {
    color: var(--muted);
  }
  .gold {
    color: var(--accent);
  }
  .platinum,
  .pass {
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
  }
  th {
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  td:first-child {
    white-space: nowrap;
  }
</style>
