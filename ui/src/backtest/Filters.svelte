<script lang="ts">
  import { backtest, slowRun, type Report, type Rules } from "../lib/backtest";
  import { addFilter, filterError, PRESETS, type Applies, type Filter } from "../lib/filters";
  import { num } from "../lib/format";
  import type { SessionClock } from "../lib/strategy";
  import type { Candle } from "../lib/types";

  let {
    filters = $bindable(),
    ran,
    report,
    candles,
    clock,
  }: { filters: Filter[]; ran: Rules | null; report: Report | null; candles: readonly Candle[]; clock: SessionClock } = $props();

  const CUSTOM = { label: "Custom", expr: "close > sma(50)", applies: "both" as Applies };

  const effect = $derived.by(() => {
    if (!ran || !report || !candles.length || slowRun(candles.length, false)) return null;
    try {
      return { all: backtest(candles, ran, clock).count, kept: report.count };
    } catch {
      return null;
    }
  });

  function edit(id: number, patch: Partial<Filter>) {
    filters = filters.map((f) => (f.id === id ? { ...f, ...patch } : f));
  }
</script>

<div class="filters" role="group" aria-label="Entry filters">
  <div class="top">
    <strong>Filters</strong>
    <span class="muted">Every checked filter must pass for an entry to be taken.</span>
    <select aria-label="Add filter" value="" onchange={(e) => { const i = e.currentTarget.value; if (i) filters = addFilter(filters, i === "custom" ? CUSTOM : PRESETS[Number(i)]); e.currentTarget.value = ""; }}>
      <option value="">Add filter…</option>
      {#each PRESETS as p, i (p.label)}<option value={String(i)}>{p.label}</option>{/each}
      <option value="custom">Custom</option>
    </select>
  </div>
  {#each filters as f (f.id)}
    {@const err = filterError(f)}
    <div class="row">
      <label class="on"><input type="checkbox" checked={f.on} onchange={(e) => edit(f.id, { on: e.currentTarget.checked })} />{f.label || "Filter"}</label>
      <input class="expr" class:bad={!!err} aria-label="{f.label || 'Filter'} condition" value={f.expr} oninput={(e) => edit(f.id, { expr: e.currentTarget.value })} spellcheck="false" aria-invalid={!!err} />
      <select aria-label="{f.label || 'Filter'} applies to" value={f.applies} onchange={(e) => edit(f.id, { applies: e.currentTarget.value as Applies })}>
        <option value="both">Long and short</option>
        <option value="long">Long entries</option>
        <option value="short">Short entries</option>
      </select>
      <button type="button" title="Remove filter" aria-label="Remove {f.label || 'filter'}" onclick={() => (filters = filters.filter((x) => x.id !== f.id))}>×</button>
      {#if err}<span class="error">{err}</span>{/if}
    </div>
  {/each}
  {#if effect}
    <p class="muted" role="status">
      {#if effect.all >= effect.kept}Filters removed {num(effect.all - effect.kept, 0)} of {num(effect.all, 0)} entries.{:else}Filters changed the entries: {num(effect.kept, 0)} with filters, {num(effect.all, 0)} without.{/if}
    </p>
  {/if}
</div>

<style>
  .filters {
    flex: 1 1 100%;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .top,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .muted,
  label {
    color: var(--muted);
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  p {
    margin: 2px 0;
  }
  .on {
    min-width: 140px;
  }
  .expr {
    flex: 1 1 220px;
    font-family: ui-monospace, monospace;
  }
  input:not([type="checkbox"]),
  select,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input.bad {
    border-color: var(--down);
  }
  button {
    cursor: pointer;
  }
  .error {
    flex: 1 1 100%;
    color: var(--down);
  }
</style>
