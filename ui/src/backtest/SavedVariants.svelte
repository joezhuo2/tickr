<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { deleteStrategy, strategies } from "../lib/backtest/strategyLib.svelte";
  import type { SavedStrategy } from "../lib/backtest/strategyLib";

  let { onload }: { onload: (s: SavedStrategy) => void } = $props();
  let picked = $state("");
  const chosen = $derived(strategies.list.find((s) => s.id === Number(picked)));
</script>

{#if strategies.list.length}
  <span class="variants">
    <select aria-label="Saved variants" bind:value={picked} onchange={() => chosen && onload(chosen)}>
      <option value="">Saved variants…</option>
      {#each strategies.list as s (s.id)}<option value={String(s.id)}>{s.name}{s.symbol ? ` · ${s.symbol}` : ""}{s.mode === "pine" ? " · Pine" : ""} · {s.stage}{s.grade ? ` ${s.grade}` : ""}</option>{/each}
    </select>
    {#if chosen}<button type="button" class="btn icon danger" title="Delete this saved variant" aria-label="Delete this saved variant" onclick={() => { deleteStrategy(chosen.id); picked = ""; }}><Icon name="trash" /></button>{/if}
  </span>
{/if}

<style>
  .variants {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
    cursor: pointer;
  }
</style>
