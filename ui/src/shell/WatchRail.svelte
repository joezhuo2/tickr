<script lang="ts">
  import { keyTip } from "../lib/ui/keybinds";
  import { sideIn } from "../lib/ui/motion";
  import Watchlist from "../watchlist/Watchlist.svelte";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();
</script>

<aside class="watch-rail" aria-label="Watchlist" transition:sideIn>
  <header>
    <h2>Watchlist</h2>
    <button class="close" aria-label="Hide watchlist" title={keyTip("Hide watchlist", app.settings.keybinds.toggle_watchlist)} onclick={() => app.sides.setWatchRail(false)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
  </header>
  <Watchlist bind:this={app.panels.watchlistView} refreshMode={app.settings.refreshMode} symbols={app.watch.symbols} groups={app.watch.groups} current={app.nav.symbol} sort={app.watch.sort} view={app.watch.view} columns={app.watch.columns} screens={app.watch.screens} screenColumns={app.watch.screenColumns} bind:tab={app.watch.groupTab} onopen={(s) => { if (s !== app.nav.symbol) void app.nav.open(s); }} onstar={app.watch.toggle} onwatchlist={app.watch.save} ongroups={app.watch.saveGroups} onsort={app.watch.saveSort} onview={app.watch.saveView} oncolumns={app.watch.saveColumns} onsavescreen={app.watch.saveScreen} ondeletescreen={app.watch.deleteScreen} onscreencolumns={app.watch.saveScreenColumns} />
</aside>

<style>
  .watch-rail header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .watch-rail h2 {
    margin: 0;
    font-size: 13px;
  }
  .watch-rail .close {
    border: 0;
    background: none;
    font-size: 18px;
    line-height: 1;
    color: var(--muted);
    cursor: pointer;
  }
  .watch-rail .close:hover {
    color: var(--text);
  }
  .watch-rail .close svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .watch-rail {
    flex: 0 1000 auto;
    width: 250px;
    min-width: 200px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 12px 10px 6px;
    border-left: 1px solid var(--faint);
    overflow: hidden;
  }
  .watch-rail .close {
    width: 22px;
    height: 22px;
    padding: 4px;
  }
  aside.watch-rail :global(.grid) {
    grid-template-columns: minmax(0, 1fr);
    --row-h: 92px;
  }
  aside.watch-rail :global(.sort) {
    flex-wrap: wrap;
  }
</style>
