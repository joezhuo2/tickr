<script module lang="ts">
  import type { MacroRow } from "./lib/macro";

  const TTL_MS = 6 * 60 * 60 * 1000;
  const latest = new Map<string, { at: number; rows: MacroRow[] }>();
  let regions: Map<string, string> | null = null;
</script>

<script lang="ts">
  import { num, volume } from "./lib/format";
  import { colorScale, COUNTRIES_URL, GRID_COLS, GRID_ROWS, latestUrl, MACRO_INDICATORS, parseCountries, parseLatest, seqColor, TILES } from "./lib/macro";
  import { heatColor } from "./lib/heatmap";
  import { parseWbSeries, wbSeriesUrl, type WbPoint } from "./lib/econSeries";
  import { fetchJson } from "./lib/webFetch";
  import YieldCurves from "./YieldCurves.svelte";

  let { onopen }: { onopen: (symbol: string) => void } = $props();

  type SortKey = "name" | "region" | "value" | "year";
  let tab = $state<"map" | "yields">("map");
  let indicatorId = $state(MACRO_INDICATORS[0].id);
  let region = $state("");
  let rows = $state.raw<MacroRow[]>([]);
  let countries = $state.raw<Map<string, string> | null>(regions);
  let loading = $state(false);
  let error = $state<string | null>(null);
  let sortKey = $state<SortKey>("value");
  let sortDesc = $state(true);
  let picked = $state<string | null>(null);
  let history = $state.raw<WbPoint[]>([]);
  let historyError = $state<string | null>(null);
  let historyLoading = $state(false);
  let seq = 0;
  let hseq = 0;

  const indicator = $derived(MACRO_INDICATORS.find((x) => x.id === indicatorId) ?? MACRO_INDICATORS[0]);
  const regionOf = (iso: string) => countries?.get(iso) ?? "";
  const regionList = $derived(countries ? [...new Set(countries.values())].filter(Boolean).sort() : []);
  const shown = $derived(region ? rows.filter((r) => regionOf(r.iso3) === region) : rows);
  const scale = $derived(colorScale(shown.map((r) => r.value), indicator.diverging));
  const byIso = $derived(new Map(rows.map((r) => [r.iso3, r])));
  const sorted = $derived(
    [...shown].sort((a, b) => {
      const k = sortKey;
      const cmp = k === "value" || k === "year" ? a[k] - b[k] : (k === "region" ? regionOf(a.iso3) : a.name).localeCompare(k === "region" ? regionOf(b.iso3) : b.name);
      return sortDesc ? -cmp : cmp;
    }),
  );
  const pickedRow = $derived(picked ? byIso.get(picked) ?? null : null);

  function fmt(v: number): string {
    switch (indicator.unit) {
      case "%":
        return `${num(v, 1)}%`;
      case "$":
        return `$${volume(v)}`;
      case "y":
        return `${num(v, 1)} yrs`;
      default:
        return volume(v);
    }
  }

  async function load(id: string) {
    const mine = ++seq;
    error = null;
    const hit = latest.get(id);
    if (hit && Date.now() - hit.at < TTL_MS) {
      rows = hit.rows;
      return;
    }
    loading = true;
    try {
      if (!regions) regions = await fetchJson(COUNTRIES_URL).then(parseCountries).catch(() => null);
      const got = parseLatest(await fetchJson(latestUrl(id)), regions);
      if (mine !== seq) return;
      latest.set(id, { at: Date.now(), rows: got });
      countries = regions;
      rows = got;
    } catch (e) {
      if (mine === seq) error = e instanceof Error ? e.message : String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }

  async function loadHistory(iso: string, id: string) {
    const mine = ++hseq;
    historyLoading = true;
    historyError = null;
    history = [];
    try {
      const got = parseWbSeries(await fetchJson(wbSeriesUrl(iso, id, 1990))).points;
      if (mine === hseq) history = got;
    } catch (e) {
      if (mine === hseq) historyError = e instanceof Error ? e.message : String(e);
    } finally {
      if (mine === hseq) historyLoading = false;
    }
  }

  $effect(() => {
    void load(indicatorId);
  });

  $effect(() => {
    if (picked) void loadHistory(picked, indicatorId);
  });

  function sortBy(k: SortKey) {
    if (sortKey === k) sortDesc = !sortDesc;
    else {
      sortKey = k;
      sortDesc = k === "value" || k === "year";
    }
  }

  const W = 600;
  const H = 150;
  const PAD = 24;
  const hx = $derived.by(() => {
    const lo = history[0]?.year ?? 0;
    const hi = history.at(-1)?.year ?? 1;
    return (y: number) => (hi === lo ? W / 2 : PAD + ((y - lo) / (hi - lo)) * (W - 2 * PAD));
  });
  const hy = $derived.by(() => {
    const vs = history.map((p) => p.value);
    const lo = Math.min(...vs);
    const hi = Math.max(...vs);
    return (v: number) => (hi === lo ? H / 2 : H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD));
  });
  const ramp = $derived(
    indicator.diverging
      ? `linear-gradient(to right, ${heatColor(scale.lo, scale.hi)}, var(--surface), ${heatColor(scale.hi, scale.hi)})`
      : `linear-gradient(to right, ${seqColor(0)}, ${seqColor(1)})`,
  );
  const aria = (k: SortKey) => (sortKey === k ? (sortDesc ? "descending" : "ascending") : "none");
</script>

<div class="macro">
  <div class="bar">
    <div class="seg" role="group" aria-label="Macro view">
      <button class:on={tab === "map"} aria-pressed={tab === "map"} onclick={() => (tab = "map")}>Map</button>
      <button class:on={tab === "yields"} aria-pressed={tab === "yields"} onclick={() => (tab = "yields")}>Yield curves</button>
    </div>
    {#if tab === "map"}
      <label class="pick">
        Indicator
        <select bind:value={indicatorId}>
          {#each MACRO_INDICATORS as x (x.id)}<option value={x.id}>{x.label}</option>{/each}
        </select>
      </label>
      {#if regionList.length}
        <label class="pick">
          Region
          <select bind:value={region}>
            <option value="">All</option>
            {#each regionList as r (r)}<option value={r}>{r}</option>{/each}
          </select>
        </label>
      {/if}
      {#if loading}<span class="muted">Loading…</span>{/if}
    {/if}
  </div>

  {#if tab === "yields"}
    <YieldCurves {onopen} />
  {:else if error}
    <div class="msg">
      <span>Could not load World Bank data: {error}</span>
      <button class="retry" onclick={() => load(indicatorId)}>Retry</button>
    </div>
  {:else}
    <p class="note muted">{indicator.label}, latest year reported per country. Source: World Bank open data (free, annual, can lag a year or two).</p>
    {#if rows.length}
      <div class="legend" aria-hidden="true">
        <span>{fmt(scale.lo)}</span>
        <span class="ramp" style="background: {ramp}"></span>
        <span>{fmt(scale.hi)}</span>
        <span class="muted">{indicator.diverging ? "diverging around zero" : "by rank"}</span>
      </div>
      <div class="grid" role="group" aria-label="{indicator.label} world map" style="grid-template-columns: repeat({GRID_COLS}, minmax(0, 1fr)); grid-template-rows: repeat({GRID_ROWS}, auto)">
        {#each Object.entries(TILES) as [iso, [c, r]] (iso)}
          {@const row = byIso.get(iso)}
          {@const dim = !row || (region !== "" && regionOf(iso) !== region)}
          <button
            class="tile"
            class:dim
            class:on={picked === iso}
            style="grid-column: {c + 1}; grid-row: {r + 1}; background: {row && !dim ? scale.color(row.value) : 'var(--surface)'}"
            title={row ? `${row.name}: ${fmt(row.value)} (${row.year})` : `${iso}: no data`}
            aria-label={row ? `${row.name}: ${fmt(row.value)} (${row.year})` : `${iso}: no data`}
            aria-pressed={picked === iso}
            disabled={!row}
            onclick={() => (picked = picked === iso ? null : iso)}>{iso}</button
          >
        {/each}
      </div>
    {:else if !loading}
      <div class="msg">No data for this indicator.</div>
    {/if}

    {#if picked}
      <section class="hist">
        <div class="head">
          <h2>{pickedRow?.name ?? picked} · {indicator.label}</h2>
          <button class="retry" title="Open as a chart" onclick={() => onopen(`WB:${picked}:${indicator.id}`)}>Chart</button>
          <button class="retry" title="Close" aria-label="Close history" onclick={() => (picked = null)}>×</button>
        </div>
        {#if historyError}
          <div class="msg">
            <span>{historyError}</span>
            <button class="retry" onclick={() => picked && loadHistory(picked, indicatorId)}>Retry</button>
          </div>
        {:else if history.length > 1}
          <svg viewBox="0 0 {W} {H}" role="img" aria-label="{indicator.label} history for {pickedRow?.name ?? picked}">
            {#if indicator.diverging}<line x1={PAD} x2={W - PAD} y1={hy(0)} y2={hy(0)} class="zero" />{/if}
            <polyline points={history.map((p) => `${hx(p.year)},${hy(p.value)}`).join(" ")} class="line" />
            {#each history as p (p.year)}<circle cx={hx(p.year)} cy={hy(p.value)} r="2" class="dot"><title>{p.year}: {fmt(p.value)}</title></circle>{/each}
            <text x={PAD} y={H - 6}>{history[0].year}</text>
            <text x={W - PAD} y={H - 6} text-anchor="end">{history[history.length - 1].year}</text>
            <text x={PAD} y={12}>{fmt(Math.max(...history.map((p) => p.value)))}</text>
            <text x={PAD} y={H - PAD + 12}>{fmt(Math.min(...history.map((p) => p.value)))}</text>
          </svg>
        {:else if historyLoading}
          <div class="sk" style="height: 120px"></div>
        {:else}
          <div class="muted">Not enough history.</div>
        {/if}
      </section>
    {/if}

    {#if rows.length}
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th aria-sort={aria("name")}><button onclick={() => sortBy("name")}>Country</button></th>
              <th aria-sort={aria("region")}><button onclick={() => sortBy("region")}>Region</button></th>
              <th aria-sort={aria("value")}><button onclick={() => sortBy("value")}>{indicator.label}</button></th>
              <th aria-sort={aria("year")}><button onclick={() => sortBy("year")}>Year</button></th>
            </tr>
          </thead>
          <tbody>
            {#each sorted as r (r.iso3)}
              <tr class:on={picked === r.iso3}>
                <td><button class="link" onclick={() => (picked = r.iso3)}>{r.name}</button></td>
                <td class="muted">{regionOf(r.iso3)}</td>
                <td>{fmt(r.value)}</td>
                <td>{r.year}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</div>

<style>
  .macro {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px 4px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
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
  .muted {
    color: var(--muted);
  }
  .note {
    margin: 0;
    font-size: 12px;
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--muted);
  }
  .ramp {
    width: 120px;
    height: 8px;
    border-radius: 4px;
    border: 1px solid var(--faint);
  }
  .grid {
    display: grid;
    gap: 2px;
    container-type: inline-size;
  }
  .tile {
    aspect-ratio: 1;
    min-width: 0;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 3px;
    color: var(--text);
    font: inherit;
    font-size: 11px;
    line-height: 1;
    overflow: hidden;
    cursor: pointer;
  }
  .tile.dim {
    opacity: 0.35;
  }
  .tile:disabled {
    cursor: default;
  }
  @container (max-width: 880px) {
    .tile { color: transparent; }
  }
  .tile.on,
  .tile:focus-visible {
    border-color: var(--text);
  }
  .hist .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .hist h2 {
    flex: 1;
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  svg {
    width: 100%;
    height: auto;
    max-height: 200px;
    font-size: 11px;
    fill: var(--muted);
  }
  .line {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
  }
  .dot {
    fill: var(--accent);
  }
  .zero {
    stroke: var(--faint);
    stroke-dasharray: 3 3;
  }
  .scroll {
    max-height: 320px;
    overflow: auto;
    flex-shrink: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  th {
    position: sticky;
    top: 0;
    background: var(--bg);
    text-align: right;
    padding: 0;
  }
  th button {
    width: 100%;
    border: 0;
    background: none;
    padding: 4px 8px;
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    text-align: inherit;
    cursor: pointer;
  }
  td {
    text-align: right;
    padding: 3px 8px;
    border-top: 1px solid var(--faint);
    white-space: nowrap;
  }
  th:first-child,
  td:first-child,
  th:nth-child(2),
  td:nth-child(2) {
    text-align: left;
  }
  tr.on td {
    background: var(--surface);
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
  .msg {
    display: grid;
    place-content: center;
    gap: 8px;
    padding: 16px 0;
    color: var(--muted);
    text-align: center;
  }
  .retry {
    justify-self: center;
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
    color: var(--text);
  }
</style>
