<script lang="ts">
  import { compare } from "../lib/chart/compareStore.svelte";
  import { keyLabel, keyTip } from "../lib/ui/keybinds";
  import { railKey } from "../lib/ui/rail";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();
</script>

<div class="rail rail-left" role="toolbar" tabindex="-1" aria-label="Chart tools" aria-orientation="vertical" onkeydown={railKey}>
  <div class="rail-group">
    <button title="{app.sides.shown.left ? "Hide" : "Show"} stock overview ({keyLabel(app.settings.keybinds.side_panel)})" aria-label="Stock overview" aria-pressed={app.sides.shown.left} onclick={app.sides.toggleLeft}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M10 5v14" /></svg>
    </button>
  </div>
  <div class="rail-group" role="group" aria-label="Compare and sessions">
    <button class:on={app.panels.compareOpen || compare.symbols.length > 0} aria-label="Compare with other symbols" aria-pressed={app.panels.compareOpen || compare.symbols.length > 0} title="Compare with other symbols" disabled={!!app.practice.exercise || !app.chart.main} onclick={() => (app.panels.compareOpen = !app.panels.compareOpen)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l5-6 4 3 8-9M3 21l6-4 5 2 6-5" /></svg>
    </button>
    {#if app.nav.range === "1d"}
      <button class:on={app.settings.extended} aria-pressed={app.settings.extended} aria-label="Extended hours" title={keyTip("Show pre-market and after-hours candles", app.settings.keybinds.extended_hours)} disabled={!!app.practice.exercise} onclick={() => app.settings.saveExtended(!app.settings.extended)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
      </button>
      <button class:on={app.settings.overnight} aria-pressed={app.settings.overnight} aria-label="Overnight" title={app.quote.dataProvider.has_keys ? "Overnight: show 8 pm to 4 am ET candles from Alpaca (with extended hours, US stocks)" : "Overnight: needs Alpaca keys (Settings)"} disabled={!!app.practice.exercise} onclick={() => app.settings.saveOvernight(!app.settings.overnight)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M6 14l2-2M12 11V8M18 14l-2-2M8 18a4 4 0 0 1 8 0" /></svg>
      </button>
    {/if}
  </div>
  {#if app.panels.chartView && !app.panels.zen}{@render app.panels.chartView.railTools()}{/if}
</div>
