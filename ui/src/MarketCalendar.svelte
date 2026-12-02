<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { canShift, formatDay, rangeLabel, weekRange } from "./lib/calendar";
  import { volume } from "./lib/format";
  import { byDay, matches, ROW_LIMIT, weekdays, type MarketDate, type MarketKind } from "./lib/marketCalendar";

  let { today, onopen }: { today: string; onopen: (symbol: string) => void } = $props();

  let kind = $state<MarketKind>("earnings");
  let offset = $state(0);
  let query = $state("");
  let limit = $state(ROW_LIMIT);
  let rows = $state.raw<MarketDate[] | undefined>(undefined);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let seq = 0;

  const week = $derived(weekRange(today, offset));
  const visible = $derived((rows ?? []).filter((r) => matches(r, query)));
  const days = $derived(byDay(visible.slice(0, limit)));

  async function load(k: MarketKind, start: string, force = false) {
    const mine = ++seq;
    loading = true;
    error = null;
    if (!force) rows = undefined;
    limit = ROW_LIMIT;
    try {
      const got = await Promise.all(weekdays(start).map((date) => invoke<MarketDate[]>("get_market_calendar", { kind: k, date, force })));
      if (mine === seq) rows = got.flat();
    } catch (e) {
      if (mine === seq) error = String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }

  $effect(() => {
    void load(kind, week.start);
  });

  const dayLabel = (d: string) => (d === today ? "Today" : formatDay(d, { weekday: "short", month: "short", day: "numeric" }));
  const timeLabel = (t: MarketDate["time"]) => (t === "pre" ? "Before open" : t === "after" ? "After close" : null);
</script>

<div class="bar">
  <div class="weeks">
    <button class="btn icon" aria-label="Previous week" title="Previous week" disabled={!canShift(week.start, today, -1)} onclick={() => offset--}>‹</button>
    <span class="range" title="Seven days from {week.start}">{rangeLabel(week)}</span>
    <button class="btn icon" aria-label="Next week" title="Next week" disabled={!canShift(week.start, today, 1)} onclick={() => offset++}>›</button>
    <button class="btn" disabled={offset === 0} onclick={() => (offset = 0)}>Today</button>
  </div>
  <div class="weeks">
    <div class="seg" role="group" aria-label="Show">
      <button class:on={kind === "earnings"} aria-pressed={kind === "earnings"} onclick={() => (kind = "earnings")}>Earnings</button>
      <button class:on={kind === "dividends"} aria-pressed={kind === "dividends"} onclick={() => (kind = "dividends")}>Ex-dividend</button>
    </div>
    <input class="filter" type="search" placeholder="Filter symbol or name" aria-label="Filter symbol or name" bind:value={query} />
    <button class="btn" disabled={loading} onclick={() => load(kind, week.start, true)}>{loading ? "Refreshing…" : "Refresh"}</button>
  </div>
</div>
{#if rows === undefined && error}
  <div class="msg">
    Could not load the market calendar: {error}
    <button class="btn" onclick={() => load(kind, week.start)}>Retry</button>
  </div>
{:else if rows === undefined}
  <div class="list" aria-busy="true" aria-label="Loading market calendar">
    {#each [0, 1, 2, 3, 4, 5] as i (i)}
      <div class="row">
        <span class="sk" style="width: {40 + ((i * 17) % 25)}%; height: 13px"></span>
        <span class="sk" style="width: 140px; height: 10px; margin-top: 6px"></span>
      </div>
    {/each}
  </div>
{:else}
  <p class="sub muted">
    {visible.length} {kind === "earnings" ? "earnings reports" : "ex-dividend dates"} · Nasdaq calendar{#if visible.length > limit} · showing {limit}{/if}
  </p>
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#if days.length === 0}
    <div class="msg">{rows.length === 0 ? `Nothing listed for ${rangeLabel(week)}` : "Nothing matches the filter"}</div>
  {:else}
    <div class="list">
      {#each days as d (d.key)}
        <h3 class="day">{dayLabel(d.key)}</h3>
        <ul>
          {#each d.items as r (r.symbol + r.date)}
            <li>
              <button class="row" title="Open {r.symbol}" onclick={() => onopen(r.symbol)}>
                <span class="title">{r.symbol} <span class="muted name">{r.name}</span></span>
                <span class="meta">
                  {#if timeLabel(r.time)}<span>{timeLabel(r.time)}</span>{/if}
                  {#if r.eps_estimate != null}<span>EPS estimate <b>{r.eps_estimate.toFixed(2)}</b></span>{/if}
                  {#if r.market_cap != null}<span>Market cap <b>{volume(r.market_cap)}</b></span>{/if}
                  {#if r.amount != null}<span>Dividend <b>{r.amount.toFixed(r.amount < 0.1 ? 4 : 2)}</b></span>{/if}
                  {#if r.pay_date}<span>Paid {formatDay(r.pay_date)}</span>{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/each}
      {#if visible.length > limit}
        <button class="btn more" onclick={() => (limit += ROW_LIMIT)}>Show {Math.min(ROW_LIMIT, visible.length - limit)} more</button>
      {/if}
    </div>
  {/if}
{/if}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
    font-size: 11.5px;
  }
  .weeks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .range {
    min-width: 120px;
    text-align: center;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .btn {
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
  }
  .btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .btn.icon {
    padding: 0 9px;
    font-size: 15px;
    line-height: 20px;
  }
  .btn.more {
    margin: 8px;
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
    padding: 2px 10px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .filter {
    width: 160px;
    padding: 3px 8px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
  .btn:focus-visible,
  .seg button:focus-visible,
  .row:focus-visible,
  .filter:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .sub {
    margin: 4px 0 0;
    font-size: 11.5px;
  }
  .muted {
    color: var(--muted);
  }
  .name {
    font-weight: 400;
  }
  .list {
    flex: 1;
    min-height: 0;
    margin: 6px 0 0;
    padding: 0 6px 0 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .list ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--faint);
  }
  h3.day {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0;
    padding: 8px 8px 4px;
    background: var(--bg);
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
    padding: 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  button.row {
    cursor: pointer;
  }
  button.row:hover,
  button.row:focus-visible {
    background: var(--surface);
  }
  .title {
    font-weight: 600;
  }
  .meta {
    font-size: 11.5px;
    color: var(--muted);
  }
  .meta > span + span {
    margin-left: 10px;
  }
  .meta b {
    color: var(--text);
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .err {
    margin: 4px 0;
    color: var(--down);
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
  .msg .btn {
    justify-self: center;
  }
</style>
