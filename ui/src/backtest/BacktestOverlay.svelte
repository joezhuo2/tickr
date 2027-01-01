<script lang="ts">
  import { tick, type ComponentProps } from "svelte";
  import type BacktestView from "./Backtest.svelte";
  import { modal } from "../lib/ui/modal";

  let { open, closeTitle, onclose, ...rest }: ComponentProps<typeof BacktestView> & { open: boolean; closeTitle: string; onclose: () => void } = $props();

  let seen = $state(false);
  let panel: HTMLDivElement | undefined = $state();

  $effect.pre(() => {
    if (open) seen = true;
  });

  $effect(() => {
    if (open) void tick().then(() => panel?.focus());
  });
</script>

{#if seen}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="backdrop" class:shut={!open} onclick={onclose}>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="panel" bind:this={panel} role="dialog" tabindex="-1" aria-modal="true" use:modal={open} aria-label="Strategy backtest" onclick={(e) => e.stopPropagation()}>
      <button class="close" aria-label="Close backtest" title={closeTitle} onclick={onclose}>×</button>
      {#await import("./Backtest.svelte") then { default: View }}
        <View {...rest} />
      {/await}
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.35);
  }
  .shut {
    display: none;
  }
  .panel {
    position: relative;
    width: min(1100px, calc(100% - 32px));
    height: calc(100% - 32px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 14px 16px 16px;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
  }
  .panel:focus {
    outline: none;
  }
  .panel > :global(.backtest) {
    border-top: 0;
  }
  .panel > :global(.backtest > .title) {
    padding-right: 28px;
  }
  .close {
    position: absolute;
    top: 12px;
    right: 14px;
    z-index: 1;
    border: 0;
    background: none;
    font-size: 18px;
    line-height: 1;
    color: var(--muted);
    cursor: pointer;
  }
  .close:hover {
    color: var(--text);
  }
</style>
