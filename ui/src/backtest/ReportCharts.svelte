<script lang="ts">
  import { monthlyReturns, monthScale, monthShade, thin, type Report } from "../lib/backtest/backtest";
  import { tone } from "../lib/backtest/metrics";
  import { num, signed } from "../lib/format";
  import type { SessionClock } from "../lib/options/strategy";

  let { report, clock, when, hover = $bindable() }: { report: Report; clock: SessionClock; when: (t: number) => string; hover: number | null } = $props();

  const W = 600;
  const EH = 110;
  const DH = 36;
  const curve = $derived(thin(report.curve, 1200).points);
  const shape = $derived.by(() => {
    const n = curve.length;
    if (n < 2) return null;
    const lo = Math.min(1, ...curve.map((p) => p.equity));
    const hi = Math.max(1, ...curve.map((p) => p.equity));
    const maxDd = Math.max(...curve.map((p) => p.drawdown), 1e-9);
    const x = (i: number) => (i / (n - 1)) * W;
    const y = (e: number) => 4 + (1 - (e - lo) / (hi - lo || 1)) * (EH - 8);
    const line = curve.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.equity).toFixed(1)}`).join("");
    const area = `M0 0${curve.map((p, i) => `L${x(i).toFixed(1)} ${((p.drawdown / maxDd) * DH).toFixed(1)}`).join("")}L${W} 0Z`;
    return { x, line, area, base: y(1) };
  });
  const point = $derived(curve[hover ?? curve.length - 1]);
  const months = $derived(monthlyReturns(report.curve, clock));
  const monthMax = $derived(monthScale(months));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function track(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hover = Math.min(curve.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (curve.length - 1))));
  }
</script>

{#if shape && point}
  <section aria-label="Equity curve">
    <h3>Equity curve</h3>
    <p class="readout">
      {when(point.t)} · Equity <strong class={tone(point.equity - 1)}>{signed((point.equity - 1) * 100)}%</strong> · Drawdown <strong class={point.drawdown > 0 ? "down" : ""}>{point.drawdown > 0 ? "−" : ""}{num(point.drawdown * 100, 2)}%</strong>
    </p>
    <div class="curve" role="presentation" onpointermove={track} onpointerleave={() => (hover = null)}>
      <svg viewBox="0 0 {W} {EH}" preserveAspectRatio="none" role="img" aria-label="Equity curve, starting at 100%">
        <line class="base" x1="0" x2={W} y1={shape.base} y2={shape.base} />
        <path class="eq" d={shape.line} />
        {#if hover != null}<line class="cursor" x1={shape.x(hover)} x2={shape.x(hover)} y1="0" y2={EH} />{/if}
      </svg>
      <svg class="dd" viewBox="0 0 {W} {DH}" preserveAspectRatio="none" role="img" aria-label="Drawdown from the equity peak">
        <path class="under" d={shape.area} />
        {#if hover != null}<line class="cursor" x1={shape.x(hover)} x2={shape.x(hover)} y1="0" y2={DH} />{/if}
      </svg>
    </div>
  </section>
{/if}
{#if months.length}
  <section aria-label="Monthly returns">
    <h3>Monthly returns</h3>
    <table class="months">
      <thead><tr><th>Year</th>{#each MONTHS as m (m)}<th>{m}</th>{/each}<th>Year</th></tr></thead>
      <tbody>
        {#each months as row (row.year)}
          <tr>
            <th>{row.year}</th>
            {#each row.months as v, i (i)}<td style={monthShade(v, monthMax)}>{v != null ? `${signed(v)}%` : ""}</td>{/each}
            <td class={tone(row.total)}><strong>{signed(row.total)}%</strong></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
{/if}

<style>
  table {
    width: 100%;
  }
  th,
  td {
    white-space: nowrap;
  }
  th {
    border-bottom: 1px solid var(--faint);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .readout strong {
    color: inherit;
  }
  .readout .up,
  .readout .down {
    color: var(--up);
  }
  .readout .down {
    color: var(--down);
  }
  svg {
    display: block;
    overflow: visible;
  }
  svg path,
  svg line {
    vector-effect: non-scaling-stroke;
  }
  .base,
  .cursor {
    stroke: var(--faint);
    stroke-width: 1;
  }
  .cursor {
    stroke: var(--muted);
  }
  .eq {
    stroke: var(--accent);
  }
  .months {
    width: auto;
  }
  .months td {
    padding: 3px 6px;
    text-align: right;
    border: 1px solid var(--bg);
  }
  .months thead th + th {
    padding: 3px 6px;
    text-align: right;
  }
  .months td:last-child {
    border-left-color: var(--faint);
  }
</style>
