<script lang="ts">
  import { isoDay, num, volume } from "../lib/format";
  import { loadChain } from "../lib/options/optionsChains";
  import { maxPain, mergeChains, oiByStrike, profileStats } from "../lib/options/optionsStats";
  import type { Options } from "../lib/types";
  import { TERM_MAX } from "./OptionsAnalytics.svelte";

  let { options, symbol }: { options: Options; symbol: string } = $props();

  const W = 600;
  const RH = 12;
  const TOP = 16;
  const GAP = 30;
  const ROOM = 64;
  const LIMIT = 40;

  let metric = $state<"volume" | "open_interest">("open_interest");
  let scope = $state<"one" | "all">("one");
  let chains = $state.raw<Options[]>([]);
  let loading = $state(false);
  let error = $state<string | null>(null);
  let attempt = $state(0);
  let active = $state<number | null>(null);

  $effect(() => {
    error = null;
    if (scope !== "all") return;
    attempt;
    const sym = symbol;
    const current = options;
    const list = current.expirations.slice(0, TERM_MAX);
    let alive = true;
    loading = true;
    chains = [];
    (async () => {
      const out: Options[] = [];
      for (const e of list) {
        try {
          out.push(e === current.expiry ? current : await loadChain(sym, e));
        } catch (err) {
          if (alive) error = String(err);
          break;
        }
        if (!alive) return;
        chains = [...out];
      }
      if (alive) loading = false;
    })();
    return () => {
      alive = false;
      loading = false;
    };
  });

  const source = $derived(scope === "all" ? (mergeChains(chains) ?? options) : options);
  const stats = $derived(profileStats(oiByStrike(source, Infinity, metric)));
  const pain = $derived(maxPain(source));
  const rows = $derived(oiByStrike(source, LIMIT, metric).reverse());
  const top = $derived(Math.max(1, ...rows.flatMap((r) => [r.calls, r.puts])));
  const H = $derived(TOP + rows.length * RH + 6);
  const span = W / 2 - GAP - ROOM;
  const y = (i: number) => TOP + i * RH + RH / 2;
  const len = (v: number) => (v / top) * span;
  const spotY = $derived.by(() => {
    const p = options.price;
    if (p == null) return null;
    for (let i = 0; i < rows.length - 1; i++) {
      const [a, b] = [rows[i].strike, rows[i + 1].strike];
      if (p <= a && p >= b) return y(i) + ((a - p) / (a - b)) * RH;
    }
    return null;
  });
  const what = $derived(metric === "volume" ? "volume" : "open interest");
  const focused = $derived(active != null ? rows[active] : null);
</script>

<section class="profile" aria-label="Options volume profile">
  <div class="bar">
    <div class="seg" role="group" aria-label="Measure">
      <button class:on={metric === "open_interest"} aria-pressed={metric === "open_interest"} onclick={() => (metric = "open_interest")}>Open interest</button>
      <button class:on={metric === "volume"} aria-pressed={metric === "volume"} onclick={() => (metric = "volume")}>Volume</button>
    </div>
    <div class="seg" role="group" aria-label="Expiries">
      <button class:on={scope === "one"} aria-pressed={scope === "one"} onclick={() => (scope = "one")}>{options.expiry != null ? isoDay(options.expiry) : "This expiry"}</button>
      <button class:on={scope === "all"} aria-pressed={scope === "all"} onclick={() => (scope = "all")}>All expiries</button>
    </div>
    {#if scope === "all"}<span class="sub">{loading ? "Loading" : "Summed over"} {chains.length} of {Math.min(TERM_MAX, options.expirations.length)} nearest expiries{loading ? "…" : ""}</span>{/if}
    {#if error}<span class="sub" role="alert">Could not load every expiry: {error} <button class="btn" onclick={() => attempt++}>Retry</button></span>{/if}
  </div>

  <div class="stats">
    <span>Put/call <b>{stats.ratio == null ? "—" : stats.ratio.toFixed(2)}</b></span>
    <span>Max pain <b>{pain == null ? "—" : num(pain)}</b></span>
    <span>Call wall <b class="up">{stats.callWall == null ? "—" : num(stats.callWall)}</b></span>
    <span>Put wall <b class="down">{stats.putWall == null ? "—" : num(stats.putWall)}</b></span>
    <span>Calls <b>{volume(stats.calls)}</b></span>
    <span>Puts <b>{volume(stats.puts)}</b></span>
  </div>

  <div class="readout" aria-live="polite">
    {#if focused}
      Strike <b>{num(focused.strike)}</b> · puts <b class="down">{volume(focused.puts)}</b> · calls <b class="up">{volume(focused.calls)}</b>
    {:else}
      Hover or focus a strike for exact {what}.
    {/if}
  </div>

  {#if rows.length}
    <svg viewBox="0 0 {W} {H}" role="list" aria-label="{what} by strike, puts left, calls right">
      <text x={W / 2 - GAP} y={10} text-anchor="end">Puts</text>
      <text x={W / 2 + GAP} y={10}>Calls</text>
      {#each rows as r, i (r.strike)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <g
          role="listitem"
          tabindex="0"
          class:on={active === i}
          aria-label="Strike {num(r.strike)}: puts {volume(r.puts)}, calls {volume(r.calls)}"
          onmouseenter={() => (active = i)}
          onmouseleave={() => (active = null)}
          onfocus={() => (active = i)}
          onblur={() => (active = null)}
        >
          <rect class="hit" x="0" y={y(i) - RH / 2} width={W} height={RH} />
          <rect class="p" x={W / 2 - GAP - len(r.puts)} y={y(i) - RH / 2 + 1.5} width={len(r.puts)} height={RH - 3} />
          <rect class="c" x={W / 2 + GAP} y={y(i) - RH / 2 + 1.5} width={len(r.calls)} height={RH - 3} />
          <text class="k" x={W / 2} y={y(i)} text-anchor="middle" dominant-baseline="middle">{num(r.strike)}</text>
          {#if r.strike === stats.putWall}<text class="wall down" x={W / 2 - GAP - len(r.puts) - 4} y={y(i)} text-anchor="end" dominant-baseline="middle">Put wall</text>{/if}
          {#if r.strike === stats.callWall}<text class="wall up" x={W / 2 + GAP + len(r.calls) + 4} y={y(i)} dominant-baseline="middle">Call wall</text>{/if}
        </g>
      {/each}
      {#if spotY != null && options.price != null}
        <line class="spot" x1="0" x2={W} y1={spotY} y2={spotY} />
        <text class="spot-label" x={W - 2} y={spotY - 3} text-anchor="end">Price {num(options.price)}</text>
      {/if}
    </svg>
  {:else if !loading}
    <div class="sub">No {what} for {scope === "all" ? "these expiries" : "this expiry"}.</div>
  {/if}
</section>

<style>
  .profile {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 6px 10px 10px 4px;
    font-size: 12px;
  }
  .bar,
  .stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
  }
  .stats,
  .readout,
  .sub {
    color: var(--muted);
  }
  .stats b,
  .readout b {
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .stats b.up,
  .readout b.up {
    color: var(--up);
  }
  .stats b.down,
  .readout b.down {
    color: var(--down);
  }
  .seg {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .seg button {
    border: 0;
    background: none;
    font: inherit;
    font-size: 12px;
    padding: 2px 10px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .seg button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  svg {
    width: 100%;
    height: auto;
    font-size: 11px;
    fill: var(--muted);
  }
  g {
    outline: none;
  }
  .hit {
    fill: transparent;
  }
  g.on .hit,
  g:focus-visible .hit {
    fill: var(--surface);
  }
  .c {
    fill: var(--up);
  }
  .p {
    fill: var(--down);
  }
  .k {
    fill: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .wall.up {
    fill: var(--up);
  }
  .wall.down {
    fill: var(--down);
  }
  .spot {
    stroke: var(--accent);
    stroke-dasharray: 4 3;
  }
  .spot-label {
    fill: var(--accent);
  }
</style>
