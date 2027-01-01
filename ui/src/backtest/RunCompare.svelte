<script lang="ts">
  import { isoDay, num, signed, stamp } from "../lib/format";
  import { pointAt, sameRange, type RunEntry } from "../lib/backtest/runLog";

  let { runs }: { runs: RunEntry[] } = $props();

  const COLORS = ["var(--accent)", "var(--ma-1)", "var(--ma-2)", "var(--ma-3)", "var(--ma-4)", "var(--ma-5)"];
  const W = 600;
  const EH = 110;
  const DH = 48;
  let hover = $state<number | null>(null);

  const byTime = $derived(sameRange(runs));
  const shape = $derived.by(() => {
    const all = runs.flatMap((r) => r.curve);
    const t0 = Math.min(...runs.map((r) => r.curve[0]?.t ?? Infinity));
    const t1 = Math.max(...runs.map((r) => r.curve[r.curve.length - 1]?.t ?? -Infinity));
    const lo = Math.min(1, ...all.map((p) => p.equity));
    const hi = Math.max(1, ...all.map((p) => p.equity));
    const maxDd = Math.max(1e-9, ...all.map((p) => p.drawdown));
    const y = (e: number) => 4 + (1 - (e - lo) / (hi - lo || 1)) * (EH - 8);
    const lines = runs.map((r) => {
      const n = r.curve.length;
      const x = (t: number, i: number) => (byTime ? ((t - t0) / (t1 - t0 || 1)) * W : (i / Math.max(1, n - 1)) * W).toFixed(1);
      return {
        eq: r.curve.map((p, i) => `${i ? "L" : "M"}${x(p.t, i)} ${y(p.equity).toFixed(1)}`).join(""),
        dd: r.curve.map((p, i) => `${i ? "L" : "M"}${x(p.t, i)} ${((p.drawdown / maxDd) * DH).toFixed(1)}`).join(""),
      };
    });
    return { t0, t1, lines, base: y(1) };
  });
  const cursorT = $derived(hover != null && byTime ? shape.t0 + hover * (shape.t1 - shape.t0) : undefined);

  function name(r: RunEntry): string {
    return r.label || `${r.symbol} ${stamp(r.time, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
  }

  function track(e: PointerEvent) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hover = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width));
  }
</script>

<section aria-label="Compare runs">
  <h3>Compare runs</h3>
  <p class="note">
    {byTime ? "Same dates: the curves line up by time." : "Different dates: each curve is stretched across the full width."}
    {#if hover != null}{cursorT != null ? isoDay(cursorT) : `${num(hover * 100, 0)}% through each run`}{/if}
  </p>
  <ul class="legend" aria-label="Compared runs">
    {#each runs as r, i (r.id)}
      {@const p = hover != null ? pointAt(r.curve, hover, cursorT) : undefined}
      <li>
        <span class="swatch" style="background: {COLORS[i]}"></span>
        {name(r)} · <strong class={r.metrics.total_return != null && r.metrics.total_return < 0 ? "down" : "up"}>{signed(r.metrics.total_return ?? 0)}%</strong>
        {#if p}<span class="muted">· Equity {signed((p.equity - 1) * 100)}% · Drawdown {p.drawdown > 0 ? "−" : ""}{num(p.drawdown * 100, 2)}%</span>{/if}
      </li>
    {/each}
  </ul>
  <div class="curve" role="presentation" onpointermove={track} onpointerleave={() => (hover = null)}>
    <svg viewBox="0 0 {W} {EH}" preserveAspectRatio="none" role="img" aria-label="Equity curves of the compared runs, starting at 100%">
      <line class="base" x1="0" x2={W} y1={shape.base} y2={shape.base} />
      {#each shape.lines as l, i (i)}<path class="eq" style="stroke: {COLORS[i]}" d={l.eq} />{/each}
      {#if hover != null}<line class="cursor" x1={hover * W} x2={hover * W} y1="0" y2={EH} />{/if}
    </svg>
    <svg class="dd" viewBox="0 0 {W} {DH}" preserveAspectRatio="none" role="img" aria-label="Drawdowns of the compared runs">
      {#each shape.lines as l, i (i)}<path class="eq" style="stroke: {COLORS[i]}" d={l.dd} />{/each}
      {#if hover != null}<line class="cursor" x1={hover * W} x2={hover * W} y1="0" y2={DH} />{/if}
    </svg>
  </div>
</section>

<style>
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .note,
  .muted {
    color: var(--muted);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .legend {
    list-style: none;
    margin: 4px 0;
    padding: 0;
  }
  .swatch {
    display: inline-block;
    width: 10px;
    height: 3px;
    margin-right: 4px;
    vertical-align: middle;
  }
  .curve {
    cursor: crosshair;
    touch-action: none;
  }
  svg {
    display: block;
    width: 100%;
    height: 110px;
    overflow: visible;
  }
  svg.dd {
    height: 48px;
    margin-top: 2px;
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
    fill: none;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
</style>
