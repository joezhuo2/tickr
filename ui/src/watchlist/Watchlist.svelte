<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { untrack } from "svelte";
  import Icon from "../ui/Icon.svelte";
  import { direction, price, sessionMove, signed, volume } from "../lib/format";
  import { WATCHLIST_SORT_KEYS, nextSort, sortSymbols } from "../lib/watchlist/watchlistSort";
  import { heatColor, heatWeights, layoutHeatmap, tileDetail } from "../lib/market/heatmap";
  import { paneIn } from "../lib/ui/motion";
  import type { Group, RefreshMode, SavedScreen, ScreenRule, WatchQuote, WatchlistColumns, WatchlistSort, WatchlistView } from "../lib/types";
  import Screener from "../market/Screener.svelte";
  import PineScreener from "../pine/PineScreener.svelte";
  import AssetScreener from "../market/AssetScreener.svelte";
  import { SCREEN_KINDS, type ScreenKind } from "../lib/market/assetScreeners";
  import WatchTable from "./WatchTable.svelte";
  import AnimatedNumber from "../ui/AnimatedNumber.svelte";
  import { keyTip } from "../lib/ui/keybinds";
  import { homePrice } from "../lib/fxStore.svelte";
  import { peek } from "../lib/watchlist/peek.svelte";
  import Sparkline from "./Sparkline.svelte";
  import WatchDivider from "./WatchDivider.svelte";
  import WatchIO from "./WatchIO.svelte";
  import WatchRowMenu from "./WatchRowMenu.svelte";
  import { reorder } from "../lib/ui/reorder";
  import { watchLive } from "../lib/live";
  import { closedRest } from "../lib/watchlist/ticker";
  import { shownSession } from "../lib/session";
  import { FLAGS, composeRows, decomposeRows, flagColor, flagLabel, flagRank, importMessage, mergeImported, moveItem, nextDividerId, planImport, renameList, rowKey, withDividers, withFlag, withNote, type WatchDivider as Divider, type WatchFlag, type WatchRow } from "../lib/watchlist/watchMeta";
  import { loadWatchMeta, saveWatchMeta, sparks, wantSparks, watchMeta } from "../lib/watchlist/watchMetaStore.svelte";

  let {
    symbols,
    screenKey = "",
    refreshMode,
    groups,
    current,
    sort,
    view,
    columns,
    screens,
    screenColumns,
    tab = $bindable(),
    onopen,
    onstar,
    onwatchlist,
    ongroups,
    onsort,
    onview,
    oncolumns,
    onsavescreen,
    ondeletescreen,
    onscreencolumns,
  }: {
    symbols: string[];
    screenKey?: string;
    refreshMode: RefreshMode;
    groups: Group[];
    /** The symbol shown in the chart, highlighted. */
    current: string;
    sort: WatchlistSort;
    view: WatchlistView;
    columns: WatchlistColumns;
    screens: SavedScreen[];
    screenColumns: string[];
    tab: string | null;
    onopen: (symbol: string) => void;
    onstar: (symbol: string) => void;
    onwatchlist: (symbols: string[]) => Promise<void> | void;
    ongroups: (groups: Group[]) => void;
    onsort: (sort: WatchlistSort) => void;
    onview: (view: WatchlistView) => void;
    oncolumns: (columns: WatchlistColumns) => void;
    onsavescreen: (name: string, rules: ScreenRule[]) => Promise<string | undefined>;
    ondeletescreen: (name: string) => void;
    onscreencolumns: (columns: string[]) => void;
  } = $props();

  let screening = $state(false);
  let screenMode = $state<"rules" | "pine">("rules");
  let screenKind = $state<ScreenKind>("stocks");

  const REFRESH_MS = 60_000;

  let quotes = $state.raw<Record<string, WatchQuote>>({});
  const moves = $derived(
    Object.fromEntries(Object.values(quotes).flatMap((w) => (w.quote ? [[w.symbol, sessionMove(w.quote)]] : []))),
  );
  const group = $derived(groups.find((g) => g.name === tab) ?? null);
  /** Name typed for a new group; null when the field is closed. */
  let draft = $state<string | null>(null);

  function addGroup() {
    const name = draft?.trim() ?? "";
    draft = null;
    if (!name) return;
    const same = groups.find((g) => g.name.toLowerCase() === name.toLowerCase());
    if (same) return pick(same);
    ongroups([...groups, { name, symbols: [] }]);
    tab = shownTab = name;
    editing = true;
  }

  /** In a group tab: show every starred stock and toggle membership on click. */
  let editing = $state(false);
  let shownTab = tab;
  $effect(() => {
    if (tab === shownTab) return;
    shownTab = tab;
    editing = false;
  });
  const shown = $derived(group && !editing ? group.symbols : symbols);

  function pick(g: Group | null) {
    tab = shownTab = g?.name ?? null;
    editing = false;
  }

  function rename(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const name = input.value.trim();
    if (!group || name === group.name) return;
    if (!name || groups.some((g) => g.name !== group.name && g.name.toLowerCase() === name.toLowerCase())) {
      input.value = group.name;
      return;
    }
    const moved = renameList(meta, group.name, name);
    if (moved !== meta) saveWatchMeta(moved);
    ongroups(groups.map((g) => (g.name === group.name ? { ...g, name } : g)));
    tab = shownTab = name;
  }

  export function screen() {
    editing = false;
    screening = true;
  }

  function remove() {
    if (!group) return;
    const dropped = renameList(meta, group.name, null);
    if (dropped !== meta) saveWatchMeta(dropped);
    ongroups(groups.filter((g) => g.name !== group.name));
    pick(null);
  }

  function toggle(symbol: string) {
    if (!group) return;
    const has = group.symbols.includes(symbol);
    const next = has ? group.symbols.filter((s) => s !== symbol) : [...group.symbols, symbol];
    ongroups(groups.map((g) => (g.name === group.name ? { ...g, symbols: next } : g)));
  }
  const order = $derived(
    sortSymbols(
      shown,
      (s, key) => (key === "manual" ? undefined : key === "flag" ? flagRank(meta.flags[s]) : key === "volume" ? quotes[s]?.quote?.volume : key === "price" ? moves[s]?.price : moves[s]?.pct),
      sort,
    ),
  );

  loadWatchMeta();
  const meta = $derived(watchMeta.value);
  const listKey = $derived(group?.name ?? "");
  let flagFilter = $state<WatchFlag | "">("");
  let menu = $state<{ symbol: string; x: number; y: number } | null>(null);
  let editDivider = $state<number | null>(null);
  let io = $state(false);
  let gridH = $state(0);
  const filtered = $derived(flagFilter ? order.filter((s) => meta.flags[s] === flagFilter) : order);
  const canReorder = $derived(sort.key === "manual" && !flagFilter && !editing);
  const rows = $derived<WatchRow[]>(canReorder ? composeRows(order, meta.dividers[listKey]) : filtered.map((symbol) => ({ kind: "symbol", symbol })));

  function setOrder(next: string[]) {
    if (group) {
      const name = group.name;
      ongroups(groups.map((g) => (g.name === name ? { ...g, symbols: next } : g)));
    } else void onwatchlist(next);
  }

  function setDividers(next: Divider[]) {
    if (JSON.stringify(next) !== JSON.stringify(meta.dividers[listKey] ?? [])) saveWatchMeta(withDividers(meta, listKey, next));
  }

  function moveRow(from: number, to: number) {
    const next = decomposeRows(moveItem(rows, from, to));
    if (next.symbols.join() !== order.join()) setOrder(next.symbols);
    setDividers(next.dividers);
  }

  function moveSymbol(symbol: string, step: -1 | 1) {
    const i = rows.findIndex((r) => r.kind === "symbol" && r.symbol === symbol);
    if (i >= 0 && i + step >= 0 && i + step < rows.length) moveRow(i, i + step);
  }

  function addDivider(symbol: string) {
    const id = nextDividerId(meta);
    setDividers([...(meta.dividers[listKey] ?? []), { id, name: "Section", before: symbol }]);
    editDivider = id;
    flagFilter = "";
    menu = null;
    if (sort.key !== "manual") onsort({ key: "manual", dir: "desc" });
  }

  function renameDivider(id: number, name: string) {
    editDivider = null;
    setDividers((meta.dividers[listKey] ?? []).map((d) => (d.id === id ? { ...d, name } : d)));
  }

  function removeDivider(id: number) {
    editDivider = null;
    setDividers((meta.dividers[listKey] ?? []).filter((d) => d.id !== id));
  }

  function openMenu(e: MouseEvent, symbol: string) {
    if (editing) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    menu = e.button === 2 ? { symbol, x: e.clientX, y: e.clientY } : { symbol, x: r.left, y: r.bottom };
  }

  async function importList(text: string): Promise<string> {
    const plan = planImport(group ? group.symbols : symbols, text);
    const add = plan.add.map((r) => r.symbol);
    if (add.length) {
      const missing = add.filter((s) => !symbols.includes(s));
      if (missing.length) await onwatchlist([...symbols, ...missing]);
      if (group) {
        const name = group.name;
        ongroups(groups.map((g) => (g.name === name ? { ...g, symbols: [...g.symbols, ...add.filter((s) => !g.symbols.includes(s))] } : g)));
      }
      if (plan.add.some((r) => r.flag || r.note)) saveWatchMeta(mergeImported(meta, plan.add));
    }
    return importMessage(add.length, plan.duplicates, plan.invalid);
  }

  const mapOn = $derived(view === "heatmap" && !editing && !screening);
  let mapW = $state(0);
  let mapH = $state(0);
  const tiles = $derived.by(() => {
    const weights = heatWeights(shown.map((s) => moves[s]?.pct));
    return layoutHeatmap(
      shown.map((id, i) => ({ id, weight: weights[i] })),
      mapW,
      mapH,
    );
  });

  const tableOn = $derived(view === "table" && !editing && !screening);

  function toggleView(next: WatchlistView) {
    if (screening) {
      screening = false;
      if (view !== next) onview(next);
      return;
    }
    onview(view === next ? "cards" : next);
  }

  function tip(symbol: string): string {
    const w = quotes[symbol];
    const q = w?.quote;
    if (!q) return w?.error ? `${symbol}: ${w.error}` : symbol;
    const m = moves[symbol];
    const home = homePrice(m.price, q.currency, symbol);
    return `${q.name || symbol}: ${price(m.price, q.currency, symbol)}${home ? ` ${home}` : ""} (${m.pct == null ? "—" : `${signed(m.pct)}%`})`;
  }

  let loadedAt = 0;
  let loading = false;

  export function refresh() {
    return load([...symbols], true);
  }

  async function load(list: string[], manual = false) {
    if (!list.length) return;
    loading = true;
    try {
      const got = await invoke<WatchQuote[]>("get_watch_quotes", { symbols: list });
      const next = { ...quotes };
      for (const q of got) {
        // Keep the last good quote when a refresh fails.
        next[q.symbol] = q.quote || !next[q.symbol]?.quote ? q : { ...next[q.symbol], error: q.error };
      }
      quotes = next;
      loadedAt = Date.now();
      if (manual) return got.find((q) => q.error)?.error ?? undefined;
    } catch (e) {
      // Offline: cards keep what they have.
      return String(e);
    } finally {
      loading = false;
    }
  }

  // Refetch when the set changes.
  const key = $derived([...symbols].sort().join(","));
  $effect(() => watchLive("list", key ? key.split(",") : [], (live) => {
    quotes = { ...quotes, ...Object.fromEntries(live.map((quote) => [quote.symbol, { symbol: quote.symbol, quote, error: null }])) };
  }));
  $effect(() => {
    key;
    const refresh = () => {
      if (document.hidden || closedRest(symbols.map((s) => quotes[s]?.quote), loadedAt, Date.now())) return;
      if (refreshMode === "balanced" || !loading) load(symbols);
      void wantSparks(symbols);
    };
    const onVisible = () => {
      if (!document.hidden && Date.now() - loadedAt > REFRESH_MS) refresh();
    };
    untrack(() => {
      if (!document.hidden) load(symbols);
      void wantSparks(symbols);
    });
    const t = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });
</script>

{#if symbols.length === 0 && !screening}
  <div class="empty" in:paneIn>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
    <p>No starred stocks yet.</p>
    <p class="hint">Click the star next to a ticker to add it here, or import a list.</p>
    <button class="btn" onclick={screen}>Open the screener</button>
    <WatchIO symbols={[]} {meta} label="Watchlist" onimport={importList} />
  </div>
{:else}
  <div class="tabs jelly" role="tablist">
    <button role="tab" aria-selected={!group} class:on={!group} onclick={() => pick(null)}>All</button>
    {#each groups as g (g.name)}
      <button role="tab" aria-selected={tab === g.name} class:on={tab === g.name} onclick={() => pick(g)}>{g.name}</button>
    {/each}
    {#if draft != null}
      <!-- svelte-ignore a11y_autofocus -->
      <input
        class="new"
        placeholder="Group name"
        aria-label="New group name"
        maxlength="24"
        autofocus
        bind:value={draft}
        onblur={addGroup}
        onkeydown={(e) => {
          if (e.key === "Enter") addGroup();
          else if (e.key === "Escape") draft = null;
        }}
      />
    {:else}
      <button class="btn icon" title="New group" aria-label="New group" onclick={() => (draft = "")}><Icon name="plus" /></button>
    {/if}
    {#if group && editing}
      <input
        class="new rename"
        aria-label="Group name"
        maxlength="24"
        value={group.name}
        onchange={rename}
        onkeydown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <button class="btn icon danger" title="Delete group" aria-label="Delete group" onclick={remove}><Icon name="trash" /></button>
    {/if}
    {#if group}
      <button class="btn edit" class:icon={!editing} title={editing ? "Finish editing the group" : "Edit group"} aria-label={editing ? "Done" : "Edit group"} aria-pressed={editing} onclick={() => (editing = !editing)}>{#if editing}Done{:else}<Icon name="edit" />{/if}</button>
    {/if}
  </div>
  {#if !shown.length && !screening}
    <div class="empty" in:paneIn>
      <p>No stocks in {group?.name} yet.</p>
      <p class="hint">Click the pencil to pick some from your starred stocks, or import a list.</p>
      <WatchIO symbols={[]} {meta} label={group?.name ?? "Watchlist"} onimport={importList} />
    </div>
  {:else}
    <div class="sort">
      {#if !mapOn && shown.length}
        <span class="keys" role="group" aria-label="Sort watchlist">
          {#each WATCHLIST_SORT_KEYS as k (k.key)}
            {@const on = sort.key === k.key}
            <button
              class:on
              aria-pressed={on}
              aria-label={k.key === "manual" ? (on ? "Your order; drag or Alt+arrow keys to move rows" : "Sort by your order") : on ? `${k.label}, sorted ${sort.dir === "desc" ? "high to low" : "low to high"}` : `Sort by ${k.label}`}
              title={k.key === "manual" ? "Your order: drag rows, or Alt+↑/↓ to move" : undefined}
              onclick={() => onsort(nextSort(sort, k.key))}
            >{k.label}{on && k.key !== "manual" ? (sort.dir === "desc" ? " ↓" : " ↑") : ""}</button>
          {/each}
        </span>
        {#if flagFilter || Object.keys(meta.flags).length}
          <select class="flagsel" aria-label="Filter by flag" title="Filter by flag" bind:value={flagFilter}>
            <option value="">All flags</option>
            {#each FLAGS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
          </select>
        {/if}
      {/if}
      {#if !editing}
        <span class="tools">
          <button class="btn icon" title="Table view" aria-label="Table view" aria-pressed={tableOn} onclick={() => toggleView("table")}><Icon name="table" /></button>
          <button class="btn icon" title="Heatmap view" aria-label="Heatmap view" aria-pressed={mapOn} onclick={() => toggleView("heatmap")}><Icon name="heatmap" /></button>
          <button class="btn icon" title={keyTip("Screen the watchlist", screenKey)} aria-label="Screen the watchlist" aria-pressed={screening} onclick={() => (screening = !screening)}><Icon name="filter" /></button>
          <button class="btn icon" title="Import or export symbols as text or CSV" aria-label="Import or export symbols" aria-pressed={io} onclick={() => (io = !io)}><Icon name="transfer" /></button>
        </span>
      {/if}
    </div>
    {#if io && !editing}
      <WatchIO symbols={filtered} {meta} label={group?.name ?? "Watchlist"} onimport={importList} />
    {/if}
    {#if screening && !editing}
      <div class="screenbox">
        <div class="seg" role="group" aria-label="Asset class">
          {#each SCREEN_KINDS as k (k.id)}<button class:on={screenKind === k.id} aria-pressed={screenKind === k.id} onclick={() => (screenKind = k.id)}>{k.label}</button>{/each}
        </div>
        {#if screenKind !== "stocks"}
          {#key screenKind}<AssetScreener kind={screenKind} {onopen} />{/key}
        {:else}
        <div class="seg" role="group" aria-label="Screener type">
          <button class:on={screenMode === "rules"} aria-pressed={screenMode === "rules"} onclick={() => (screenMode = "rules")}>Rules</button>
          <button class:on={screenMode === "pine"} aria-pressed={screenMode === "pine"} title="Scan a list with a Pine indicator script" onclick={() => (screenMode = "pine")}>Pine</button>
        </div>
        {#if screenMode === "pine"}
          <div class="pinebox"><PineScreener {symbols} {groups} {onopen} /></div>
        {:else}
          <Screener symbols={order} {screens} columns={screenColumns} starred={symbols} {onopen} {onstar} onsave={onsavescreen} ondelete={ondeletescreen} oncolumns={onscreencolumns} />
        {/if}
        {/if}
      </div>
    {:else if tableOn}
      <WatchTable
        symbols={order}
        {rows}
        {quotes}
        {moves}
        {current}
        {columns}
        flags={meta.flags}
        notes={meta.notes}
        reorderable={canReorder}
        {editDivider}
        {onopen}
        {oncolumns}
        onmove={moveRow}
        onmenu={(symbol, x, y) => (menu = { symbol, x, y })}
        onrenamedivider={renameDivider}
        onremovedivider={removeDivider}
      />
    {:else if mapOn}
      <div class="map" bind:clientWidth={mapW} bind:clientHeight={mapH}>
        {#each tiles as t (t.id)}
          {@const d = tileDetail(t.w, t.h)}
          {@const pct = moves[t.id]?.pct}
          <button
            class="tile"
            class:current={t.id === current}
            style="left: {t.x}px; top: {t.y}px; width: {t.w}px; height: {t.h}px; background: {heatColor(pct)}"
            title={tip(t.id)}
            aria-label={tip(t.id)}
            onclick={() => onopen(t.id)}
          >
            {#if d !== "none"}<span class="tsym" class:big={d === "full"}>{t.id}</span>{/if}
            {#if d === "full"}<span class="tchg">{pct == null ? "—" : `${signed(pct)}%`}</span>{/if}
          </button>
        {/each}
      </div>
    {:else}
      <div
        class="grid"
        class:editing
        bind:clientHeight={gridH}
        style="--fill-h: {Math.max(92, (gridH - 24) / 4)}px"
        use:reorder={{ enabled: canReorder, onmove: moveRow }}
      >
        {#each rows as row, i (rowKey(row))}
          {#if row.kind === "divider"}
            {@const d = row.divider}
            <div class="divider" data-row={i}>
              <WatchDivider name={d.name} editing={editDivider === d.id} onrename={(n) => renameDivider(d.id, n)} onremove={() => removeDivider(d.id)} />
            </div>
          {:else}
          {@const symbol = row.symbol}
          {@const w = quotes[symbol]}
          {@const q = w?.quote}
          {@const flag = meta.flags[symbol]}
          {@const note = meta.notes[symbol]}
          {@const spark = sparks[symbol]}
          <div class="cell" class:flagged={!!flag} data-row={i} style:--flag={flagColor(flag)}>
          <button
            class="card"
            class:current={symbol === current && !editing}
            class:in={editing && group?.symbols.includes(symbol)}
            aria-pressed={editing ? !!group?.symbols.includes(symbol) : undefined}
            title={`${w?.error && !q ? w.error : q?.name || symbol}${flag ? `\n${flagLabel(flag)} flag` : ""}${note ? `\n${note}` : ""}`}
            onclick={() => (editing ? toggle(symbol) : onopen(symbol))}
            oncontextmenu={(e) => openMenu(e, symbol)}
          >
            <span class="top">
              <span class="sym" use:peek={symbol}>{symbol}</span>
              {#if q}<span class="dot {shownSession(symbol, q.session, Date.now() / 1000)}"></span>{/if}
              {#if note}<span class="note" aria-label="Note: {note}">✎</span>{/if}
              {#if q && sort.key === "volume"}<span class="vol">{volume(q.volume)}</span>{/if}
            </span>
            {#if q}
              <span class="name">{q.name || q.exchange || "—"}</span>
              {@const m = moves[symbol]}
              {@const home = homePrice(m.price, q.currency, symbol)}
              <span class="line">
                <span class="px"><AnimatedNumber value={m.price} format={(v) => price(v, q.currency, symbol)} /></span>
                <span class="chg {direction(m.pct)}">{#if m.pct == null}—{:else}<AnimatedNumber value={m.pct} format={(v) => `${signed(v)}%`} />{/if}</span>
                {#if home}<span class="home" title="Converted at the latest Yahoo exchange rate">{home}</span>{/if}
              </span>
            {:else if w?.error}
              <span class="name">Unavailable</span>
              <span class="line"><span class="px">—</span></span>
            {:else}
              <span class="sk" style="width: 70%; height: 11px; margin-top: 3px"></span>
              <span class="sk" style="width: 80%; height: 16px; margin-top: auto"></span>
            {/if}
            {#if spark && spark.length >= 2}<span class="spark"><Sparkline values={spark} width={48} height={18} /></span>{/if}
          </button>
          {#if !editing}<button class="more no-drag" title="Flag, note and divider" aria-label="{symbol} options" onclick={(e) => openMenu(e, symbol)}>⋯</button>{/if}
          </div>
          {/if}
        {/each}
      </div>
    {/if}
  {/if}
{/if}
{#if menu}
  {@const s = menu.symbol}
  {#key menu}
  <WatchRowMenu
    symbol={s}
    x={menu.x}
    y={menu.y}
    flag={meta.flags[s]}
    note={meta.notes[s] ?? ""}
    canMove={canReorder}
    onflag={(f) => saveWatchMeta(withFlag(meta, s, f))}
    onnote={(n) => saveWatchMeta(withNote(meta, s, n))}
    onmove={(step) => moveSymbol(s, step)}
    ondivider={() => addDivider(s)}
    onclose={() => (menu = null)}
  />
  {/key}
{/if}

<style>
  .tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-top: 5px;
    padding-block: 1px;
    overflow-x: auto;
    overscroll-behavior: contain;
    flex: none;
  }
  .tabs button {
    position: relative;
    border: 0;
    background: none;
    padding: 3px 9px;
    border-radius: 6px;
    cursor: pointer;
    color: var(--muted);
    font-weight: 600;
    font-size: 12px;
    white-space: nowrap;
  }
  .tabs button:hover {
    color: var(--text);
  }
  .tabs button::before,
  .sort button::before,
  .more::before {
    content: "";
    position: absolute;
    inset: -1px 0;
  }
  .sort button::before {
    inset: -3px 0;
  }
  .more::before {
    inset: -3px -1px;
  }
  .new {
    width: 110px;
    padding: 2px 7px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
  .rename {
    margin-left: auto;
  }
  .edit {
    margin-left: auto;
  }
  .rename ~ .edit {
    margin-left: 0;
  }
  .editing .card:not(.in) {
    opacity: 0.55;
  }
  .card.in {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .tabs button.on {
    background: var(--surface);
    color: var(--text);
  }
  .sort {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-top: 6px;
    flex: none;
  }
  .sort button {
    position: relative;
    border: 0;
    background: none;
    padding: 2px 6px;
    border-radius: 6px;
    cursor: pointer;
    color: var(--muted);
    font-weight: 600;
    font-size: 11px;
    white-space: nowrap;
  }
  .sort button:hover {
    color: var(--text);
  }
  .sort button.on {
    background: var(--surface);
    color: var(--text);
  }
  .keys,
  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .keys {
    flex-wrap: wrap;
  }
  .tools {
    margin-left: auto;
  }
  .screenbox {
    flex: 1;
    min-height: 0;
    margin-top: 6px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .screenbox :global(.screener) {
    margin-top: 0;
  }
  .seg {
    align-self: flex-start;
    display: flex;
    max-width: 100%;
    padding: 2px;
    border: 1px solid var(--faint);
    border-radius: 7px;
    background: var(--surface);
  }
  .seg button {
    border: 0;
    background: none;
    padding: 2px 8px;
    border-radius: 5px;
    color: var(--muted);
    cursor: pointer;
    font-size: 11px;
    font-weight: 600;
  }
  .seg button:hover {
    color: var(--text);
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
  }
  .seg button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .pinebox {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .map {
    flex: 1;
    min-height: 0;
    margin-top: 6px;
    position: relative;
    overflow: hidden;
    border-radius: 6px;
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
  .tile:hover {
    filter: brightness(1.08) saturate(1.1);
    z-index: 1;
  }
  .tile.current {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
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
  .vol {
    margin-left: auto;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
  }
  .grid {
    --gap: 8px;
    flex: 1;
    min-height: 0;
    margin-top: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: max-content;
    align-content: start;
    --row-h: var(--fill-h);
    gap: var(--gap);
    padding-bottom: 2px;
  }
  .grid:global(.reordering) {
    user-select: none;
    cursor: grabbing;
  }
  .grid :global(.dragging) {
    opacity: 0.45;
  }
  .grid :global(.drop-target) {
    outline: 2px dashed var(--accent);
    outline-offset: 1px;
    border-radius: 9px;
  }
  .cell {
    position: relative;
    display: grid;
    min-height: var(--row-h);
  }
  .divider {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 22px;
  }
  .flagged .card::after {
    content: "";
    position: absolute;
    top: 4px;
    left: 4px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--flag);
  }
  .note {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }
  .spark {
    position: absolute;
    right: 9px;
    bottom: 9px;
    pointer-events: none;
  }
  .more {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 22px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: var(--bg);
    color: var(--muted);
    line-height: 1;
    cursor: pointer;
    opacity: 0;
    transition: opacity var(--motion-fast) var(--ease-out);
  }
  .cell:hover .more,
  .cell:focus-within .more {
    opacity: 1;
  }
  .more:hover {
    color: var(--text);
  }
  .flagsel {
    margin-left: 4px;
    padding: 1px 4px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 11px;
  }
  .card {
    position: relative;
    width: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 9px 11px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--surface);
    color: inherit;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    transition: border-color var(--motion-fast) var(--ease-out);
  }
  .card:hover {
    border-color: var(--muted);
  }
  .card.current {
    border-color: var(--accent);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .sym {
    font-weight: 750;
    font-size: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--flat);
  }
  .dot.regular {
    background: var(--up);
  }
  .dot.pre,
  .dot.post {
    background: var(--session);
  }
  .name {
    color: var(--muted);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .home {
    color: var(--muted);
    font-size: 11px;
  }
  .line {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    white-space: nowrap;
    overflow: hidden;
  }
  .px {
    font-size: 15px;
    font-weight: 650;
  }
  .chg {
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .empty {
    flex: 1;
    display: grid;
    place-content: center;
    justify-items: center;
    color: var(--muted);
    text-align: center;
  }
  .empty svg {
    width: 28px;
    height: 28px;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .empty p {
    margin: 6px 0 0;
  }
  .empty .hint {
    font-size: 12px;
  }
  .empty .btn {
    margin: 12px 0;
  }
</style>
