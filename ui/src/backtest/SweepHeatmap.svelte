<script lang="ts">
  import { num } from "../lib/format";
  import type { SweepRow } from "../lib/backtest/backtest";
  import { axisText, labelEvery, type Axis } from "../lib/backtest/sweepTune";

  type Metric = Exclude<keyof SweepRow, "values">;
  let {
    params,
    rows,
    metrics,
    show,
    onapply,
  }: {
    params: Axis[];
    rows: SweepRow[];
    metrics: readonly { key: Metric; label: string }[];
    show: (key: Metric, v: number | null | undefined) => string;
    onapply: (row: SweepRow) => void;
  } = $props();

  let metric = $state<Metric>("sharpe");
  let hover = $state<SweepRow | null>(null);
  const label = $derived(metrics.find((m) => m.key === metric)?.label ?? "");

  const heat = $derived.by(() => {
    const finite = rows.map((r) => r[metric]).filter((v): v is number => v != null && Number.isFinite(v));
    const lo = Math.min(...finite);
    const hi = Math.max(...finite);
    const key = (v: number[]) => `${v[0]}|${v[1]}`;
    const cells = new Map(rows.map((r) => [key(r.values), r]));
    const ys = [...new Set(rows.map((r) => r.values[0]))];
    const xs = [...new Set(rows.map((r) => r.values[1]))];
    const shade = (v: number | null) => {
      if (v == null || Number.isNaN(v)) return "";
      const t = hi === lo ? 0.5 : (Math.min(v, hi) - lo) / (hi - lo);
      const good = metric === "max_drawdown" ? 1 - t : t;
      return `background: color-mix(in srgb, var(${good >= 0.5 ? "--up" : "--down"}) ${Math.round(Math.abs(good - 0.5) * 140)}%, transparent)`;
    };
    return { xs, ys, rows: ys.map((y) => xs.map((x) => cells.get(key([y, x])))), shade, compact: xs.length > 10 || ys.length > 10, everyX: labelEvery(xs.length), everyY: labelEvery(ys.length, 16) };
  });

  const describe = (r: SweepRow) => `${params.map((p, i) => `${p.label} ${axisText(p, r.values[i])}`).join(", ")}: ${label} ${show(metric, r[metric])}`;
</script>

<div class="bar">
  <label>Heatmap of <select aria-label="Heatmap metric" bind:value={metric}>{#each metrics as m (m.key)}<option value={m.key}>{m.label}</option>{/each}</select></label>
  <span class="muted">rows {params[0].label}, columns {params[1].label}, {num(heat.ys.length, 0)} × {num(heat.xs.length, 0)}. Click a cell to apply it.</span>
</div>
<p class="muted" role="status">{hover ? describe(hover) : heat.compact ? "Point at a cell to read its value." : ""}</p>
<table class="heat" class:compact={heat.compact} aria-label="Sweep heatmap" onpointerleave={() => (hover = null)}>
  <thead><tr><th></th>{#each heat.xs as x, j (x)}<th scope="col">{j % heat.everyX ? "" : axisText(params[1], x)}</th>{/each}</tr></thead>
  <tbody>
    {#each heat.rows as cells, i (i)}
      <tr>
        <th scope="row">{i % heat.everyY ? "" : axisText(params[0], heat.ys[i])}</th>
        {#each cells as c, j (j)}
          <td style={heat.shade(c?.[metric] ?? null)}>
            {#if c}<button type="button" class="cell" title={describe(c)} aria-label={describe(c)} onpointerenter={() => (hover = c)} onfocus={() => (hover = c)} onclick={() => onapply(c)}>{heat.compact ? "" : show(metric, c[metric])}</button>{:else if !heat.compact}–{/if}
          </td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  .muted {
    color: var(--muted);
    margin: 2px 0;
    min-height: 1.2em;
  }
  .heat {
    border-collapse: collapse;
    margin: 4px 0 8px;
  }
  th {
    color: var(--muted);
    font-weight: 500;
    padding: 3px 10px 3px 0;
    text-align: left;
    white-space: nowrap;
  }
  td {
    padding: 0;
    text-align: center;
    border-bottom: 1px solid var(--grid);
  }
  .cell {
    width: 100%;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--text);
    font: inherit;
    padding: 3px 8px;
    cursor: pointer;
  }
  .compact th {
    padding: 0 4px 0 0;
    font-size: 11px;
    line-height: 12px;
  }
  .compact thead th {
    vertical-align: bottom;
    padding: 0;
    overflow: visible;
    max-width: 12px;
  }
  .compact td {
    border: 0;
    width: 12px;
    height: 12px;
  }
  .compact .cell {
    display: block;
    width: 12px;
    height: 12px;
    padding: 0;
  }
  .cell:hover,
  .cell:focus-visible {
    outline: 1px solid var(--text);
    outline-offset: -1px;
  }
</style>
