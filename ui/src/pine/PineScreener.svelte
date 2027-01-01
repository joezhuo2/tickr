<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { untrack } from "svelte";
  import { fetchChart } from "../lib/chart/chartFetch";
  import { direction, num, signed } from "../lib/format";
  import { priceDigits } from "../lib/instrument";
  import { runIndicator, type PineIndicator } from "../lib/pine/pine";
  import { pineContextFor } from "../lib/pine/pineData";
  import { PineError } from "../lib/pine/pineBase";
  import {
    ALERT_OPS,
    FRAMES,
    MAX_FILTERS,
    OP_LABEL,
    PINE_SCREENER_KEY,
    PLOT_OPS,
    applyFilters,
    buildRow,
    cell,
    cleanSettings,
    columnsOf,
    failedRow,
    filterValid,
    scanList,
    scannable,
    sortRows,
    type FilterOp,
    type PineColumn,
    type PineFilter,
    type PineRow,
    type PineSettings,
  } from "../lib/pine/pineScreener";
  import type { PineScript } from "../lib/pine/pineScripts";
  import { pineScripts } from "../lib/pine/pineStore.svelte";
  import { peek } from "../lib/watchlist/peek.svelte";
  import { TIMEFRAMES, UNIVERSES, type Timeframe } from "../lib/market/screenExtras";
  import type { Candle, Group } from "../lib/types";

  let {
    symbols,
    groups,
    onopen,
  }: {
    symbols: string[];
    groups: Group[];
    onopen: (symbol: string) => void;
  } = $props();

  const CONCURRENCY = 4;

  function stored(): PineSettings {
    try {
      return cleanSettings(JSON.parse(localStorage.getItem(PINE_SCREENER_KEY) ?? "null"));
    } catch {
      return cleanSettings(null);
    }
  }

  const start = stored();
  let scriptId = $state<number | null>(start.script);
  let list = $state(untrack(() => (start.list === "watchlist" && !symbols.length ? "universe:sp500" : start.list)));
  let interval = $state<Timeframe>(start.interval);
  let nextId = 0;
  let filters = $state<PineFilter[]>(start.filters.map((f) => ({ ...f, id: nextId++ })));
  let rows = $state.raw<PineRow[]>([]);
  let columns = $state<PineColumn[]>([]);
  let scanning = $state(false);
  let cancelled = $state(false);
  let done = $state(0);
  let total = $state(0);
  let skipped = $state(0);
  let listError = $state<string | null>(null);
  let sortKey = $state<string | null>(null);
  let sortDir = $state<"asc" | "desc">("desc");
  let seq = 0;

  const scripts = $derived(pineScripts.list.filter((s) => scannable(s.source)));
  const script = $derived(scripts.find((s) => s.id === scriptId) ?? scripts[0] ?? null);
  const failed = $derived(rows.filter((r) => r.error));
  const okCount = $derived(rows.length - failed.length);
  const shown = $derived(sortRows(applyFilters(rows, filters, columns), sortKey, sortDir));
  const activeFilters = $derived(filters.filter((f) => filterValid(f, columns)).length);
  const frame = $derived(TIMEFRAMES.find((t) => t.id === interval) ?? TIMEFRAMES[0]);

  $effect(() => {
    const s: PineSettings = { script: script?.id ?? null, list, interval, filters: $state.snapshot(filters) };
    try {
      localStorage.setItem(PINE_SCREENER_KEY, JSON.stringify(s));
    } catch {
      /* storage unavailable */
    }
  });

  function reset() {
    seq++;
    scanning = false;
    cancelled = false;
    rows = [];
    columns = [];
    done = 0;
    total = 0;
    skipped = 0;
    listError = null;
  }

  $effect(() => () => void seq++);

  function setScript(id: number) {
    scriptId = id;
    reset();
  }

  function setList(next: string) {
    list = next;
    reset();
  }

  function setFrame(next: Timeframe) {
    interval = next;
    reset();
  }

  async function resolveList(): Promise<string[]> {
    if (list === "watchlist") return symbols;
    if (list.startsWith("group:")) return groups.find((g) => g.name === list.slice(6))?.symbols ?? [];
    return invoke<string[]>("get_universe_symbols", { universe: list.slice(9) });
  }

  async function runScript(candles: Candle[], s: PineScript, symbol: string, tf: string, timezone: string | undefined): Promise<PineIndicator> {
    return runIndicator(candles, s.source, s.inputs, await pineContextFor(s.source, s.inputs, { symbol, interval: tf, timezone }, candles));
  }

  async function scanOne(symbol: string, s: PineScript, tf: Timeframe): Promise<{ row: PineRow; cols: PineColumn[] }> {
    try {
      const frameArgs = FRAMES[tf];
      const chart = await fetchChart(symbol, { ...frameArgs, extended: false, secondary: true });
      if (!chart.candles.length) return { row: failedRow(symbol, "No price data"), cols: [] };
      const ind = await runScript(chart.candles, s, symbol, frameArgs.interval, chart.meta.timezone);
      return { row: buildRow(symbol, chart.candles, ind), cols: columnsOf(ind) };
    } catch (e) {
      return { row: failedRow(symbol, e instanceof PineError || e instanceof Error ? e.message : String(e)), cols: [] };
    }
  }

  async function scan() {
    const s = script;
    if (!s || scanning) return;
    const mine = ++seq;
    const tf = interval;
    rows = [];
    columns = [];
    done = 0;
    cancelled = false;
    listError = null;
    scanning = true;
    let queue: string[];
    try {
      const raw = await resolveList();
      queue = scanList(raw);
      skipped = raw.length - queue.length;
    } catch (e) {
      if (mine === seq) {
        listError = String(e);
        scanning = false;
      }
      return;
    }
    if (mine !== seq) return;
    total = queue.length;
    let next = 0;
    async function worker() {
      while (mine === seq && next < queue.length) {
        const symbol = queue[next++];
        const { row, cols } = await scanOne(symbol, s!, tf);
        if (mine !== seq) return;
        rows = [...rows, row];
        if (cols.length) columns = [...columns, ...cols.filter((c) => !columns.some((x) => x.key === c.key))];
        done++;
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    if (mine === seq) scanning = false;
  }

  function cancel() {
    seq++;
    scanning = false;
    cancelled = true;
  }

  function addFilter() {
    if (filters.length >= MAX_FILTERS || !columns.length) return;
    const c = columns[0];
    filters.push({ id: nextId++, column: c.key, op: c.alert ? "true" : "above", value: 0 });
  }

  function setColumn(f: PineFilter, key: string) {
    f.column = key;
    const ops = columns.find((c) => c.key === key)?.alert ? ALERT_OPS : PLOT_OPS;
    if (!ops.includes(f.op)) f.op = ops[0];
  }

  function opsOf(f: PineFilter): FilterOp[] {
    return columns.find((c) => c.key === f.column)?.alert ? ALERT_OPS : PLOT_OPS;
  }

  function sortBy(key: string) {
    const first = key === "symbol" ? "asc" : "desc";
    if (sortKey !== key) {
      sortKey = key;
      sortDir = first;
    } else if (sortDir === first) {
      sortDir = first === "asc" ? "desc" : "asc";
    } else {
      sortKey = null;
    }
  }

  const ariaSort = (key: string) => (sortKey !== key ? "none" : sortDir === "asc" ? "ascending" : "descending");
  const arrow = (key: string) => (sortKey !== key ? "" : sortDir === "asc" ? " ▲" : " ▼");
  const priceText = (r: PineRow) => (r.price == null ? "—" : num(r.price, priceDigits(r.symbol, r.price)));
</script>

<div class="pine">
  {#if !scripts.length}
    <p class="empty">No indicator scripts yet. Add one in the Pine editor; strategies and libraries cannot be scanned.</p>
  {:else}
    <div class="row" role="group" aria-label="Scan setup">
      <label class="opt">
        Script
        <select aria-label="Indicator script" value={script?.id} onchange={(e) => setScript(Number(e.currentTarget.value))}>
          {#each scripts as s (s.id)}
            <option value={s.id}>{s.name}</option>
          {/each}
        </select>
      </label>
      <label class="opt">
        List
        <select aria-label="List to scan" value={list} onchange={(e) => setList(e.currentTarget.value)}>
          <option value="watchlist">Watchlist</option>
          {#each groups as g (g.name)}
            <option value={`group:${g.name}`}>{g.name}</option>
          {/each}
          {#each UNIVERSES.filter((u) => u.id !== "watchlist") as u (u.id)}
            <option value={`universe:${u.id}`}>{u.label}</option>
          {/each}
        </select>
      </label>
    </div>
    <div class="row" role="group" aria-label="Timeframe">
      <div class="seg">
      {#each TIMEFRAMES as t (t.id)}
        <button class:on={interval === t.id} aria-pressed={interval === t.id} aria-label={`Scan ${t.bars}`} onclick={() => setFrame(t.id)}>{t.label}</button>
      {/each}
      </div>
      {#if scanning}
        <button class="btn" onclick={cancel} title="Cancel the scan">Cancel</button>
      {:else}
        <button class="btn primary" onclick={scan} title="Scan the list with this script">{rows.length || cancelled ? "Scan again" : "Scan"}</button>
      {/if}
    </div>

    <div class="filters">
      {#each filters as f (f.id)}
        {@const col = columns.find((c) => c.key === f.column)}
        {@const ok = filterValid(f, columns)}
        <div class="rule">
          <select aria-label="Column" class:bad={!ok && columns.length > 0} value={f.column} onchange={(e) => setColumn(f, e.currentTarget.value)}>
            {#if !col}<option value={f.column}>{f.column.slice(2)}</option>{/if}
            {#each columns as c (c.key)}
              <option value={c.key}>{c.label}</option>
            {/each}
          </select>
          <select aria-label="Condition" value={f.op} onchange={(e) => (f.op = e.currentTarget.value as FilterOp)}>
            {#each opsOf(f) as op (op)}
              <option value={op}>{OP_LABEL[op]}</option>
            {/each}
          </select>
          {#if !col?.alert}
            <input class:bad={!ok && columns.length > 0} aria-label="Value" aria-invalid={!ok && columns.length > 0} inputmode="decimal" maxlength="12" value={String(f.value)} onchange={(e) => (f.value = e.currentTarget.value.trim() === "" ? NaN : Number(e.currentTarget.value))} />
          {/if}
          <button class="x" aria-label="Remove filter" title="Remove" onclick={() => (filters = filters.filter((x) => x.id !== f.id))}>×</button>
        </div>
      {/each}
      {#if filters.length < MAX_FILTERS}
        <div>
          <button class="btn" onclick={addFilter} disabled={!columns.length} title={columns.length ? "Add a filter" : "Scan first to see the script's columns"}>Add filter</button>
        </div>
      {/if}
    </div>

    <p class="status" aria-live="polite">
      {#if listError}
        Could not load the list: {listError}
      {:else if scanning && !rows.length}
        Scanning {frame.bars}… {done} of {total}
      {:else if !rows.length && !cancelled}
        Pick a script and a list, then Scan.
      {:else}
        {shown.length} of {okCount} match{activeFilters ? "" : " (no filters yet)"}
        {#if scanning} · scanning {done} of {total}…{/if}
        {#if cancelled} · cancelled at {done} of {total}{/if}
        {#if failed.length} · <span title={failed.map((r) => `${r.symbol}: ${r.error}`).join("\n")}>{failed.length} failed</span>{/if}
        {#if skipped} · <span title="Spreads, ratios and CSV symbols are not scanned">{skipped} skipped</span>{/if}
      {/if}
    </p>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th scope="col" aria-sort={ariaSort("symbol")}><button onclick={() => sortBy("symbol")}>Symbol{arrow("symbol")}</button></th>
            {#if rows.length}
              <th scope="col" aria-sort={ariaSort("price")}><button onclick={() => sortBy("price")}>Last{arrow("price")}</button></th>
              <th scope="col" aria-sort={ariaSort("change")}><button onclick={() => sortBy("change")}>Change{arrow("change")}</button></th>
              {#each columns as c (c.key)}
                <th scope="col" aria-sort={ariaSort(c.key)} class:flag={c.alert}><button onclick={() => sortBy(c.key)}>{c.label}{arrow(c.key)}</button></th>
              {/each}
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each shown as r (r.symbol)}
            <tr>
              <th scope="row"><button onclick={() => onopen(r.symbol)} use:peek={r.symbol}>{r.symbol}</button></th>
              <td>{priceText(r)}</td>
              <td class={r.change == null ? "" : direction(r.change)}>{r.change == null ? "—" : `${signed(r.change)}%`}</td>
              {#each columns as c (c.key)}
                <td class:flag={c.alert} class:on={c.alert && r.flags[c.key]} aria-label={c.alert ? (r.flags[c.key] ? "true" : "false") : undefined}>{cell(r, c)}</td>
              {/each}
            </tr>
          {/each}
          {#each failed as r (r.symbol)}
            <tr class="fail">
              <th scope="row"><button onclick={() => onopen(r.symbol)} use:peek={r.symbol}>{r.symbol}</button></th>
              <td class="msg" colspan={Math.max(2, columns.length + 2)}>{r.error}</td>
            </tr>
          {/each}
          {#if scanning && !rows.length}
            {#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}
              <tr class="skrow" aria-hidden="true">
                <th scope="row"><span class="sk" style:width="{44 + ((i * 17) % 24)}px"></span></th>
                <td><span class="sk"></span></td>
                <td><span class="sk"></span></td>
              </tr>
            {/each}
          {/if}
        </tbody>
      </table>
    </div>
  {/if}
</div>

<style>
  .pine {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .seg {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .seg button {
    border: 0;
    background: none;
    padding: 3px 8px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
    font: inherit;
    font-size: 11px;
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .opt {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-right: 6px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
  }
  .filters {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .rule {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }
  select,
  input {
    padding: 2px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
  input {
    width: 70px;
    font-variant-numeric: tabular-nums;
  }
  select.bad,
  input.bad {
    border-color: var(--down);
  }
  .x {
    margin-left: auto;
    border: 0;
    border-radius: 6px;
    background: none;
    padding: 2px 8px;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
  }
  .x:hover {
    color: var(--text);
  }
  .empty,
  .status {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
  .wrap {
    overflow-x: auto;
    padding-bottom: 2px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 4px 8px;
    text-align: right;
    white-space: nowrap;
  }
  thead th {
    color: var(--muted);
    font-weight: 600;
  }
  thead th:first-child,
  tbody th {
    text-align: left;
  }
  thead button,
  tbody th button {
    border: 0;
    background: none;
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  thead button:hover {
    color: var(--text);
  }
  tbody th button {
    font-weight: 750;
    font-size: 13px;
  }
  tbody tr {
    border-top: 1px solid var(--faint);
  }
  tbody tr:hover {
    background: var(--surface);
  }
  .skrow .sk {
    display: inline-block;
    width: 40px;
    height: 10px;
    border-radius: 3px;
  }
  .skrow:hover {
    background: none;
  }
  td.flag {
    color: var(--muted);
  }
  td.flag.on {
    color: var(--accent);
  }
  td.msg {
    color: var(--down);
    text-align: left;
    white-space: normal;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
