<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { direction, num, signed, volume } from "../lib/format";
  import { priceDigits } from "../lib/instrument";
  import { untrack } from "svelte";
  import { tileDetail } from "../lib/market/heatmap";
  import {
    COLOR_BY,
    DEFAULT_HEAT_PREFS,
    HEAT_INDEXES,
    HEAT_PREFS_KEY,
    SIZE_BY,
    cleanHeatPrefs,
    legendStops,
    metricOf,
    needsPerf,
    sizeWeights,
    tileColor,
    type HeatColorBy,
    type HeatPrefs,
    type HeatSizeBy,
    type HeatUniverse,
  } from "../lib/market/heatmapMetrics";
  import { MAX_SAVED, MAX_SYMBOLS, cleanHeatDraft, decodeHeatCode, encodeHeatCode, heatListText, parseHeatList, perfFromCandles, quoteRows, watchlistText, type HeatDraft } from "../lib/market/customHeatmap";
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { ETF_UNIVERSE } from "../lib/market/etfUniverse";
  import { deleteHeatmap, heatmaps, saveHeatmap } from "../lib/market/heatmapStore.svelte";
  import { saveHeatmapImage } from "../lib/market/heatmapImage";
  import { fetchChart } from "../lib/chart/chartFetch";
  import { HOTLISTS, hotlist, hotlistFailed, type HotlistId } from "../lib/market/hotlists";
  import { layoutMarket, SECTOR_HEAD, sectorNames } from "../lib/market/marketmap";
  import type { Group, HeatQuote, Market, Mover, ScreenFundamentals, WatchQuote } from "../lib/types";
  import Correlation from "./Correlation.svelte";
  import Macro from "./Macro.svelte";
  import MarketBreadth from "./MarketBreadth.svelte";

  let {
    market,
    error,
    onretry,
    onopen,
    symbols,
    groups = [],
  }: {
    market: Market | undefined;
    error: string | null;
    onretry: () => void;
    onopen: (symbol: string) => void;
    symbols: string[];
    groups?: Group[];
  } = $props();

  const sections = $derived(
    market
      ? [
          { title: "Indices", rows: market.indices, symbols: false, failed: market.failed?.includes("indices") },
          { title: "Rates, commodities, FX & crypto", rows: market.macros, symbols: false, failed: market.failed?.includes("macros") },
          { title: "Sectors", rows: market.sectors, symbols: true, failed: market.failed?.includes("sectors") },
        ]
      : [],
  );

  let list = $state<HotlistId>("gainers");
  const hot = $derived(market ? hotlist(market, list) : []);
  const hotFailed = $derived(!!market && hotlistFailed(market, list));

  let mode = $state<"overview" | "heatmap" | "correlation" | "macro">("overview");
  let heat = $state<HeatPrefs>(storedHeat());
  let rows = $state.raw<HeatQuote[] | undefined>(undefined);
  let rowsKey = "";
  let mapError = $state<string | null>(null);
  let sector = $state<string | null>(null);
  let mapW = $state(0);
  let mapH = $state(0);
  let mapEl = $state<HTMLElement>();
  const DRAFT_KEY = "tickr.heatmapDraft";
  const kept = readDraft(DRAFT_KEY);
  let editing = $state<HeatDraft | null>(cleanHeatDraft(kept, heatmaps.list.map((h) => h.id)));
  let editError = $state<string | null>(null);
  let importText = $state(typeof kept.code === "string" ? kept.code : "");
  keepDraft(DRAFT_KEY, () => (editing ? { ...editing, code: importText } : null));
  let copied = $state(false);
  const custom = $derived(heatmaps.list.find((h) => `custom:${h.id}` === heat.index));
  const customKey = $derived(custom ? JSON.stringify(custom.entries) : "");
  const customWeights = $derived(new Map((custom?.entries ?? []).map((e) => [e.symbol, e.weight || 1])));
  const sizeOptions = $derived(SIZE_BY.filter((s) => (s.id !== "custom" || custom) && (s.id !== "market_cap" || heat.index !== "etf")));
  const sizeBy = $derived<HeatSizeBy>(sizeOptions.some((s) => s.id === heat.size) ? heat.size : heat.index === "etf" ? "dollar_volume" : "market_cap");
  const perf = $derived(needsPerf({ size: sizeBy, color: heat.color }));
  const withCap = $derived(!!custom && sizeBy === "market_cap");
  const weights = $derived(rows ? sizeWeights(rows, sizeBy, customWeights) : new Map<string, number>());
  const weightOf = $derived((r: HeatQuote) => weights.get(r.symbol) ?? 0);
  const maxVolume = $derived(Math.max(0, ...(rows ?? []).map((r) => r.volume ?? 0)));
  const names = $derived(rows ? sectorNames(rows, weightOf) : []);
  const blocks = $derived(rows ? layoutMarket(rows, sector, mapW, mapH, weightOf) : []);
  const bySymbol = $derived(new Map((rows ?? []).map((r) => [r.symbol, r])));
  const colorLabel = $derived(COLOR_BY.find((c) => c.id === heat.color)?.label ?? "");
  const sizeLabel = $derived(SIZE_BY.find((s) => s.id === sizeBy)?.label ?? "");
  const universeLabel = $derived(custom?.name ?? HEAT_INDEXES.find((x) => x.id === heat.index)?.label ?? "");
  const total = $derived(heat.index === "etf" ? ETF_UNIVERSE.length : custom ? custom.entries.length : (rows?.length ?? 0));
  const shown = $derived((rows ?? []).filter((r) => weightOf(r) > 0).length);
  const parsed = $derived(editing ? parseHeatList(editing.text) : []);

  function storedHeat(): HeatPrefs {
    try {
      const p = cleanHeatPrefs(JSON.parse(localStorage.getItem(HEAT_PREFS_KEY) ?? "null"));
      return p.index.startsWith("custom:") && !heatmaps.list.some((h) => `custom:${h.id}` === p.index) ? { ...p, index: "sp500" } : p;
    } catch {
      return { ...DEFAULT_HEAT_PREFS };
    }
  }

  function setHeat(patch: Partial<HeatPrefs>) {
    if (patch.index && patch.index !== heat.index) {
      rows = undefined;
      sector = null;
    } else if (custom && (patch.size || patch.color)) {
      saveHeatmap({ ...custom, size: patch.size ?? custom.size, color: patch.color ?? custom.color }, custom.id);
    }
    heat = { ...heat, ...patch };
    try {
      localStorage.setItem(HEAT_PREFS_KEY, JSON.stringify(heat));
    } catch {
      /* storage unavailable */
    }
  }

  async function loadCaps(symbols: string[]): Promise<Map<string, number>> {
    const lists = await Promise.all([undefined, "russell1000"].map((universe) => invoke<ScreenFundamentals[]>("get_screener_fundamentals", { symbols, universe }).catch(() => [])));
    return new Map(lists.flat().flatMap((f) => (f.market_cap ? [[f.symbol, f.market_cap] as const] : [])));
  }

  async function symbolRows(entries: { symbol: string; group: string; name?: string }[], withPerf: boolean, cap: boolean): Promise<HeatQuote[]> {
    const symbols = entries.map((e) => e.symbol);
    const [quotes, caps] = await Promise.all([invoke<WatchQuote[]>("get_watch_quotes", { symbols }), cap ? loadCaps(symbols) : new Map<string, number>()]);
    const out = quoteRows(quotes, entries, caps);
    if (!withPerf) return out;
    const queue = [...out];
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (queue.length) {
          const r = queue.shift()!;
          try {
            Object.assign(r, perfFromCandles((await fetchChart(r.symbol, { range: "3mo", interval: "1d", extended: false, secondary: true })).candles));
          } catch {
            /* no history */
          }
        }
      }),
    );
    return out;
  }

  async function loadMap() {
    const index = heat.index;
    const def = custom;
    if (index.startsWith("custom:") && !def) return setHeat({ index: "sp500" });
    const withPerf = perf;
    const cap = withCap;
    const k = `${index}:${withPerf}:${cap}:${customKey}`;
    rowsKey = k;
    mapError = null;
    try {
      const got =
        index === "etf"
          ? await symbolRows(ETF_UNIVERSE.map((e) => ({ symbol: e.symbol, group: e.category, name: e.name })), withPerf, false)
          : def
            ? await symbolRows(def.entries, withPerf, cap)
            : await invoke<HeatQuote[]>("get_heatmap", { index, perf: withPerf });
      if (rowsKey !== k) return;
      rows = got;
      mapError = null;
    } catch (e) {
      if (rowsKey === k) mapError = String(e);
    }
  }

  $effect(() => {
    heat.index;
    perf;
    withCap;
    customKey;
    if (mode === "heatmap" && market) untrack(loadMap);
  });

  function pickCustom(id: string) {
    const h = heatmaps.list.find((x) => x.id === id);
    if (h) setHeat({ index: `custom:${h.id}` as HeatUniverse, size: h.size, color: h.color });
  }

  function newHeatmap() {
    editing = { name: "My heatmap", text: watchlistText(symbols, groups, null) };
    editError = null;
  }

  function editHeatmap() {
    if (custom) editing = { id: custom.id, name: custom.name, text: heatListText(custom.entries) };
    editError = null;
  }

  function fillFrom(v: string) {
    if (editing) editing.text = watchlistText(symbols, groups, v === "*" ? null : v);
  }

  function importCode() {
    if (!editing) return;
    try {
      const d = decodeHeatCode(importText);
      editing = { id: editing.id, name: d.name, text: heatListText(d.entries), size: d.size, color: d.color };
      importText = "";
      editError = null;
    } catch (e) {
      editError = e instanceof Error ? e.message : String(e);
    }
  }

  function saveEdit() {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name || !parsed.length) {
      editError = "Give it a name and at least one valid symbol.";
      return;
    }
    const prev = heatmaps.list.find((h) => h.id === editing?.id);
    const weighted = parsed.some((e) => e.weight);
    const base = editing.size ?? prev?.size ?? (weighted ? "custom" : "market_cap");
    const size = base === "custom" && !weighted ? "market_cap" : base;
    const color = editing.color ?? prev?.color ?? heat.color;
    const id = saveHeatmap({ name, entries: parsed, size, color }, editing.id);
    if (!id) {
      editError = `You can keep up to ${MAX_SAVED} heatmaps; delete one first.`;
      return;
    }
    editing = null;
    setHeat({ index: `custom:${id}` as HeatUniverse, size, color });
  }

  function removeHeatmap() {
    const id = editing?.id;
    if (!id) return;
    deleteHeatmap(id);
    editing = null;
    if (heat.index === `custom:${id}`) setHeat({ index: "sp500" });
  }

  function copyCode() {
    if (!custom) return;
    navigator.clipboard.writeText(encodeHeatCode(custom)).then(() => {
      copied = true;
      setTimeout(() => (copied = false), 1200);
    }, console.warn);
  }

  function shareImage() {
    if (!mapEl) return;
    const sub = `${new Date().toLocaleString()} · Size: ${sizeLabel} · Color: ${colorLabel}${sector ? ` · ${sector}` : ""}`;
    saveHeatmapImage(mapEl, `${universeLabel} heatmap`, sub, legendStops(heat.color)).catch(console.warn);
  }

  function metricText(r: HeatQuote): string {
    const v = metricOf(r, heat.color);
    if (heat.color === "volume") return v == null ? "—" : volume(v);
    return v == null ? "—" : `${signed(v)}%`;
  }

  function tip(symbol: string): string {
    const r = bySymbol.get(symbol);
    if (!r) return symbol;
    const extra = heat.color === "change" ? "" : `, ${colorLabel} ${metricText(r)}`;
    const size = r.market_cap > 0 ? `, market cap $${volume(r.market_cap)}` : r.volume ? `, dollar volume $${volume(r.volume * r.price)}` : "";
    return `${r.name} (${r.symbol}): ${num(r.price, priceDigits(r.symbol, r.price))} (${signed(r.change_pct)}%)${size}${extra}`;
  }
</script>

{#snippet partFailed(what: string)}
  <div class="note err" role="alert">Could not load {what} <button class="btn" onclick={onretry}>Retry</button></div>
{/snippet}

{#snippet row(m: Mover, showSymbol: boolean, px?: string | null, hotPct?: number | null)}
  {@const pct = hotPct === undefined ? m.change_pct : hotPct}
  <button class="row" title={`${m.name} (${m.symbol})`} onclick={() => onopen(m.symbol)}>
    <span class="name">{#if showSymbol}<b>{m.symbol}</b>{" "}{/if}{m.name}</span>
    <span class="px">{px ?? (m.price == null ? "—" : num(m.price, priceDigits(m.symbol, m.price)))}</span>
    <span class="pct {direction(pct)}">{pct == null ? "—" : `${signed(pct)}%`}</span>
  </button>
{/snippet}

{#if market === undefined && error}
  <div class="msg">
    Could not load the market: {error}
    <button class="btn" onclick={onretry}>Retry</button>
  </div>
{:else if market === undefined}
  <div class="grid" aria-busy="true" aria-label="Loading market">
    {#each [0, 1, 2, 3] as i (i)}
      <section>
        <span class="sk" style="width: 90px; height: 12px"></span>
        {#each [0, 1, 2, 3, 4] as j (j)}
          <span class="sk" style="width: 100%; height: 12px; margin-top: 10px"></span>
        {/each}
      </section>
    {/each}
  </div>
{:else}
  <div class="seg top" role="group" aria-label="Market view">
    <button class:on={mode === "overview"} aria-pressed={mode === "overview"} onclick={() => (mode = "overview")}>Overview</button>
    <button class:on={mode === "heatmap"} aria-pressed={mode === "heatmap"} onclick={() => (mode = "heatmap")}>Heatmap</button>
    <button class:on={mode === "correlation"} aria-pressed={mode === "correlation"} onclick={() => (mode = "correlation")}>Correlation</button>
    <button class:on={mode === "macro"} aria-pressed={mode === "macro"} onclick={() => (mode = "macro")}>Macro</button>
  </div>
{#if mode === "correlation"}
  <Correlation {symbols} {onopen} />
{:else if mode === "macro"}
  <Macro {onopen} />
{:else if mode === "heatmap"}
  <div class="mapwrap">
    <div class="controls">
      <div class="seg" role="group" aria-label="Universe">
        {#each HEAT_INDEXES as x (x.id)}
          <button class:on={heat.index === x.id} aria-pressed={heat.index === x.id} onclick={() => setHeat({ index: x.id })}>{x.label}</button>
        {/each}
      </div>
      {#if heatmaps.list.length}
        <label class="pick">
          Custom
          <select aria-label="Custom heatmap" value={custom?.id ?? ""} onchange={(e) => pickCustom(e.currentTarget.value)}>
            <option value="" disabled>Choose…</option>
            {#each heatmaps.list as h (h.id)}<option value={h.id}>{h.name}</option>{/each}
          </select>
        </label>
      {/if}
      <label class="pick">
        Size
        <select aria-label="Tile size" value={sizeBy} onchange={(e) => setHeat({ size: e.currentTarget.value as HeatSizeBy })}>
          {#each sizeOptions as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
        </select>
      </label>
      <label class="pick">
        Color
        <select aria-label="Tile color" value={heat.color} onchange={(e) => setHeat({ color: e.currentTarget.value as HeatColorBy })}>
          {#each COLOR_BY as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
        </select>
      </label>
      <div class="btn-group">
        <button class="btn icon" title="New heatmap from your own symbols or a code" aria-label="New heatmap" onclick={newHeatmap}><Icon name="plus" /></button>
        {#if custom}
          <button class="btn icon" title="Rename, edit or delete this heatmap" aria-label="Edit heatmap" onclick={editHeatmap}><Icon name="edit" /></button>
          <button class="btn icon" title={copied ? "Copied" : "Copy a share code for this heatmap"} aria-label={copied ? "Copied" : "Copy share code"} onclick={copyCode}><Icon name={copied ? "check" : "copy"} /></button>
        {/if}
        <button class="btn icon" title="Save the heatmap as a PNG image" aria-label="Save heatmap image" disabled={!rows} onclick={shareImage}><Icon name="download" /></button>
      </div>
    </div>
    {#if editing}
      <div class="editor" role="group" aria-label="Custom heatmap editor">
        <div class="controls">
          <label class="pick">Name <input class="field" maxlength="60" bind:value={editing.name} /></label>
          <label class="pick">
            Fill from
            <select
              aria-label="Fill from watchlist"
              value=""
              onchange={(e) => {
                fillFrom(e.currentTarget.value);
                e.currentTarget.value = "";
              }}
            >
              <option value="" disabled>Choose…</option>
              <option value="*">Whole watchlist</option>
              {#each groups as g (g.name)}<option value={g.name}>Group: {g.name}</option>{/each}
            </select>
          </label>
          <span class="note">{parsed.length}{parsed.length >= MAX_SYMBOLS ? " (limit)" : ""} symbols</span>
        </div>
        <textarea
          aria-label="Symbols"
          rows="4"
          spellcheck="false"
          bind:value={editing.text}
          placeholder={"AAPL, MSFT, NVDA\nTech: AMD, INTC\nXOM:Energy\nAAPL=3 sets a custom weight"}
        ></textarea>
        <div class="controls">
          <input class="field code" aria-label="Heatmap code" placeholder="Paste a tickrhm1: code" bind:value={importText} />
          <button class="btn" disabled={!importText.trim()} onclick={importCode}>Import code</button>
          <span class="spacer"></span>
          {#if editing.id}<button class="btn danger" onclick={removeHeatmap}>Delete</button>{/if}
          <button class="btn" onclick={() => (editing = null)}>Cancel</button>
          <button class="btn primary" onclick={saveEdit}>Save</button>
        </div>
        {#if editError}<div class="note err" role="alert">{editError}</div>{/if}
      </div>
    {/if}
    <div class="seg" role="group" aria-label="Sector">
      <button class:on={sector === null} aria-pressed={sector === null} onclick={() => (sector = null)}>All</button>
      {#each names as n (n)}
        <button class:on={sector === n} aria-pressed={sector === n} onclick={() => (sector = n)}>{n}</button>
      {/each}
    </div>
    {#if rows === undefined && mapError}
      <div class="msg">
        Could not load the heatmap: {mapError}
        <button class="btn" onclick={loadMap}>Retry</button>
      </div>
    {:else if rows === undefined}
      <div class="sk mapsk" aria-busy="true" aria-label="Loading heatmap"></div>
    {:else}
      {#if mapError}
        <div class="note err" role="alert">Could not refresh the heatmap: {mapError} <button class="btn" onclick={loadMap}>Retry</button></div>
      {/if}
      {#if shown < total}
        <div class="note">{total - shown} of {total} symbols not shown: no quote or no {sizeLabel.toLowerCase()} data.</div>
      {/if}
      <div class="map" bind:this={mapEl} bind:clientWidth={mapW} bind:clientHeight={mapH}>
        {#each blocks as b (b.name)}
          <div class="block" style="left: {b.x}px; top: {b.y}px; width: {b.w}px; height: {b.h}px">
            <span class="blabel">{b.name}</span>
            <div class="inner" style="top: {SECTOR_HEAD}px">
              {#each b.tiles as t (t.id)}
                {@const d = tileDetail(t.w, t.h)}
                {@const q = bySymbol.get(t.id)}
                <button
                  class="tile"
                  style="left: {t.x}px; top: {t.y}px; width: {t.w}px; height: {t.h}px; background: {tileColor(q, heat.color, maxVolume)}"
                  title={tip(t.id)}
                  aria-label={tip(t.id)}
                  onclick={() => onopen(t.id)}
                >
                  {#if d !== "none"}<span class="tsym" class:big={d === "full"}>{t.id}</span>{/if}
                  {#if d === "full"}<span class="tchg">{q ? metricText(q) : "—"}</span>{/if}
                </button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{:else}
  <div class="grid">
    {#each sections as s (s.title)}
      {#if s.rows.length || s.failed}
        <section>
          <h2>{s.title}</h2>
          {#if s.failed}{@render partFailed("this section")}{/if}
          {#each s.rows as m (m.symbol)}
            {@render row(m, s.symbols)}
          {/each}
        </section>
      {/if}
    {/each}
    <MarketBreadth />
    <section class="hot">
      <div class="seg" role="group" aria-label="Hotlist">
        {#each HOTLISTS as h (h.id)}
          <button class:on={list === h.id} aria-pressed={list === h.id} onclick={() => (list = h.id)}>{h.label}</button>
        {/each}
      </div>
      {#if hotFailed}{@render partFailed(hot.length ? "the full list" : "this list")}{/if}
      <div class="scroll">
        {#each hot as r (r.mover.symbol)}
          {@render row(r.mover, true, r.px, r.pct)}
        {:else}
          {#if !hotFailed}<div class="empty">Nothing matches right now.</div>{/if}
        {/each}
      </div>
    </section>
  </div>
{/if}
{/if}

<style>
  .top {
    margin: 10px 0 0 4px;
  }
  .mapwrap {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px 4px;
  }
  .mapsk {
    flex: 1;
    min-height: 0;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .pick {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
    font-size: 12px;
  }
  .pick select {
    padding: 2px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
  .editor {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--faint);
    border-radius: 7px;
    background: var(--surface);
  }
  .field,
  .editor textarea {
    padding: 3px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
  .editor textarea {
    resize: vertical;
    font-family: var(--mono, monospace);
  }
  .field.code {
    flex: 1;
    min-width: 160px;
  }
  .spacer {
    flex: 1;
  }
  .note {
    color: var(--muted);
    font-size: 12px;
  }
  .note.err {
    color: var(--down);
  }
  .map {
    flex: 1;
    min-height: 120px;
    position: relative;
    overflow: hidden;
    border-radius: 6px;
  }
  .block {
    position: absolute;
    overflow: hidden;
  }
  .blabel {
    display: block;
    height: 18px;
    padding: 0 3px;
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .inner {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
  }
  .tile {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    padding: 2px;
    border: 1px solid var(--bg);
    border-radius: 4px;
    color: var(--text);
    cursor: pointer;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    transition: filter var(--motion-fast) var(--ease-out);
  }
  .tile:hover,
  .tile:focus-visible {
    filter: brightness(1.08) saturate(1.1);
    z-index: 1;
  }
  .tsym {
    max-width: 100%;
    font-weight: 750;
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tsym.big {
    font-size: 14px;
  }
  .tchg {
    max-width: 100%;
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    align-content: start;
    gap: 18px 28px;
    padding: 14px 10px 8px 4px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  section {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .hot {
    grid-column: 1 / -1;
    gap: 8px;
  }
  .scroll {
    max-height: 420px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .empty {
    padding: 8px 0;
    color: var(--muted);
    font-size: 12px;
  }
  .seg {
    display: flex;
    flex-wrap: wrap;
    align-self: flex-start;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .seg button {
    border: 0;
    background: none;
    padding: 3px 10px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  h2 {
    margin: 0 0 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto 64px;
    gap: 10px;
    align-items: baseline;
    width: 100%;
    padding: 4px 6px;
    margin: 0 -6px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .row:hover,
  .row:focus-visible {
    background: var(--surface);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name b {
    font-weight: 650;
  }
  .px,
  .pct {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .pct {
    font-weight: 600;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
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
