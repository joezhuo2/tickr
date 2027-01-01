<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import { onMount } from "svelte";
  import { applyDisplay } from "./lib/ui/display";
  import { tint } from "./lib/ui/motion";
  import { tickerCell } from "./lib/watchlist/ticker";
  import type { TickerPayload } from "./lib/types";

  let data = $state<TickerPayload>(window.__TICKR_TICKER__ ?? { rows: [], theme: "system", palette: "standard", percent: true });

  $effect(() => applyDisplay(document.documentElement, data.theme, data.palette));

  onMount(() => {
    const un = listen<TickerPayload>("ticker", (e) => (data = e.payload));
    return () => void un.then((f) => f());
  });
</script>

<div class="strip" data-tauri-drag-region>
  {#each data.rows as row, i (i)}
    {@const cell = tickerCell(row, data.percent)}
    <span class="item"><b>{row.symbol}</b> <span class="num" use:tint={row.price ?? NaN}>{cell.price}</span> <span class="num {cell.tone}">{cell.change}</span></span>
  {:else}
    <span class="item muted">Add symbols to the watchlist</span>
  {/each}
  <button class="close" aria-label="Close the floating ticker" onclick={() => invoke("set_mini_ticker", { enabled: false }).catch(console.warn)}>×</button>
</div>

<style>
  :global(html, body) {
    margin: 0;
    height: 100%;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font: 12px var(--font);
    user-select: none;
  }
  .strip {
    height: 100%;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 0 6px 0 10px;
    overflow: hidden;
    white-space: nowrap;
    cursor: grab;
  }
  .item {
    pointer-events: none;
  }
  .num {
    font-family: var(--font-mono);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .flat,
  .muted {
    color: var(--muted);
  }
  .close {
    margin-left: auto;
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 14px;
    cursor: pointer;
  }
  .close:hover {
    color: var(--text);
  }
</style>
