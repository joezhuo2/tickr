<script lang="ts">
  import { keyTip } from "./lib/ui/keybinds";
  import { dockIn, dockOut, paneIn, sideIn } from "./lib/ui/motion";
  import { web } from "./lib/ui/webTabs.svelte";
  import { changelog } from "./lib/ui/whatsNew.svelte";
  import ChartGrid from "./shell/ChartGrid.svelte";
  import Drawer from "./shell/Drawer.svelte";
  import Footer from "./shell/Footer.svelte";
  import Overlays from "./shell/Overlays.svelte";
  import PanelRail from "./shell/PanelRail.svelte";
  import { createWorkspace } from "./shell/state/workspace.svelte";
  import Toolbar from "./shell/Toolbar.svelte";
  import ToolRail from "./shell/ToolRail.svelte";
  import ViewPanel from "./shell/ViewPanel.svelte";
  import WatchRail from "./shell/WatchRail.svelte";
  import WebPane from "./shell/WebPane.svelte";
  import Left from "./symbol/Left.svelte";

  const app = createWorkspace();
  let leftDrag: { x: number; w: number } | null = null;
  let dockDrag: { x: number; w: number } | null = null;
</script>

<svelte:window onkeydown={app.keys.onKey} />

{#if app.startup.ready}
  <div class="app" class:zen={app.panels.zen}>
    <main>
      {#if app.sides.shown.left}
      <div class="left-wrap" transition:sideIn>
      <Left
        now={app.quote.now}
        width={app.sides.leftWidth}
        symbol={app.practice.exercise?.symbol ?? app.nav.symbol}
        quote={app.quote.current}
        logo={app.practice.exercise ? null : app.info.logo}
        analyst={app.info.analyst}
        staleNote={app.replay.state ? null : app.quote.stale}
        starred={app.watch.symbols.includes(app.practice.exercise?.symbol ?? app.nav.symbol)}
        onanalysts={() => {
          if (!app.replay.state) app.panels.view = "analysts";
        }}
        onstar={() => {
          if (!app.practice.exercise) app.watch.toggleStar();
        }}
        replay={app.replay.header}
        period={app.chart.rangeMove}
      />
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div
        class="left-grip"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize stock overview"
        aria-valuenow={app.sides.leftWidth}
        tabindex="0"
        onpointerdown={(e) => { leftDrag = { x: e.clientX, w: app.sides.leftWidth }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onpointermove={(e) => { if (leftDrag) app.sides.setLeftWidth(leftDrag.w + e.clientX - leftDrag.x); }}
        onpointerup={() => (leftDrag = null)}
        onpointercancel={() => (leftDrag = null)}
        onkeydown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation();
          app.sides.setLeftWidth(app.sides.leftWidth + (e.key === "ArrowRight" ? 24 : -24));
        }}
      ></div>
      </div>
      {/if}
      <ToolRail {app} />
      <section>
        <Toolbar bind:this={app.panels.toolbar} {app} />
          <div class="pane">
            <div class="dock" class:narrow={app.sides.dockBox < 651} class:web={web.state.active != null} bind:clientWidth={app.sides.dockBox}>
              <div class="chart-col">
              {#if web.state.active != null}<WebPane />{/if}
              <ChartGrid {app} />
              </div>
              {#if app.sides.docked}
                <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
                <div
                  class="dock-grip"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize panel"
                  aria-valuenow={app.sides.dockWidth}
                  tabindex="0"
                  in:dockIn
                  out:dockOut
                  onpointerdown={(e) => { dockDrag = { x: e.clientX, w: app.sides.dockWidth }; e.currentTarget.setPointerCapture(e.pointerId); }}
                  onpointermove={(e) => { if (dockDrag) app.sides.setDockWidth(dockDrag.w + dockDrag.x - e.clientX); }}
                  onpointerup={() => (dockDrag = null)}
                  onpointercancel={() => (dockDrag = null)}
                  onkeydown={(e) => {
                    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                    e.preventDefault();
                    e.stopPropagation();
                    app.sides.setDockWidth(app.sides.dockWidth + (e.key === "ArrowLeft" ? 24 : -24));
                  }}
                ></div>
                <div class="dock-panel" style:width="{app.sides.dockWidth}px" in:dockIn out:dockOut>
                  {#key app.panels.view}
                    <div class="pane" in:paneIn={{}}><ViewPanel {app} /></div>
                  {/key}
                </div>
              {/if}
            </div>
            <Drawer {app} />
          </div>
      </section>
      {#if app.sides.shown.watch}
        <WatchRail {app} />
      {/if}
      <PanelRail groups={app.rail.groups} onpick={(id) => app.rail.pick[id]()} />
    </main>
    <Footer
      quote={app.quote.current}
      dataProvider={app.quote.dataProvider}
      error={app.settings.hotkeyError}
      status={app.quote.status}
      quoteLabel={app.quote.label}
      chartLabel={app.quote.chartLabel}
      delayText={app.quote.delayText}
      settingsOn={app.panels.settingsOpen}
      onsettings={() => (app.panels.settingsOpen = !app.panels.settingsOpen)}
      changelogOn={changelog.open}
      onchangelog={() => (changelog.open ? (changelog.open = false) : app.panels.openChangelog())}
      alertsOn={app.panels.alertsOpen}
      alertsTitle={keyTip("Alerts", app.settings.keybinds.alerts)}
      onalerts={app.replay.state || app.practice.exercise ? undefined : () => (app.panels.alertsOpen = !app.panels.alertsOpen)}
      refreshing={app.refresh.busy}
      refreshStatus={app.refresh.status}
      onrefresh={app.refresh.run}
    />
    <Overlays {app} />
  </div>
{/if}

<style>
  .app.zen .left-wrap,
  .app.zen section > :global(.toolbar),
  .app.zen main > :global(.watch-rail),
  .app.zen :global(.rail),
  .app.zen > :global(footer) {
    display: none;
  }
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  main {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  section {
    flex: 1 1 386px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 12px 12px 6px 14px;
  }
  section:has(.dock-panel) {
    flex-basis: 677px;
  }
  .pane {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .dock {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
  }
  .dock:has(.dock-panel) .chart-col > :global(.charts) {
    overflow: hidden;
  }
  .chart-col {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .dock:has(.dock-panel) .chart-col {
    min-width: 360px;
  }
  .dock-grip {
    flex: none;
    width: 7px;
    margin: 0 2px;
    border-left: 1px solid var(--faint);
    cursor: col-resize;
    touch-action: none;
  }
  .left-wrap {
    flex: 0 1000 auto;
    min-width: 180px;
    display: flex;
    min-height: 0;
  }
  .left-wrap > :global(aside) {
    flex-shrink: 1;
    min-width: 0;
  }
  .left-grip {
    flex: none;
    width: 7px;
    margin: 0 -3px 0 -4px;
    position: relative;
    z-index: 1;
    cursor: col-resize;
    touch-action: none;
  }
  .left-grip:hover,
  .left-grip:focus-visible {
    background: linear-gradient(90deg, transparent 3px, var(--accent) 3px 4px, transparent 4px);
    outline: none;
  }
  .dock-grip:hover,
  .dock-grip:focus-visible {
    border-left-color: var(--accent);
    outline: none;
  }
  .dock-panel {
    flex: 0 1 auto;
    max-width: 70%;
    min-width: 280px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0 8px;
  }
  .dock.narrow:has(.dock-panel) .chart-col,
  .dock.narrow .dock-grip {
    display: none;
  }
  .dock.narrow.web:has(.dock-panel) .chart-col {
    display: flex;
  }
  .dock.narrow.web .dock-panel {
    display: none;
  }
  .dock.narrow .dock-panel {
    flex: 1;
    width: auto !important;
    min-width: 0;
    max-width: none;
  }
</style>
