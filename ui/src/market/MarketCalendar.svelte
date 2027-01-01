<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { canShift, formatDay, rangeLabel, weekRange } from "../lib/market/calendar";
  import { volume } from "../lib/format";
  import { byDay, matches, mergeDays, ROW_LIMIT, weekdays, type MarketDate, type MarketKind } from "../lib/market/marketCalendar";

  let { today, onopen }: { today: string; onopen: (symbol: string) => void } = $props();

  let kind = $state<MarketKind>("earnings");
  let offset = $state(0);
  let query = $state("");
  let limit = $state(ROW_LIMIT);
  let rows = $state.raw<MarketDate[] | undefined>(undefined);
  let error = $state<string | null>(null);
  let failed = $state<string[]>([]);
  let loading = $state(false);
  let seq = 0;

  const week = $derived(weekRange(today, offset));
  const visible = $derived((rows ?? []).filter((r) => matches(r, query)));
  const days = $derived(byDay(visible.slice(0, limit)));

  async function load(k: MarketKind, start: string, force = false) {
    const mine = ++seq;
    loading = true;
    error = null;
    const dates = weekdays(start);
    const done = await Promise.allSettled(dates.map((date) => invoke<MarketDate[]>("get_market_calendar", { kind: k, date, force })));
    if (mine !== seq) return;
    ({ rows, failed, error } = mergeDays(dates, done, rows));
    loading = false;
  }

  $effect(() => {
    rows = undefined;
    limit = ROW_LIMIT;
    void load(kind, week.start);
  });

  const dayLabel = (d: string) => (d === today ? "Today" : formatDay(d, { weekday: "short", month: "short", day: "numeric" }));
  const timeLabel = (t: MarketDate["time"]) => (t === "pre" ? "Before open" : t === "after" ? "After close" : null);
</script>

<div class="bar agenda">
  <div class="weeks">
    <button class="btn icon" aria-label="Previous week" title="Previous week" disabled={!canShift(week.start, today, -1)} onclick={() => offset--}><Icon name="back" /></button>
    <span class="range" title="Seven days from {week.start}">{rangeLabel(week)}</span>
    <button class="btn icon" aria-label="Next week" title="Next week" disabled={!canShift(week.start, today, 1)} onclick={() => offset++}><Icon name="next" /></button>
    <button class="btn" disabled={offset === 0} onclick={() => (offset = 0)}>Today</button>
  </div>
  <div class="weeks">
    <div class="seg seg-box" role="group" aria-label="Show">
      <button class:on={kind === "earnings"} aria-pressed={kind === "earnings"} onclick={() => (kind = "earnings")}>Earnings</button>
      <button class:on={kind === "dividends"} aria-pressed={kind === "dividends"} onclick={() => (kind = "dividends")}>Ex-dividend</button>
    </div>
    <input class="filter" type="search" placeholder="Filter symbol or name" aria-label="Filter symbol or name" bind:value={query} />
    <button class="btn icon" title="Refresh" aria-label="Refresh" aria-busy={loading} disabled={loading} onclick={() => load(kind, week.start, true)}><Icon name="refresh" /></button>
  </div>
</div>
{#if rows === undefined && error}
  <div class="msg msg-mid agenda">
    Could not load the market calendar: {error}
    <button class="btn" onclick={() => load(kind, week.start)}>Retry</button>
  </div>
{:else if rows === undefined}
  <div class="list agenda" aria-busy="true" aria-label="Loading market calendar">
    {#each [0, 1, 2, 3, 4, 5] as i (i)}
      <div class="row">
        <span class="sk" style="width: {40 + ((i * 17) % 25)}%; height: 13px"></span>
        <span class="sk" style="width: 140px; height: 10px; margin-top: 6px"></span>
      </div>
    {/each}
  </div>
{:else}
  <p class="sub muted agenda">
    {visible.length} {kind === "earnings" ? "earnings reports" : "ex-dividend dates"} · Nasdaq calendar{#if visible.length > limit}{" "}· showing {limit}{/if}
  </p>
  {#if error}<p class="err agenda" role="alert">Could not load {failed.map(dayLabel).join("; ")}: {error} <button class="btn" onclick={() => load(kind, week.start)}>Retry</button></p>{/if}
  {#if days.length === 0}
    <div class="msg msg-mid agenda">{rows.length === 0 ? `Nothing listed for ${rangeLabel(week)}` : "Nothing matches the filter"}</div>
  {:else}
    <div class="list agenda">
      {#each days as d (d.key)}
        <h3 class="day">{dayLabel(d.key)}</h3>
        <ul>
          {#each d.items as r, i (i)}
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
    flex-wrap: wrap;
  }
  .range {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .btn.more {
    margin: 8px;
  }
  .seg button:focus-visible,
  .row:focus-visible,
  .filter:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .muted {
    color: var(--muted);
  }
  li + li {
    border-top: 1px solid var(--faint);
  }
  .row {
    padding: 8px;
  }
  .title {
    font-weight: 600;
  }
  .meta > span + span {
    margin-left: 10px;
  }
</style>
