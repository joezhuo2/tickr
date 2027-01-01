<script lang="ts">
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { roller } from "../lib/backtest/roll";

  let { value, format }: { value: number; format: (v: number) => string } = $props();

  let shown = $state(untrack(() => value));
  const roll = roller(untrack(() => value), (v) => (shown = v), () => prefersReducedMotion.current || document.hidden);

  $effect.pre(() => {
    const v = value;
    untrack(() => roll.to(v));
  });
  $effect(() => () => roll.stop());
</script>

<span>{format(shown)}</span>

<style>
  span {
    font-variant-numeric: tabular-nums;
  }
</style>
