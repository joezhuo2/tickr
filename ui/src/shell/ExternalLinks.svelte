<script lang="ts">
  import { siteLinks } from "../lib/links";
  import { openWeb } from "../lib/ui/webTabs.svelte";

  let { symbol, currency = null }: { symbol: string; currency?: string | null } = $props();
  const SHORT = { yahoo: "Yahoo", tradingview: "TV", sec: "SEC" } as const;
  const links = $derived(siteLinks(symbol, currency));
</script>

{#if links.length}
  <div class="links" role="group" aria-label="Open {symbol} in a web page">
    {#each links as l (l.site)}
      <button class="btn" title="Show {symbol} on {l.label}" aria-label="Show {symbol} on {l.label}" onclick={() => openWeb(l.url, `${symbol} · ${l.label}`)}>{SHORT[l.site]}</button>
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
</style>
