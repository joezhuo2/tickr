<script lang="ts">
  import IntervalPicker from "../chart/IntervalPicker.svelte";
  import Layouts from "../chart/Layouts.svelte";
  import { chartCount, GRIDS, MAX_CHARTS } from "../lib/chart/chartgrid";
  import { CHART_MODES } from "../lib/chart/charttypes";
  import { goBack, goForward } from "../lib/chart/history";
  import { tradeReason } from "../lib/chart/ticks";
  import { changeTypeSettings, typeSettings } from "../lib/chart/typeStore.svelte";
  import { type ChartMode, type ChartScale, RANGES } from "../lib/types";
  import { keyLabel, keyTip } from "../lib/ui/keybinds";
  import { fitCount } from "../lib/ui/overflow";
  import { store } from "../lib/ui/storage";
  import { web } from "../lib/ui/webTabs.svelte";
  import WebTabs from "./WebTabs.svelte";
  import Icon from "../ui/Icon.svelte";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();


  const BAR_ITEMS = ["interval", "type", "scale", "layout"] as const;
  const barWidths: Record<string, number> = {};
  let barWrap: HTMLDivElement | undefined = $state();
  let barFit = $state<number>(BAR_ITEMS.length);
  let moreOpen = $state(false);

  function measureBar() {
    if (!barWrap) return;
    for (const el of barWrap.querySelectorAll<HTMLElement>(".bar-items > [data-bar]")) barWidths[el.dataset.bar!] = el.offsetWidth;
    barFit = fitCount(BAR_ITEMS.map((id) => barWidths[id] ?? 0), barWrap.clientWidth, 30, 9);
  }

  $effect(() => {
    const wrap = barWrap;
    void barFit;
    if (!wrap) return;
    const ro = new ResizeObserver(measureBar);
    ro.observe(wrap);
    for (const el of wrap.querySelectorAll(".bar-items > [data-bar]")) ro.observe(el);
    return () => ro.disconnect();
  });

  $effect(() => {
    if (barFit >= BAR_ITEMS.length) moreOpen = false;
    if (!moreOpen) return;
    const close = (e: PointerEvent) => {
      if (!barWrap?.querySelector(".more")?.contains(e.target as Node)) moreOpen = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  });

  export function showLayouts() {
    if (BAR_ITEMS.indexOf("layout") >= barFit) moreOpen = true;
    app.layout.layoutsView?.show();
  }
</script>

{#snippet barItem(id: string)}
  {#if id === "interval"}
    <IntervalPicker label="Candle interval" value={app.nav.interval} recent={app.nav.recentIntervals} disabled={!!app.practice.exercise} trades={tradeReason(app.nav.symbol, app.quote.dataProvider.has_keys)} onchange={app.nav.changeInterval} />
  {:else if id === "type"}
    <div class="seg" role="group" aria-label="Chart type">
      <select aria-label="Chart type" title={keyTip("Chart type", app.settings.keybinds.chart_mode)} value={app.settings.mode} onchange={(event) => app.settings.setMode(event.currentTarget.value as ChartMode)}>
        {#each CHART_MODES as m}{@const off = m.id === "footprint" ? app.chart.footOff : null}<option value={m.id} disabled={!!off && app.settings.mode !== m.id} title={off ?? undefined}>{m.label}{off ? " (crypto)" : ""}</option>{/each}
      </select>
      {#if app.settings.mode === "range"}
        <input class="type-num" type="number" min="0" step="any" aria-label="Range bar size (0 for ATR)" title="Range size in price, 0 for ATR(14)" value={typeSettings.rangeSize} onchange={(e) => changeTypeSettings((s) => (s.rangeSize = e.currentTarget.valueAsNumber))} />
      {:else if app.settings.mode === "linebreak"}
        <input class="type-num" type="number" min="2" max="5" step="1" aria-label="Line break count" title="Lines to break" value={typeSettings.lineBreak} onchange={(e) => changeTypeSettings((s) => (s.lineBreak = e.currentTarget.valueAsNumber))} />
      {:else if app.settings.mode === "kagi"}
        <input class="type-num" type="number" min="0" step="any" aria-label="Kagi reversal (0 for ATR)" title="Reversal amount, 0 for ATR(14)" value={typeSettings.kagiAmount} onchange={(e) => changeTypeSettings((s) => (s.kagiAmount = e.currentTarget.valueAsNumber))} />
        <select aria-label="Kagi reversal unit" value={typeSettings.kagiPercent ? "percent" : "price"} onchange={(e) => changeTypeSettings((s) => (s.kagiPercent = e.currentTarget.value === "percent"))}>
          <option value="price">Price</option>
          <option value="percent">%</option>
        </select>
      {:else if app.settings.mode === "pointfigure"}
        <input class="type-num" type="number" min="0" step="any" aria-label="Box size (0 for ATR)" title="Box size in price, 0 for ATR(14)" value={typeSettings.pfBox} onchange={(e) => changeTypeSettings((s) => (s.pfBox = e.currentTarget.valueAsNumber))} />
        <input class="type-num" type="number" min="1" max="9" step="1" aria-label="Reversal boxes" title="Boxes to reverse" value={typeSettings.pfReversal} onchange={(e) => changeTypeSettings((s) => (s.pfReversal = e.currentTarget.valueAsNumber))} />
      {/if}
    </div>
  {:else if id === "scale"}
    <div class="seg" role="group" aria-label="Price scale">
      <select aria-label="Price scale" title={keyTip("Price scale", app.settings.keybinds.chart_scale)} value={app.settings.scale} onchange={(e) => app.settings.setScale(e.currentTarget.value as ChartScale)}>
        <option value="linear">Lin</option>
        <option value="log">Log</option>
        <option value="percent">%</option>
        <option value="indexed" title="Indexed to 100 at the first visible candle">100</option>
      </select>
    </div>
  {:else if id === "layout"}
    <div class="bar-group">
      <div class="seg" role="group" aria-label="Chart layout">
        {#each [{ id: "single", title: "One chart" }, { id: "side", title: "Two charts side by side" }, { id: "stacked", title: "Two charts stacked" }] as const as l (l.id)}
          {@const on = app.panels.view === "chart" && (l.id === "single" ? !app.layout.current.split : app.layout.current.split && app.layout.grid.grid === l.id)}
          <button class="icon" class:on aria-pressed={on} title={l.id === "single" ? l.title : keyTip(l.title, app.settings.keybinds.chart_split)} aria-label={l.title} disabled={!!app.practice.exercise} onclick={() => (l.id === "single" ? app.layout.save({ split: false }) : app.layout.chooseGrid(l.id))}><Icon name={l.id} /></button>
        {/each}
        <select class="grid-pick" class:on={app.layout.manyCharts} aria-label="Chart grid" title="Show three to {MAX_CHARTS} charts" disabled={!!app.practice.exercise} value={app.layout.manyCharts ? app.layout.grid.grid : ""} onchange={(e) => { if (e.currentTarget.value) app.layout.chooseGrid(e.currentTarget.value); }}>
          <option value="" disabled>Grid</option>
          {#each [...new Set(GRIDS.map(chartCount))].filter((n) => n > 2) as n (n)}
            <optgroup label="{n} charts">
              {#each GRIDS.filter((g) => chartCount(g) === n) as g (g.id)}
                <option value={g.id} title={g.title}>{g.label}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
        <Layouts bind:this={app.layout.layoutsView} hotkey={app.settings.keybinds.layouts} capture={app.layout.captureSetup} onapply={app.layout.applySetup} disabled={!!app.practice.exercise} />
        <button class="icon" title="Open {app.nav.symbol} in a new window ({keyLabel(app.settings.keybinds.new_window)})" aria-label="Open in new window" disabled={!!app.replay.state || (app.nav.pair && !app.nav.csv)} onclick={app.win.open}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></svg>
        </button>
        <button class="icon" class:on={app.win.linked} aria-pressed={app.win.linked} title="Link the symbol across chart windows" aria-label="Link the symbol across chart windows" onclick={() => { app.win.linked = !app.win.linked; store("tickr.linkSymbol", app.win.linked ? "1" : "0"); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
        </button>
      </div>
      {#if app.layout.current.split}
        <div class="seg" role="group" aria-label="Chart sync">
          <button class:on={app.layout.current.sync_range} aria-pressed={app.layout.current.sync_range} title={keyTip("Pan and zoom the charts together", app.settings.keybinds.chart_sync)} disabled={!!app.practice.exercise} onclick={() => app.layout.save({ sync_range: !app.layout.current.sync_range })}>Sync</button>
        </div>
      {/if}
    </div>
  {/if}
{/snippet}
<div class="toolbar" class:web={web.state.active != null} role="toolbar" tabindex="-1" aria-label="Chart controls">
  <div class="nav">
    <button title="Back (Alt+←)" aria-label="Back (Alt+←)" disabled={!app.nav.history.back.length} onclick={() => app.nav.go(goBack)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <button title="Forward (Alt+→)" aria-label="Forward (Alt+→)" disabled={!app.nav.history.forward.length} onclick={() => app.nav.go(goForward)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
    <span class="spin" style:visibility={(app.panels.view === "news" ? (app.news.scope === "symbol" ? app.news.loading : app.news.feedLoading) : app.panels.view === "market" ? app.market.loading : app.panels.view === "events" ? (app.market.eventsTab === "watchlist" ? app.market.watchCalLoading : app.market.eventsTab === "calendar" ? app.market.eventsLoading || app.market.watchCalLoading : app.market.eventsLoading) : app.panels.view === "options" ? app.info.optionsLoading : app.chart.loading || (app.panels.view === "technicals" && app.analysis.analyzing)) ? "visible" : "hidden"} aria-label="Loading"></span>
  </div>
  <WebTabs symbol={app.practice.exercise?.symbol ?? app.nav.symbol} currency={app.quote.current?.currency ?? null} />
  <div class="bar-fit" bind:this={barWrap}>
    <div class="bar-items">
      {#each BAR_ITEMS.slice(0, barFit) as id (id)}
        <div class="bar-item" data-bar={id}>{@render barItem(id)}</div>
      {/each}
    </div>
    {#if barFit < BAR_ITEMS.length}
      <div class="more">
        <button class="more-btn" class:on={moreOpen} aria-label="More chart controls" title="More chart controls" aria-haspopup="true" aria-expanded={moreOpen} onclick={() => (moreOpen = !moreOpen)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></svg>
        </button>
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div class="more-menu" role="group" aria-label="More chart controls" hidden={!moreOpen} onkeydown={(e) => { if (e.key === "Escape") { e.stopPropagation(); moreOpen = false; } }}>
          {#each BAR_ITEMS.slice(barFit) as id (id)}
            <div class="bar-item">{@render barItem(id)}</div>
          {/each}
        </div>
      </div>
    {/if}
  </div>
  <div class="seg ranges" role="tablist" aria-label="Date range" title={keyTip("Date range", app.settings.keybinds.range)}>
    {#each RANGES as r (r.id)}
      {@const on = !app.practice.exercise && app.nav.range === r.id}
      <button role="tab" aria-selected={on} class:on disabled={!!app.practice.exercise} onclick={() => app.nav.setRange(r.id)}>
        {r.label}
      </button>
    {/each}
  </div>
  <button class="foot-btn" class:on={app.panels.gotoOpen} title="Go to date" aria-label="Go to date" aria-pressed={app.panels.gotoOpen} disabled={!app.chart.main} onclick={() => (app.panels.gotoOpen = !app.panels.gotoOpen)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
  </button>
</div>

<style>
  .foot-btn {
    flex: none;
    width: 26px;
    height: 26px;
    padding: 5px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .foot-btn:hover:not(:disabled),
  .foot-btn.on {
    background: var(--surface);
    color: var(--text);
  }
  .foot-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .foot-btn svg,
  .more-btn svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
    padding: 3px 5px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--surface);
  }
  .toolbar .seg {
    border: 0;
    background: none;
    padding: 0;
    gap: 1px;
    align-items: center;
  }
  .toolbar :global(select:not([multiple])) {
    height: 26px;
    field-sizing: content;
    border-color: transparent;
    background-color: transparent;
    font-size: 12px;
    transition: background-color var(--motion-fast) var(--ease-out);
  }
  .toolbar :global(select:not([multiple]):hover:not(:disabled)),
  .toolbar :global(select[data-open]) {
    background-color: var(--bg);
  }
  .toolbar .seg button {
    height: 26px;
    padding: 0 9px;
    font-size: 12px;
  }
  .toolbar .ranges button {
    padding: 0 7px;
  }
  .toolbar .seg button.icon {
    padding: 0 6px;
  }
  .toolbar .seg button:hover:not(:disabled):not(.on) {
    color: var(--text);
  }
  .toolbar .nav button,
  .toolbar .more-btn {
    width: 26px;
    height: 26px;
    padding: 5px;
    border: 0;
    background: none;
  }
  .toolbar .nav button:hover:not(:disabled),
  .toolbar .more-btn:hover,
  .toolbar .more-btn.on,
  .toolbar .foot-btn:hover:not(:disabled),
  .toolbar .foot-btn.on {
    background: var(--bg);
    color: var(--text);
  }
  .toolbar .type-num {
    height: 22px;
    margin-left: 2px;
  }
  .toolbar .bar-items > .bar-item + .bar-item::before {
    content: "";
    position: absolute;
    left: -5px;
    top: 6px;
    bottom: 6px;
    width: 1px;
    background: var(--faint);
  }
  .toolbar.web :is(.bar-fit, .ranges, .foot-btn) {
    display: none;
  }
  .bar-fit {
    flex: 1;
    min-width: 26px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .bar-items,
  .bar-group {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .bar-item {
    position: relative;
    flex: none;
    display: flex;
  }
  .more {
    position: relative;
    flex: none;
  }
  .more-btn {
    width: 24px;
    height: 24px;
    padding: 3px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--muted);
    cursor: pointer;
  }
  .more-btn:hover,
  .more-btn.on {
    color: var(--text);
  }
  .more-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    padding: 8px;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .more-menu[hidden] {
    display: none;
  }
  .nav {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .nav button {
    width: 24px;
    height: 24px;
    padding: 3px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .nav button:hover:not(:disabled) {
    background: var(--surface);
    color: var(--text);
  }
  .nav button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .nav svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .seg {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .type-num {
    width: 56px;
    border: 0;
    background: none;
    color: var(--text);
  }
  .seg button {
    border: 0;
    background: none;
    padding: 3px 10px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
    transition:
      background-color var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out),
      box-shadow var(--motion-fast) var(--ease-out);
  }
  .seg button.icon {
    display: flex;
    align-items: center;
    padding: 3px 6px;
  }
  .seg button.icon svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .seg button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .grid-pick {
    border: 0;
    background: none;
    color: var(--muted);
    border-radius: 5px;
    font-size: 12px;
  }
  .grid-pick.on {
    background: var(--bg);
    color: var(--text);
  }
  .ranges {
    flex: 0 1 auto;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .ranges button {
    padding: 3px 8px;
    font-weight: 600;
    font-size: 12px;
  }
  .spin {
    width: 12px;
    height: 12px;
    margin-left: 8px;
    border: 2px solid var(--faint);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation-duration: 2.4s;
    }
  }
</style>
