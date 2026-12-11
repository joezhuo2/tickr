<script module lang="ts">
  import type { Series } from "./lib/yieldCurve";

  const TTL_MS = 60 * 60 * 1000;
  let cached: { at: number; us: Series; oecd: Series; ecb: Series; errors: string[] } | null = null;
</script>

<script lang="ts">
  import { isoDay, num } from "./lib/format";
  import { fetchPublic } from "./lib/webFetch";
  import { buildCurve, ecbUrl, ECB_TENORS, fetchFredIds, longId, oecdCurve, OECD_ECONOMIES, parseEcbCsv, shortId, toSeries, US_TENORS, yieldRow, type Curve } from "./lib/yieldCurve";

  let { onopen }: { onopen: (symbol: string) => void } = $props();

  const COLORS = ["var(--accent)", "var(--ma-1)", "var(--ma-2)", "var(--ma-3)", "var(--ma-4)", "var(--ma-5)"];
  const BATCH = 22;
  type SortKey = "name" | "m3" | "y10" | "spread";

  let data = $state.raw(cached);
  let loading = $state(false);
  let selected = $state<string[]>(["US"]);
  let sortKey = $state<SortKey>("spread");
  let sortDesc = $state(false);

  const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  async function load(force = false) {
    if (!force && cached && Date.now() - cached.at < TTL_MS) {
      data = cached;
      return;
    }
    loading = true;
    const start = new Date(Date.now() - 430 * 86_400_000).toISOString().slice(0, 10);
    const oecdIds = OECD_ECONOMIES.flatMap(([cc]) => [shortId(cc), longId(cc)]);
    const chunks = Array.from({ length: Math.ceil(oecdIds.length / BATCH) }, (_, i) => oecdIds.slice(i * BATCH, (i + 1) * BATCH));
    const [us, ecb, ...oecd] = await Promise.allSettled([
      fetchFredIds(US_TENORS.map(([id]) => id), start),
      fetchPublic(ecbUrl()).then(parseEcbCsv),
      ...chunks.map((ids) => fetchFredIds(ids, start)),
    ]);
    const errors: string[] = [];
    if (us.status === "rejected") errors.push(`US Treasury (FRED): ${msg(us.reason)}`);
    if (ecb.status === "rejected") errors.push(`Euro area curve (ECB): ${msg(ecb.reason)}`);
    const failed = oecd.filter((r) => r.status === "rejected");
    if (failed.length) errors.push(`OECD rates (FRED): ${msg((failed[0] as PromiseRejectedResult).reason)}`);
    cached = {
      at: Date.now(),
      us: us.status === "fulfilled" ? toSeries(us.value) : new Map(),
      ecb: ecb.status === "fulfilled" ? (ecb.value as Series) : new Map(),
      oecd: toSeries(oecd.flatMap((r) => (r.status === "fulfilled" ? r.value : []))),
      errors,
    };
    if (errors.length) cached.at = 0;
    data = cached;
    loading = false;
  }

  $effect(() => {
    void load();
  });

  const curves = $derived.by<Curve[]>(() => {
    if (!data) return [];
    return [
      buildCurve("US", "United States", "US Treasury via FRED, daily", data.us, US_TENORS),
      buildCurve("EA-ECB", "Euro area AAA curve", "ECB, daily", data.ecb, ECB_TENORS),
      ...OECD_ECONOMIES.map(([cc, name]) => oecdCurve(cc, name, data!.oecd)),
    ].filter((c) => c.points.some((p) => p.now != null));
  });
  const symbolOf = (id: string) => (id === "US" ? "FRED:DGS10" : id === "EA-ECB" ? "" : `FRED:${longId(id)}`);
  const rows = $derived(curves.map((c) => yieldRow(c, symbolOf(c.id))));
  const sorted = $derived(
    [...rows].sort((a, b) => {
      if (sortKey === "name") return (sortDesc ? -1 : 1) * a.name.localeCompare(b.name);
      const x = a[sortKey];
      const y = b[sortKey];
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return sortDesc ? y - x : x - y;
    }),
  );
  const plotted = $derived(selected.map((id) => curves.find((c) => c.id === id)).filter((c): c is Curve => !!c));
  const single = $derived(plotted.length === 1 ? plotted[0] : null);

  function toggle(id: string) {
    selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id].slice(-COLORS.length);
  }
  function sortBy(k: SortKey) {
    if (sortKey === k) sortDesc = !sortDesc;
    else {
      sortKey = k;
      sortDesc = k !== "name" && k !== "spread";
    }
  }
  const aria = (k: SortKey) => (sortKey === k ? (sortDesc ? "descending" : "ascending") : "none");

  const W = 600;
  const H = 200;
  const PAD = 28;
  const TICKS = US_TENORS.filter(([, l]) => ["1M", "3M", "1Y", "2Y", "5Y", "10Y", "30Y"].includes(l));
  const lx = (years: number) => Math.log(years);
  const xmin = lx(1 / 12);
  const xmax = lx(30);
  const sx = (years: number) => PAD + ((lx(years) - xmin) / (xmax - xmin)) * (W - 2 * PAD);
  type Line = { key: string; color: string; dash: string; label: string; pts: { years: number; label: string; v: number }[] };
  const lines = $derived.by<Line[]>(() => {
    const pick = (c: Curve, f: "now" | "m1" | "y1") => c.points.flatMap((p) => (p[f] == null ? [] : [{ years: p.years, label: p.label, v: p[f]! }]));
    if (single) {
      return [
        { key: "y1", color: "var(--muted)", dash: "2 4", label: "1 year ago", pts: pick(single, "y1") },
        { key: "m1", color: "var(--ma-1)", dash: "6 4", label: "1 month ago", pts: pick(single, "m1") },
        { key: "now", color: "var(--accent)", dash: "", label: single.asOf ? `Latest (${isoDay(single.asOf)})` : "Latest", pts: pick(single, "now") },
      ].filter((l) => l.pts.length);
    }
    return plotted.map((c, i) => ({ key: c.id, color: COLORS[i % COLORS.length], dash: "", label: c.name, pts: pick(c, "now") }));
  });
  const ys = $derived(lines.flatMap((l) => l.pts.map((p) => p.v)));
  const ylo = $derived(ys.length ? Math.min(0, ...ys) : 0);
  const yhi = $derived(ys.length ? Math.max(...ys) : 1);
  const sy = (v: number) => (yhi === ylo ? H / 2 : H - PAD - ((v - ylo) / (yhi - ylo)) * (H - 2 * PAD));
  const pct = (v: number | null) => (v == null ? "—" : `${num(v, 2)}%`);
</script>

<div class="yc">
  <p class="note muted">
    United States: full Treasury curve (FRED, daily). Euro area: AAA government spot curve (ECB, daily). Other economies: 3-month interbank and 10-year government yields only (OECD via FRED, monthly). Free public data; blanks mean the source has no series.
  </p>
  {#if data?.errors.length}
    <div class="warn">
      {#each data.errors as e (e)}<span>{e}</span>{/each}
      <button class="retry" disabled={loading} onclick={() => load(true)}>Retry</button>
    </div>
  {/if}
  {#if !data && loading}
    <div class="sk" style="height: 180px"></div>
  {:else if curves.length}
    <section>
      <div class="legend">
        {#each lines as l (l.key)}<span><i style="border-color: {l.color}; border-top-style: {l.dash ? 'dashed' : 'solid'}"></i>{l.label}</span>{/each}
        {#if single}<span class="muted">{single.source}</span>{/if}
        {#if loading}<span class="muted">Loading…</span>{/if}
      </div>
      {#if lines.length}
        <svg viewBox="0 0 {W} {H}" role="img" aria-label="Yield curves: {plotted.map((c) => c.name).join(', ')}">
          {#if ylo < 0}<line x1={PAD} x2={W - PAD} y1={sy(0)} y2={sy(0)} class="zero" />{/if}
          {#each TICKS as [, label, years] (label)}
            <line x1={sx(years)} x2={sx(years)} y1={PAD / 2} y2={H - PAD} class="grid" />
            <text x={sx(years)} y={H - 8} text-anchor="middle">{label}</text>
          {/each}
          <text x={4} y={sy(yhi) + 4}>{pct(yhi)}</text>
          <text x={4} y={sy(ylo) + 4}>{pct(ylo)}</text>
          {#each lines as l (l.key)}
            <polyline points={l.pts.map((p) => `${sx(p.years)},${sy(p.v)}`).join(" ")} style="stroke: {l.color}" stroke-dasharray={l.dash || undefined} class="line" />
            {#each l.pts as p (p.label)}<circle cx={sx(p.years)} cy={sy(p.v)} r="2.5" style="fill: {l.color}"><title>{l.label} {p.label}: {pct(p.v)}</title></circle>{/each}
          {/each}
        </svg>
      {:else}
        <div class="muted">Pick one or more economies in the table to draw their curves.</div>
      {/if}
    </section>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Show</th>
            <th aria-sort={aria("name")}><button onclick={() => sortBy("name")}>Economy</button></th>
            <th aria-sort={aria("m3")}><button onclick={() => sortBy("m3")}>3M</button></th>
            <th aria-sort={aria("y10")}><button onclick={() => sortBy("y10")}>10Y</button></th>
            <th aria-sort={aria("spread")}><button onclick={() => sortBy("spread")}>10Y − 3M</button></th>
            <th>Inverted</th>
            <th>As of</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each sorted as row (row.id)}
            <tr>
              <td><input type="checkbox" aria-label="Show {row.name}" checked={selected.includes(row.id)} onchange={() => toggle(row.id)} /></td>
              <td>{row.name}</td>
              <td>{pct(row.m3)}</td>
              <td>{pct(row.y10)}</td>
              <td class={row.spread == null ? "" : row.spread < 0 ? "down" : "up"}>{row.spread == null ? "—" : `${row.spread >= 0 ? "+" : "−"}${num(Math.abs(row.spread), 2)}`}</td>
              <td>{row.inverted ? "Yes" : ""}</td>
              <td class="muted">{row.asOf ? isoDay(row.asOf) : "—"}</td>
              <td>{#if row.symbol}<button class="retry" title="Chart the 10-year yield" onclick={() => onopen(row.symbol)}>Chart</button>{/if}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if !loading}
    <div class="msg">
      <span>No yield data could be loaded.</span>
      <button class="retry" onclick={() => load(true)}>Retry</button>
    </div>
  {/if}
</div>

<style>
  .yc {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .note {
    margin: 0;
    font-size: 12px;
  }
  .muted {
    color: var(--muted);
  }
  .warn {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--warn-bg);
    color: var(--warn-text);
    font-size: 12px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 11px;
  }
  .legend i {
    display: inline-block;
    width: 14px;
    margin-right: 4px;
    vertical-align: middle;
    border-top: 2px solid;
  }
  svg {
    width: 100%;
    height: auto;
    max-height: 260px;
    font-size: 11px;
    fill: var(--muted);
  }
  .line {
    fill: none;
    stroke-width: 2;
  }
  .grid {
    stroke: var(--grid);
  }
  .zero {
    stroke: var(--faint);
    stroke-dasharray: 3 3;
  }
  .scroll {
    max-height: 360px;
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
    color: var(--muted);
    font-weight: 600;
    text-align: right;
    padding: 4px 8px;
  }
  th:has(button) {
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
  th:nth-child(-n + 2),
  td:nth-child(-n + 2) {
    text-align: left;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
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
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 6px;
    padding: 2px 8px;
    cursor: pointer;
    color: var(--text);
    font: inherit;
    font-size: 11px;
  }
</style>
