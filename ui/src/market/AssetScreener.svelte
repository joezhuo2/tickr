<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { openWeb } from "../lib/ui/webTabs.svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { untrack } from "svelte";
  import { direction, num, signed, stamp, volume } from "../lib/format";
  import { SPECS, cleanFilter, filterKey, filterRows, keepFailed, loadAssets, parseBound, sortRows, type AssetFilter, type AssetKind, type AssetRow, type Col } from "../lib/market/assetScreeners";

  let { kind, onopen }: { kind: AssetKind; onopen: (symbol: string) => void } = $props();

  function stored(): AssetFilter {
    try {
      return cleanFilter(kind, JSON.parse(localStorage.getItem(filterKey(kind)) ?? "null"));
    } catch {
      return cleanFilter(kind, null);
    }
  }

  const spec = $derived(SPECS[kind]);
  let f = $state<AssetFilter>(stored());
  let draft = $state(f.q);
  let rows = $state.raw<AssetRow[]>([]);
  let errors = $state<string[]>([]);
  let loading = $state(false);
  let at = $state<number | null>(null);
  let sortKey = $state<string | null>(null);
  let sortDir = $state<"asc" | "desc">("desc");
  const ROW_LIMIT = 300;
  let limit = $state(ROW_LIMIT);
  let seq = 0;

  const shown = $derived(sortRows(filterRows(kind, rows, f), sortKey, sortDir));
  const source = $derived(JSON.stringify([...spec.selects.filter((s) => s.source).map((s) => f.sel[s.key]), kind === "dex" ? f.q : ""]));

  async function load(fresh = false) {
    const mine = ++seq;
    loading = true;
    const got = await loadAssets(kind, $state.snapshot(f), fresh);
    if (mine !== seq) return;
    rows = keepFailed(rows, got);
    errors = got.errors;
    if (got.rows.length || !got.errors.length) at = Date.now();
    loading = false;
  }

  $effect(() => {
    source;
    untrack(() => {
      rows = [];
      load();
    });
  });
  $effect(() => {
    const text = JSON.stringify(f);
    try {
      localStorage.setItem(filterKey(kind), text);
    } catch {
      /* storage unavailable */
    }
  });

  function sortBy(c: Col) {
    const first = c.fmt === "text" ? "asc" : "desc";
    if (sortKey !== c.key) {
      sortKey = c.key;
      sortDir = first;
    } else if (sortDir === first) {
      sortDir = first === "asc" ? "desc" : "asc";
    } else {
      sortKey = null;
    }
  }

  const bad = (text: string | undefined) => !!text?.trim() && !Number.isFinite(parseBound(text));
  const ariaSort = (key: string) => (sortKey !== key ? "none" : sortDir === "asc" ? "ascending" : "descending");
  const arrow = (key: string) => (sortKey !== key ? "" : sortDir === "asc" ? " ▲" : " ▼");

  function cell(c: Col, r: AssetRow): string {
    const v = r.v[c.key];
    if (v == null || v === "") return "—";
    if (typeof v === "string") return v;
    if (c.fmt === "pct") return `${signed(v)}%`;
    if (c.fmt === "price") return `$${num(v)}`;
    if (c.fmt === "vol") return volume(v);
    if (c.fmt === "date") return stamp(v, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
    if (c.fmt === "years") return num(v, 1);
    if (c.fmt === "age") return v < 1 ? `${Math.round(v * 60)}m` : v < 48 ? `${Math.round(v)}h` : `${Math.round(v / 24)}d`;
    return v !== 0 && Math.abs(v) < 0.01 ? v.toPrecision(3) : num(v);
  }

  const tone = (c: Col, r: AssetRow) => (c.signed && typeof r.v[c.key] === "number" ? direction(r.v[c.key] as number) : "");

  function open(r: AssetRow) {
    if (r.symbol) onopen(r.symbol);
    else if (r.url) openWeb(r.url);
  }
</script>

<div class="screener">
  <p class="note">{spec.title}. {spec.note}</p>
  <div class="bar">
    {#each spec.selects as s (s.key)}
      <select aria-label={s.label} bind:value={f.sel[s.key]}>
        {#each s.options as o (o.value)}
          <option value={o.value}>{o.label}</option>
        {/each}
      </select>
    {/each}
    {#if kind === "dex"}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          f.q = draft.trim();
        }}
      >
        <input class="q" type="search" aria-label={spec.search} placeholder={spec.search} maxlength="60" bind:value={draft} />
      </form>
    {:else}
      <input class="q" type="search" aria-label={spec.search} placeholder={spec.search} maxlength="60" bind:value={f.q} />
    {/if}
  </div>
  <div class="bar">
    {#each spec.ranges as r (r.key)}
      <span class="range">
        {r.label}
        <input class:bad={bad(f.min[r.key])} aria-invalid={bad(f.min[r.key])} aria-label={`${r.label} minimum`} placeholder="min" inputmode="decimal" maxlength="12" bind:value={f.min[r.key]} />
        <input class:bad={bad(f.max[r.key])} aria-invalid={bad(f.max[r.key])} aria-label={`${r.label} maximum`} placeholder="max" inputmode="decimal" maxlength="12" bind:value={f.max[r.key]} />
        {#if r.unit}<span class="unit">{r.unit}</span>{/if}
      </span>
    {/each}
  </div>

  <p class="status" aria-live="polite">
    {#if loading && !rows.length}
      Loading…
    {:else}
      {shown.length} of {rows.length} shown
      {#if at} · as of {stamp(at, { hour: "numeric", minute: "2-digit" })}{/if}
      <button class="btn icon" title="Refresh" aria-label="Refresh" aria-busy={loading} disabled={loading} onclick={() => load(true)}><Icon name="refresh" /></button>
    {/if}
  </p>
  {#if errors.length && !loading}
    <p class="error" role="alert">
      Could not load {errors.join("; ")}
      <button class="btn" onclick={() => load(true)}>Retry</button>
    </p>
  {/if}

  <div class="wrap">
    <table>
      <thead>
        <tr>
          {#each spec.cols as c (c.key)}
            <th scope="col" aria-sort={ariaSort(c.key)}><button onclick={() => sortBy(c)}>{c.label}{arrow(c.key)}</button></th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each shown.slice(0, limit) as r (r.id)}
          <tr>
            {#each spec.cols as c, i (c.key)}
              {#if i === 0}
                <th scope="row">
                  {#if r.symbol || r.url}
                    <button title={r.symbol ? `Open ${r.symbol} chart` : "Open pool page in browser"} onclick={() => open(r)}>{cell(c, r)}</button>
                  {:else}
                    {cell(c, r)}
                  {/if}
                </th>
              {:else}
                <td class:text={c.fmt === "text"} class={tone(c, r)}>{cell(c, r)}</td>
              {/if}
            {/each}
          </tr>
        {:else}
          {#if loading}
            {#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}
              <tr class="skrow" aria-hidden="true">
                {#each spec.cols as c, k (c.key)}
                  <td><span class="sk" style:width={k ? undefined : `${44 + ((i * 17) % 24)}px`}></span></td>
                {/each}
              </tr>
            {/each}
          {:else if !errors.length}
            <tr><td class="text empty" colspan={spec.cols.length}>Nothing matches these filters.</td></tr>
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
  {#if shown.length > limit}<div><button class="btn" onclick={() => (limit += ROW_LIMIT)}>Show {Math.min(ROW_LIMIT, shown.length - limit)} more</button></div>{/if}
</div>

<style>
  .screener {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .note,
  .status,
  .error {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
  .error {
    color: var(--down);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }
  .range {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  .unit {
    color: var(--muted);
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
  input.bad {
    border-color: var(--down);
  }
  input {
    width: 56px;
    font-variant-numeric: tabular-nums;
  }
  input.q {
    width: 160px;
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
  tbody th,
  td.text {
    text-align: left;
  }
  td.text {
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .empty {
    color: var(--muted);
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
  tbody th {
    font-weight: 750;
  }
  tbody th button:hover {
    color: var(--accent);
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
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
