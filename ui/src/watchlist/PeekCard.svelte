<script lang="ts">
  import { change, direction, price } from "../lib/format";
  import type { PeekView } from "../lib/watchlist/peek.svelte";
  import Sparkline from "./Sparkline.svelte";

  let { view }: { view: PeekView } = $props();
  let h = $state(96);
  const W = 200;
  const pos = $derived.by(() => {
    const a = view.anchor;
    if (!a) return null;
    const below = a.bottom + 6;
    const top = below + h > innerHeight - 8 ? Math.max(8, a.top - h - 6) : below;
    return { top, left: Math.min(Math.max(8, a.left), innerWidth - W - 8) };
  });
</script>

{#if pos}
  <div class="peek" role="tooltip" style:top="{pos.top}px" style:left="{pos.left}px" style:width="{W}px" bind:clientHeight={h}>
    <div class="head"><b>{view.symbol}</b>{#if view.data?.name}<span class="name">{view.data.name}</span>{/if}</div>
    {#if view.data}
      {@const d = view.data}
      <div class="line"><span class="num">{price(d.price, d.currency, d.symbol)}</span> <span class="num {direction(d.change)}">{change(d.change, d.pct)}</span></div>
      <Sparkline values={d.closes} width={W - 20} height={34} />
      <div class="hint">Last {d.closes.length} daily closes</div>
    {:else if view.error}
      <div class="hint">{view.error}</div>
    {:else}
      <div class="hint" aria-busy="true">Loading…</div>
    {/if}
  </div>
{/if}

<style>
  .peek {
    position: fixed;
    z-index: 50;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--faint);
    border-radius: 8px;
    background: var(--bg);
    box-shadow: var(--shadow);
    color: var(--text);
    font-size: 12px;
    pointer-events: none;
    animation: peek-in 120ms ease-out;
  }
  @media (prefers-reduced-motion: reduce) {
    .peek {
      animation: none;
    }
  }
  @keyframes peek-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
      filter: blur(2px);
    }
  }
  .head {
    display: flex;
    gap: 6px;
    align-items: baseline;
    white-space: nowrap;
    overflow: hidden;
  }
  .name {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .line {
    margin: 2px 0 4px;
  }
  .num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .flat,
  .hint {
    color: var(--muted);
  }
  .hint {
    font-size: 11px;
  }
</style>
