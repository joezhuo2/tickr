<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { siteLinks } from "./lib/links";

  let { symbol, currency = null }: { symbol: string; currency?: string | null } = $props();
  const SHORT = { yahoo: "Yahoo", tradingview: "TV", sec: "SEC" } as const;
  const links = $derived(siteLinks(symbol, currency));
</script>

{#if links.length}
  <div class="links">
    {#each links as l (l.site)}
      <button title="Open {symbol} on {l.label}" aria-label="Open {symbol} on {l.label}" onclick={() => invoke("open_news", { url: l.url }).catch(console.warn)}>
        {SHORT[l.site]}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
      </button>
    {/each}
  </div>
{/if}

<style>
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 10px;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border: 1px solid var(--faint);
    border-radius: 5px;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }
  button:hover,
  button:focus-visible {
    color: var(--text);
    border-color: var(--accent);
  }
  svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
