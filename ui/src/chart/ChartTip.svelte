<script lang="ts">
  import type { Brick } from "../lib/chart/charttypes";
  import type { Scene } from "../lib/chart/paint/scene";
  import { fullTime, num, price, quarterLabel, volume } from "../lib/format";
  import { hasVolume } from "../lib/instrument";
  import { displayOffset, isExtendedSession, isIntraday, zoneLabel } from "../lib/session";
  import { isHidden } from "../lib/studies/indicatorStore.svelte";
  import { patternInfo } from "../lib/studies/patternInfo";

  let { scene }: { scene: Scene } = $props();

  const tip = $derived.by(() => {
    if (scene.hover == null || !scene.chart || !scene.candles[scene.hover]) return null;
    const c = scene.candles[scene.hover];
    const x = scene.geo.x(scene.hover);
    const left = x > scene.width / 2;
    const pats = scene.show?.patterns ? (scene.marks.patternsAt.get(scene.hover) ?? []) : [];
    const chartPats = scene.show?.chart_patterns ? scene.chartPatterns.filter((p) => p.points[0].t <= c.t && c.t <= p.points[p.points.length - 1].t) : [];
    return { c, x, left, ext: isExtendedSession(scene.sessions[scene.hover]), pats, chartPats, or: scene.marks.orMarks.filter((m) => m.i === scene.hover), earn: scene.marks.earningsAt.get(scene.hover), grades: scene.marks.ratingsAt.get(scene.hover) ?? [], heads: scene.marks.newsAt.get(scene.hover) ?? [], div: scene.marks.dividendsAt.get(scene.hover), split: scene.marks.splitsAt.get(scene.hover), ins: isHidden("insiders") ? [] : (scene.data.auto.insidersAt.get(scene.hover) ?? []) };
  });
</script>

{#if tip && scene.chart}
  {@const chart = scene.chart}
  {@const { mode, zone, clock } = scene}
  <div
    class="tip"
    style:left={tip.left ? "auto" : `${tip.x + 14}px`}
    style:right={tip.left ? `${scene.width - tip.x + 14}px` : "auto"}
  >
    <div class="when">
      {fullTime(tip.c.t, displayOffset(tip.c.t, zone, clock, chart.interval), chart.interval)}{#if zone !== "exchange" && isIntraday(chart.interval)} {zoneLabel(tip.c.t, zone, clock, chart.interval)}{/if}{#if tip.ext}<span class="ext">ext</span>{/if}
    </div>
    <dl>
      {#if mode === "kagi" || mode === "linebreak"}
        <dt>From</dt><dd>{price(tip.c.o, chart.meta.currency, chart.meta.symbol)}</dd>
        <dt>To</dt><dd class={tip.c.c >= tip.c.o ? "up" : "down"}>{tip.c.c > tip.c.o ? "↑" : "↓"} {price(tip.c.c, chart.meta.currency, chart.meta.symbol)}</dd>
      {:else if mode === "pointfigure"}
        <dt>Column</dt><dd class={tip.c.c >= tip.c.o ? "up" : "down"}>{tip.c.c >= tip.c.o ? "X" : "O"} × {Math.round((tip.c.h - tip.c.l) / ((tip.c as Brick).box || 1))}</dd>
        <dt>Low</dt><dd>{price(tip.c.l, chart.meta.currency, chart.meta.symbol)}</dd>
        <dt>High</dt><dd>{price(tip.c.h, chart.meta.currency, chart.meta.symbol)}</dd>
      {:else}
      <dt>Open</dt><dd>{price(tip.c.o, chart.meta.currency, chart.meta.symbol)}</dd>
      <dt>High</dt><dd>{price(tip.c.h, chart.meta.currency, chart.meta.symbol)}</dd>
      <dt>Low</dt><dd>{price(tip.c.l, chart.meta.currency, chart.meta.symbol)}</dd>
      <dt>Close</dt><dd class={tip.c.c >= tip.c.o ? "up" : "down"}>{tip.c.c > tip.c.o ? "↑" : tip.c.c < tip.c.o ? "↓" : "→"} {price(tip.c.c, chart.meta.currency, chart.meta.symbol)}</dd>
      {/if}
      {#if hasVolume(chart.meta.symbol)}<dt>Volume</dt><dd>{volume(tip.c.v)}</dd>{/if}
    </dl>
    {#if tip.earn}
      <div class="earn">
        ● Earnings {quarterLabel(tip.earn.quarter)}{#if tip.earn.eps_actual != null}: EPS {num(tip.earn.eps_actual)}{#if tip.earn.eps_estimate != null}{" "}vs {num(tip.earn.eps_estimate)} est{/if}{/if}
      </div>
    {/if}
    {#each tip.grades as r, k (k)}
      <div class="grade">
        ● {r.firm}: {r.from && r.action !== "init" ? `${r.from} → ${r.to}` : `initiates ${r.to}`}{#if r.target != null}{" "}· PT {price(r.target, chart.meta.currency)}{/if}
      </div>
    {/each}
    {#each tip.heads as a (a.link)}
      <div class="head">● {a.title}</div>
    {/each}
    {#if tip.div != null}<div class="div">● Dividend {price(tip.div, chart.meta.currency)}</div>{/if}
    {#if tip.split}<div class="split">● Split {tip.split}</div>{/if}
    {#each tip.ins as m, k (k)}
      <div class="pat {m.buy ? 'up' : 'down'}">● {m.name} {m.buy ? "bought" : "sold"}{#if m.shares != null} {num(m.shares, 0)} shares{/if}{#if m.value != null}{" "}· ${volume(m.value)}{/if}</div>
    {/each}
    {#each tip.or as m (m.side)}
      <div class="pat {(m.kind === 'retest') === (m.side === 'up') ? 'up' : 'down'}">{m.kind === "failed" ? "✕ Failed breakout of" : "✓ Retest held at"} OR {m.side === "up" ? "high" : "low"}</div>
    {/each}
    {#each tip.pats as p (p.kind)}
      <div class="pat {p.direction === 'bullish' ? 'up' : 'down'}">{p.direction === "bullish" ? "▲" : "▼"} {p.name}</div>
      {@const info = patternInfo(p.kind)}
      {#if info}<div class="pat-info">{info.bias} · {info.text}</div>{/if}
    {/each}
    {#each tip.chartPats as p, k (k)}
      <div class="pat {p.bias === 'bullish' ? 'up' : p.bias === 'bearish' ? 'down' : ''}">{p.bias === "bullish" ? "▲" : p.bias === "bearish" ? "▼" : "•"} {p.name} <span class="pat-info">{p.confirmed ? "confirmed" : "forming"}</span></div>
      <div class="pat-info">{p.bias} · {patternInfo(p.kind)?.text}</div>
    {/each}
  </div>
{/if}

<style>
  .tip {
    position: absolute;
    top: 38px;
    pointer-events: none;
    background: var(--tooltip-bg);
    border: 1px solid var(--faint);
    box-shadow: var(--shadow);
    border-radius: 8px;
    padding: 8px 10px;
    font-size: 12px;
    min-width: 150px;
  }
  .when {
    color: var(--muted);
    margin-bottom: 4px;
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .ext {
    font-size: 11px;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--surface);
  }
  dl {
    display: grid;
    grid-template-columns: auto auto;
    gap: 1px 14px;
    margin: 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    text-align: right;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .pat {
    margin-top: 3px;
    font-weight: 600;
  }
  .pat-info {
    max-width: 260px;
    white-space: normal;
    color: var(--muted);
  }
  .earn {
    margin-top: 3px;
    font-weight: 600;
    color: var(--accent);
  }
  .grade {
    margin-top: 3px;
    font-weight: 600;
    color: var(--rating);
  }
  .div,
  .split {
    margin-top: 3px;
    font-weight: 600;
    color: var(--dividend);
  }
  .split {
    color: var(--split);
  }
  .head {
    margin-top: 3px;
    max-width: 280px;
    font-weight: 600;
    color: var(--news);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
