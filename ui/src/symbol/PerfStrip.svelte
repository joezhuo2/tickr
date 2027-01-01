<script lang="ts">
  import { dailyChart } from "../lib/chart/dailyBars";
  import { direction, signed } from "../lib/format";
  import { PERF_PERIODS, trailingReturns } from "../lib/market/performance";
  import type { Chart } from "../lib/types";

  let { symbol, price }: { symbol: string; price: number | null } = $props();

  let chart = $state.raw<Chart | null>(null);
  $effect(() => {
    const sym = symbol;
    chart = null;
    dailyChart(sym).then(
      (c) => {
        if (sym === symbol) chart = c;
      },
      () => {},
    );
  });
  const returns = $derived(chart ? trailingReturns(chart.candles, chart.meta, price) : null);
</script>

<div class="perf" role="group" aria-label="Returns from daily closes">
  {#each PERF_PERIODS as p (p)}
    {@const r = returns?.[p] ?? null}
    <span class="cell" title={r == null ? `${p}: not enough history` : `${p} return`}>
      <span class="k">{p}</span>
      <span class={direction(r)}>{r == null ? "—" : `${signed(r)}%`}</span>
    </span>
  {/each}
</div>

<style>
  .perf {
    display: grid;
    grid-template-rows: repeat(2, auto);
    grid-auto-columns: auto;
    grid-auto-flow: column;
    gap: 4px 12px;
    margin-top: 10px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .cell {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    white-space: nowrap;
  }
  .k {
    color: var(--muted);
    font-size: 11px;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
