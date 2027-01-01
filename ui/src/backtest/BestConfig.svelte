<script lang="ts">
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { num, signed } from "../lib/format";
  import type { SweepRow } from "../lib/backtest/backtest";
  import { axisText, bestRow, type Axis } from "../lib/backtest/sweepTune";

  let {
    params,
    rows,
    skipped = 0,
    onapply,
    onsave,
  }: {
    params: Axis[];
    rows: SweepRow[];
    skipped?: number;
    onapply: (row: SweepRow) => void;
    onsave: (name: string, row: SweepRow) => string;
  } = $props();

  const best = $derived(bestRow(rows));
  const NAME_KEY = "tickr.variantName";
  const stored = readDraft(NAME_KEY);
  let naming = $state(typeof stored.name === "string");
  let name = $state(String(stored.name ?? ""));
  keepDraft(NAME_KEY, () => (naming ? { name } : null));
  let saved = $state("");

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!best || !name.trim()) return;
    saved = onsave(name.trim(), best);
    naming = false;
  }
</script>

<div class="card" role="group" aria-label="Best configuration">
  <h4>Best configuration <span class="muted">by Sharpe, of {num(rows.length, 0)} combination{rows.length === 1 ? "" : "s"} tested{skipped ? `, ${num(skipped, 0)} skipped` : ""}</span></h4>
  {#if best}
    <div class="stats">
      {#each params as p, i (p.id)}<div><span>{p.label}</span><strong>{axisText(p, best.values[i])}</strong></div>{/each}
      <div><span>Sharpe</span><strong>{num(best.sharpe ?? 0, 2)}</strong></div>
      <div><span>Total return</span><strong class={best.total_return > 0 ? "up" : best.total_return < 0 ? "down" : ""}>{signed(best.total_return)}%</strong></div>
      <div><span>Max drawdown</span><strong class={best.max_drawdown > 0 ? "down" : ""}>{best.max_drawdown > 0 ? "−" : ""}{num(best.max_drawdown, 2)}%</strong></div>
      <div><span>Trades</span><strong>{num(best.count, 0)}</strong></div>
    </div>
    <div class="actions">
      <button type="button" class="btn primary" onclick={() => onapply(best)}>Apply best</button>
      {#if naming}
        <form onsubmit={save}>
          <!-- svelte-ignore a11y_autofocus -->
          <input aria-label="Variant name" bind:value={name} maxlength="80" placeholder="Variant name" autofocus />
          <button type="submit" class="btn" disabled={!name.trim()}>Save</button>
          <button type="button" class="btn" onclick={() => (naming = false)}>Cancel</button>
        </form>
      {:else}
        <button type="button" class="btn" onclick={() => ((naming = true), (saved = ""))}>Save as variant…</button>
      {/if}
      {#if saved}<span class="muted" role="status">Saved as {saved}</span>{/if}
    </div>
  {:else}
    <p class="muted">No run produced a Sharpe ratio, usually because the equity never moved. Widen the ranges or the dates.</p>
  {/if}
</div>

<style>
  .card {
    border: 1px solid var(--faint);
    border-radius: 8px;
    padding: 6px 10px 8px;
    margin: 6px 0;
  }
  h4 {
    margin: 0 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  .muted,
  .stats span {
    color: var(--muted);
    font-weight: 400;
  }
  p {
    margin: 2px 0;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
  }
  .stats div {
    display: flex;
    flex-direction: column;
  }
  .stats strong {
    font-size: 14px;
    font-weight: 600;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .actions,
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-top: 6px;
  }
  form {
    margin: 0;
  }
  input {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input {
    width: 160px;
  }
</style>
