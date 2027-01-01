<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { num, signed, stamp } from "../lib/format";
  import { baselineOf, compareValues, MAX_COMPARE, metricDelta, paramDiff, RUN_METRICS, sortValue, type RunEntry, type RunMetric, type RunSort } from "../lib/backtest/runLog";
  import { clearRuns, deleteRun, labelRun, pinLoggedRun, runLog } from "../lib/backtest/runLog.svelte";
  import RunCompare from "./RunCompare.svelte";

  let { scriptHash, onload }: { scriptHash: string; onload: (r: RunEntry) => void } = $props();

  const LABELS: Record<RunMetric, string> = { total_return: "Return", profit_factor: "Profit factor", sharpe: "Sharpe", max_drawdown: "Drawdown", win_rate: "Win rate", count: "Trades" };
  let selected = $state<number[]>([]);
  let confirming = $state(false);
  const base = $derived(baselineOf(runLog.list));
  const picked = $derived(runLog.list.filter((r) => selected.includes(r.id)));
  let sort = $state<{ key: RunSort; desc: boolean } | null>(null);
  const rows = $derived(sort ? [...runLog.list].sort((a, b) => compareValues(sortValue(a, sort!.key), sortValue(b, sort!.key), sort!.desc)) : runLog.list);

  function sortBy(key: RunSort) {
    sort = sort?.key === key ? { key, desc: !sort.desc } : { key, desc: key !== "symbol" && key !== "label" };
  }

  function show(key: RunMetric, v: number | null): string {
    if (v == null) return "–";
    if (key === "total_return") return `${signed(v)}%`;
    if (key === "max_drawdown") return `${v > 0 ? "−" : ""}${num(v, 2)}%`;
    if (key === "win_rate") return `${num(v, 1)}%`;
    return num(v, key === "count" ? 0 : 2);
  }

  function short(v: unknown): string {
    const s = v === undefined || v === "" ? "–" : String(v);
    return s.length > 24 ? `${s.slice(0, 23)}…` : s;
  }

  function blocked(r: RunEntry): string {
    return r.mode === "pine" && r.params.hash !== scriptHash ? "The Pine script has changed since this run, so its inputs cannot be loaded" : "";
  }

  function toggle(id: number, on: boolean) {
    selected = on ? [...selected, id] : selected.filter((x) => x !== id);
  }
</script>

{#snippet head(key: RunSort, label: string)}
  <th aria-sort={sort?.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
    <button type="button" class="link" onclick={() => sortBy(key)}>{label}{sort?.key === key ? (sort.desc ? " ↓" : " ↑") : ""}</button>
  </th>
{/snippet}

<section aria-label="Backtest runs">
  <h3>
    Runs
    {#if runLog.list.length}
      {#if confirming}
        <button type="button" class="link" onclick={() => { clearRuns(); selected = []; confirming = false; }}>Delete all {runLog.list.length}</button>
        <button type="button" class="link" onclick={() => (confirming = false)}>Keep</button>
      {:else}
        <button type="button" class="link" onclick={() => (confirming = true)}>Clear all</button>
      {/if}
    {/if}
  </h3>
  {#if runLog.list.length && base}
    <p class="note">Every backtest is kept here, newest first, up to 50. Changes and deltas compare each run with the baseline{base.pinned ? "" : ", the oldest run until you pin one"}. Tick up to {MAX_COMPARE} runs to overlay their curves.</p>
    <div class="wrap">
      <table aria-label="Backtest runs">
        <thead>
          <tr>
            <th><span class="sr">Compare</span></th>
            {@render head("time", "Time")}
            {@render head("symbol", "Symbol")}
            {@render head("label", "Label")}
            <th>Changes</th>
            {#each RUN_METRICS as k (k)}{@render head(k, LABELS[k])}{/each}
            <th><span class="sr">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {#each rows as r (r.id)}
            {@const diff = paramDiff(base.params, r.params)}
            {@const on = selected.includes(r.id)}
            <tr class:base={r.id === base.id}>
              <td><input type="checkbox" aria-label="Compare this run" checked={on} disabled={!on && selected.length >= MAX_COMPARE} onchange={(e) => toggle(r.id, e.currentTarget.checked)} /></td>
              <td>{stamp(r.time, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
              <td>{r.symbol}{#if r.source === "ai"} <span class="chip" title="Run by the AI optimizer">AI</span>{/if}</td>
              <td><input class="label" aria-label="Run label" placeholder="Label" value={r.label ?? ""} onchange={(e) => labelRun(r.id, e.currentTarget.value)} /></td>
              <td class="changes">
                {#if r.id === base.id}<span class="chip">baseline</span>
                {:else if !diff.length}<span class="muted">same</span>
                {:else}
                  {#each diff as d (d.key)}<span class="chip" title="{d.key}: {d.from ?? '–'} → {d.to ?? '–'}">{d.key}: {short(d.from)} → {short(d.to)}</span>{/each}
                {/if}
              </td>
              {#each RUN_METRICS as k (k)}
                {@const delta = r.id === base.id ? null : metricDelta(k, r, base)}
                <td>
                  {show(k, r.metrics[k])}
                  {#if delta}<small class={delta.tone}>{signed(delta.delta, k === "count" ? 0 : 2)}</small>{/if}
                </td>
              {/each}
              <td class="actions">
                <button type="button" class="btn" disabled={r.pinned} title="Compare other runs with this one" onclick={() => pinLoggedRun(r.id)}>{r.pinned ? "Baseline" : "Pin"}</button>
                <button type="button" class="btn" disabled={!!blocked(r)} title={blocked(r) || "Put this run's parameters back in the form"} onclick={() => onload(r)}>Load</button>
                <button type="button" class="btn icon danger" title="Delete this run" aria-label="Delete this run" onclick={() => deleteRun(r.id)}><Icon name="trash" /></button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if picked.length >= 2}<RunCompare runs={picked} />{/if}
  {:else}
    <p class="muted">Each backtest you run is saved here so you can compare runs.</p>
  {/if}
</section>

<style>
  h3 {
    display: flex;
    gap: 10px;
    align-items: baseline;
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .muted,
  .note {
    color: var(--muted);
  }
  .link {
    border: 0;
    padding: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: 400;
    text-decoration: underline;
    cursor: pointer;
  }
  .wrap {
    overflow-x: auto;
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
    vertical-align: top;
  }
  th {
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  tr.base td {
    background: var(--grid);
  }
  input {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 1px 6px;
  }
  input[type="checkbox"] {
    padding: 0;
  }
  .label {
    width: 90px;
  }
  .changes {
    white-space: normal;
    min-width: 140px;
    max-width: 320px;
  }
  .chip {
    display: inline-block;
    margin: 0 4px 2px 0;
    padding: 0 5px;
    border: 1px solid var(--faint);
    border-radius: 4px;
    font-family: ui-monospace, monospace;
    font-size: 11px;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .actions {
    display: flex;
    gap: 4px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
</style>
