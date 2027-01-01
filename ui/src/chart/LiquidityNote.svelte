<script lang="ts">
  import { num } from "../lib/format";
  import type { LiquidityDraw } from "../lib/studies/liquidity";

  let { draw: d, left, top }: { draw: LiquidityDraw; left: number; top: number } = $props();
</script>

<div class="liq-draw" role="group" aria-label="Draw on liquidity" style:left="{left}px" style:top="{top}px">
  <strong class={d.direction === "mixed" ? "" : d.direction}>{d.direction === "up" ? "▲ Likely up" : d.direction === "down" ? "▼ Likely down" : "• Mixed"}</strong>
  {#each d.reasons as r (r.text)}
    <div><span class={r.vote > 0 ? "up" : r.vote < 0 ? "down" : ""}>{r.vote > 0 ? "▲" : r.vote < 0 ? "▼" : "•"}</span> {r.text}</div>
  {/each}
  <div>Above: {d.above.map((l) => `${l.label} ${num(l.price)}`).join(", ") || "none untouched"}</div>
  <div>Below: {d.below.map((l) => `${l.label} ${num(l.price)}`).join(", ") || "none untouched"}</div>
  <div>A guide, not a signal. The call is yours.</div>
</div>

<style>
  .liq-draw {
    position: absolute;
    transform: translateY(-100%);
    max-width: min(340px, calc(100% - 120px));
    padding: 6px 9px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--tooltip-bg);
    color: var(--muted);
    font-size: 11px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .liq-draw strong { color: var(--text); font-size: 12px; }
  .liq-draw .up { color: var(--up); }
  .liq-draw .down { color: var(--down); }
</style>
