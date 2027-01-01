<script lang="ts">
  import { direction } from "../lib/format";
  import { sparkPoints } from "../lib/watchlist/spark";

  let { values, width = 160, height = 36 }: { values: number[]; width?: number; height?: number } = $props();
  const tone = $derived(values.length >= 2 ? direction(values[values.length - 1] - values[0]) : "flat");
</script>

<svg class={tone} viewBox="0 0 {width} {height}" {width} {height} aria-hidden="true">
  <polyline points={sparkPoints(values, width, height)} />
</svg>

<style>
  svg {
    display: block;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .up {
    stroke: var(--up);
  }
  .down {
    stroke: var(--down);
  }
</style>
