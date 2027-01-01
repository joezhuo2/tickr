<script lang="ts">
  import { untrack } from "svelte";
  import NotAvailable from "../ui/NotAvailable.svelte";
  import { HOURLY, dailyChart, hourlyChart } from "../lib/chart/dailyBars";
  import { dividendHistory } from "../lib/market/dividends";
  import { signed } from "../lib/format";
  import { gapStats, type GapSide } from "../lib/studies/gaps";
  import { WEEKDAY_NAMES, hourSeasonality, weekdaySeasonality, type BucketStat } from "../lib/studies/seasonality";
  import type { Chart } from "../lib/types";

  let { symbol }: { symbol: string } = $props();

  const W = 300;
  const H = 90;

  let daily = $state.raw<Chart | undefined>(undefined);
  let hourly = $state.raw<Chart | null>(null);
  let dailyError = $state<string | null>(null);
  let hourlyError = $state<string | null>(null);

  function loadDaily() {
    const sym = symbol;
    daily = undefined;
    dailyError = null;
    dailyChart(sym).then(
      (c) => sym === symbol && (daily = c),
      (e) => sym === symbol && (dailyError = String(e)),
    );
  }

  function loadHourly() {
    const sym = symbol;
    hourly = null;
    hourlyError = null;
    hourlyChart(sym).then(
      (c) => sym === symbol && (hourly = c),
      (e) => sym === symbol && (hourlyError = String(e)),
    );
  }

  $effect(() => {
    symbol;
    untrack(() => {
      loadDaily();
      loadHourly();
    });
  });

  const weekdays = $derived(daily ? weekdaySeasonality(daily.candles, daily.meta) : null);
  const hours = $derived(hourly ? hourSeasonality(hourly.candles, hourly.meta) : null);
  const gaps = $derived(daily ? gapStats(daily.candles, hourly?.candles ?? [], HOURLY.secs, daily.meta) : null);
  const dividends = $derived(daily ? dividendHistory(daily.dividends, daily.candles) : []);
  const since = $derived(daily?.candles.length ? new Date(daily.candles[0].t * 1000).getUTCFullYear() : null);

  function bars(stats: readonly BucketStat[]) {
    const extent = Math.max(1e-9, ...stats.map((s) => Math.abs(s.avg)));
    const slot = W / stats.length;
    return stats.map((s, i) => {
      const h = Math.max(1, (Math.abs(s.avg) / extent) * (H / 2 - 4));
      return { s, x: slot * i + slot * 0.15, w: slot * 0.7, y: s.avg >= 0 ? H / 2 - h : H / 2, h };
    });
  }

  function divBars(list: typeof dividends) {
    const top = Math.max(1e-9, ...list.map((d) => d.amount));
    const slot = W / Math.max(1, list.length);
    return list.map((d, i) => {
      const h = Math.max(1, (d.amount / top) * (H - 4));
      return { d, x: slot * i + slot * 0.15, w: slot * 0.7, y: H - h, h };
    });
  }

  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
  const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const mins = (m: number | null) => (m == null ? "—" : m < 90 ? `≤ ${Math.round(m)} min` : `≤ ${(m / 60).toFixed(1)} h`);
  const gapRows = (label: string, g: GapSide, intraday: boolean): [string, string][] => [
    [`${label} gaps`, String(g.count)],
    ["Filled same day", pct(g.filled, g.count)],
    ["Avg share of gap filled", g.count ? `${Math.round(g.extent)}%` : "—"],
    ...(intraday ? ([[`Avg time to fill (${g.timed} timed)`, mins(g.fillMins)]] as [string, string][]) : []),
  ];
</script>

{#if dailyError}
  <div class="msg">
    Could not load price statistics: {dailyError}
    <button class="btn" onclick={loadDaily}>Retry</button>
  </div>
{:else if daily === undefined}
  <div class="grid" aria-busy="true" aria-label="Loading price statistics">
    {#each [0, 1, 2, 3] as i (i)}
      <span class="sk" style="width: 100%; height: {H + 30}px"></span>
    {/each}
  </div>
{:else if !daily.candles.length}
  <NotAvailable {symbol} what="Price statistics" />
{:else}
  <div class="grid">
    <figure>
      <figcaption><h2>Day of week</h2><span>Avg daily return · win rate, since {since}</span></figcaption>
      {#if weekdays}
        <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="Average return by day of week">
          <line class="base" x1="0" x2={W} y1={H / 2} y2={H / 2} />
          {#each bars(weekdays) as b (b.s.key)}
            <rect class={b.s.avg >= 0 ? "up" : "down"} x={b.x} y={b.y} width={b.w} height={b.h}><title>{WEEKDAY_NAMES[b.s.key]}: {signed(b.s.avg, 2)}% avg, {Math.round(b.s.positive)}% up, {b.s.count} days</title></rect>
          {/each}
        </svg>
        <div class="axis" style="grid-template-columns: repeat({weekdays.length}, 1fr)">
          {#each weekdays as s (s.key)}<span>{WEEKDAY_NAMES[s.key]}<br />{signed(s.avg, 2)}% · {Math.round(s.positive)}%</span>{/each}
        </div>
      {:else}
        <p class="none">Not enough daily history</p>
      {/if}
    </figure>

    <figure>
      <figcaption><h2>Hour of day</h2><span>Avg bar return, exchange time · {HOURLY.label}</span></figcaption>
      {#if hours}
        <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="Average return by hour of day">
          <line class="base" x1="0" x2={W} y1={H / 2} y2={H / 2} />
          {#each bars(hours) as b (b.s.key)}
            <rect class={b.s.avg >= 0 ? "up" : "down"} x={b.x} y={b.y} width={b.w} height={b.h}><title>{b.s.key}:00: {signed(b.s.avg, 3)}% avg, {Math.round(b.s.positive)}% up, {b.s.count} bars</title></rect>
          {/each}
        </svg>
        <div class="axis" style="grid-template-columns: repeat({hours.length}, 1fr)">
          {#each hours as s (s.key)}<span>{s.key}</span>{/each}
        </div>
      {:else if hourlyError}
        <p class="none" role="alert">Could not load intraday history: {hourlyError} <button class="btn" onclick={loadHourly}>Retry</button></p>
      {:else}
        <p class="none">No intraday history</p>
      {/if}
    </figure>

    {#if gaps}
      <section>
        <h2>Gaps ≥ {gaps.threshold}%</h2>
        <p class="note">{gaps.days} sessions since {since}{gaps.intraday ? `; fill time from ${HOURLY.label}` : "; daily bars only, no fill times"}</p>
        <dl>
          {#each [...gapRows("Up", gaps.up, gaps.intraday), ...gapRows("Down", gaps.down, gaps.intraday)] as [label, value], i (i)}
            <dt>{label}</dt>
            <dd>{value}</dd>
          {/each}
        </dl>
      </section>
    {/if}

    <figure>
      <figcaption><h2>Dividends</h2><span>Per payment since {since}{dividends.at(-1)?.yield != null ? ` · trailing yield ${dividends.at(-1)!.yield!.toFixed(2)}%` : ""}</span></figcaption>
      {#if dividends.length}
        <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="Dividend per payment">
          <line class="base" x1="0" x2={W} y1={H} y2={H} />
          {#each divBars(dividends) as b (b.d.t)}
            <rect class="div" x={b.x} y={b.y} width={b.w} height={b.h}><title>{day(b.d.t)}: {b.d.amount.toFixed(4)}{b.d.yield != null ? ` · trailing yield ${b.d.yield.toFixed(2)}%` : ""}</title></rect>
          {/each}
        </svg>
        <div class="axis ends"><span>{day(dividends[0].t)}</span><span>{day(dividends.at(-1)!.t)}</span></div>
      {:else}
        <p class="none">No dividends since {since}</p>
      {/if}
    </figure>
  </div>
{/if}

<style>
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    align-content: start;
    gap: 18px 28px;
    padding: 14px 10px 8px 4px;
  }
  figure,
  section {
    margin: 0;
    min-width: 0;
  }
  figcaption {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 6px;
  }
  figcaption span,
  .note,
  .none {
    color: var(--muted);
    font-size: 11px;
    margin: 0;
  }
  .note {
    margin-bottom: 6px;
  }
  h2 {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  section h2 {
    margin-bottom: 2px;
  }
  svg {
    display: block;
    width: 100%;
    height: 90px;
    overflow: visible;
  }
  .base {
    stroke: var(--faint);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  rect.up {
    fill: var(--up);
  }
  rect.down {
    fill: var(--down);
  }
  rect.div {
    fill: var(--accent);
  }
  .axis {
    display: grid;
    margin-top: 4px;
    font-size: 11px;
    color: var(--muted);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .axis span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .axis.ends {
    display: flex;
    justify-content: space-between;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 3px 10px;
    margin: 0;
    font-size: 12px;
  }
  dt {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
