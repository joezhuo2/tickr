<script lang="ts">
  import ChartView from "../chart/Chart.svelte";
  import ChartSkeleton from "../chart/ChartSkeleton.svelte";
  import ExtraChart from "../chart/ExtraChart.svelte";
  import * as Replay from "../lib/paper/replay";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();
</script>

<div class="charts" class:stacked={app.layout.showSecond && app.layout.grid.grid === "stacked"} class:grid={!!app.layout.gridStyle} style={app.layout.gridStyle}>
  {#if app.chart.main}
    <ChartView
      bind:this={app.panels.chartView}
      keybinds={app.settings.keybinds}
      redrawKey={app.settings.displayKey}
      chart={app.replay.state ? app.replay.chart : app.chart.live}
      staleNote={app.replay.state ? null : app.quote.chartStale}
      mode={app.settings.mode}
      scale={app.settings.scale}
      shadeSessions={app.settings.shadeSessions}
      timeZone={app.settings.timeZone}
      drawings={app.replay.state ? app.drawings.temp : app.drawings.saved}
      drawingBusy={app.drawings.busy}
      saveDrawings={app.replay.state ? app.drawings.saveTemp : app.drawings.save}
      analysis={app.analysis.onChart}
      overlays={app.analysis.overlays}
      earnings={app.markers.earnings}
      ratings={app.markers.ratings}
      news={app.markers.news}
      linkedTime={(app.layout.showSecond && app.layout.syncHover && app.layout.syncHover.source !== "main" ? app.layout.syncHover.t : null) ?? app.win.hover}
      onhovertime={(t) => { if (app.layout.showSecond) app.layout.hoverFrom("main", t); app.win.sendHover(t); }}
      linkedWindow={app.layout.showSecond && app.layout.current.sync_range && app.layout.syncWindow && app.layout.syncWindow.source !== "main" ? app.layout.syncWindow.w : null}
      onwindow={app.layout.showSecond && app.layout.current.sync_range ? (w) => (app.layout.syncWindow = { source: "main", w }) : undefined}
      replay={!!app.replay.state}
      fills={app.markers.fills}
      highlight={app.practice.quizHighlight ?? app.analysis.patternFocus}
      chartPatterns={app.analysis.patterns}
      lower={app.chart.deltaLowerOn ? app.chart.deltaLower?.bars : null}
      quote={app.replay.state ? null : app.quote.current}
      orderLines={app.paper.lines}
      onmoveorder={app.paper.move}
      fundamentals={app.markers.fundamentals}
      earningsDates={app.practice.exercise ? [] : Replay.known(app.info.earnings?.history ?? [], (e) => e.reported, app.replay.cutoff).map((e) => e.reported)}
      onpriceaction={app.replay.state ? undefined : app.paper.priceAction}
      onolder={() => void app.chart.loadOlder()}
      loadTo={app.replay.state ? undefined : app.chart.gotoOlder}
      loadingOlder={app.chart.olderBusy}
      bind:compareOpen={app.panels.compareOpen}
      bind:gotoOpen={app.panels.gotoOpen}
      barControls={!app.panels.zen}
    />
  {:else if app.chart.error}
    <div class="msg">
      {app.chart.error}
      <button class="btn" onclick={() => app.chart.load(true)}>Retry</button>
    </div>
  {:else}
    <ChartSkeleton />
  {/if}
  {#each app.layout.shownPanes as pane, i (i)}
    <ExtraChart
      bind:this={app.layout.extraViews[i]}
      layout={pane}
      index={i}
      mainSymbol={app.nav.symbol}
      mainRange={app.nav.range}
      mainInterval={app.nav.interval}
      extended={app.settings.extended}
      refreshMode={app.settings.refreshMode}
      recent={app.nav.recent}
      recentIntervals={app.nav.recentIntervals}
      redrawKey={app.settings.displayKey}
      mode={app.settings.mode}
      scale={app.settings.scale}
      shadeSessions={app.settings.shadeSessions}
      timeZone={app.settings.timeZone}
      drawings={app.replay.state ? app.drawings.temp : app.drawings.saved}
      drawingBusy={app.drawings.busy}
      saveDrawings={app.replay.state ? app.drawings.saveTemp : app.drawings.save}
      replayAt={app.replay.state ? app.replay.cutoff : null}
      finer={app.replay.chart?.candles ?? []}
      linkedTime={app.layout.syncHover && app.layout.syncHover.source !== i ? app.layout.syncHover.t : null}
      onhovertime={(t) => app.layout.hoverFrom(i, t)}
      linkedWindow={app.layout.current.sync_range && app.layout.syncWindow && app.layout.syncWindow.source !== i ? app.layout.syncWindow.w : null}
      onwindow={app.layout.current.sync_range ? (w) => (app.layout.syncWindow = { source: i, w }) : undefined}
      onlayout={(patch) => app.layout.savePane(i, patch)}
    />
  {/each}
</div>

<style>
  .charts {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    gap: 10px;
  }
  .charts.stacked {
    flex-direction: column;
  }
  .charts.grid {
    display: grid;
  }
  .charts.grid > :global(:first-child) {
    grid-row: span var(--main-rows);
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
</style>
