<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { fetchChart } from "../lib/chart/chartFetch";
  import { direction, num, signed, volume } from "../lib/format";
  import { dayChange, relativeStrength, SECTOR_ETF, type Strength } from "../lib/market/peers";
  import type { Candle, HeatQuote } from "../lib/types";

  let { symbol, onopen }: { symbol: string; onopen: (symbol: string) => void } = $props();

  let peers = $state.raw<HeatQuote[] | undefined>(undefined);
  let error = $state<string | null>(null);
  let strength = $state.raw<Strength[] | null>(null);
  let strengthError = $state<string | null>(null);
  let etfDay = $state<number | null>(null);
  let seq = 0;

  const me = $derived(symbol.toUpperCase());
  const sector = $derived(peers?.find((p) => p.symbol === me)?.sector ?? null);
  const etf = $derived(sector ? (SECTOR_ETF[sector] ?? null) : null);
  const sorted = $derived([...(peers ?? [])].sort((a, b) => b.market_cap - a.market_cap));

  const daily = (s: string): Promise<Candle[]> => fetchChart(s, { range: "2y", interval: "1d", extended: false, secondary: true }).then((c) => c.candles);

  async function load(sym: string) {
    const mine = ++seq;
    peers = undefined;
    error = null;
    strength = null;
    strengthError = null;
    etfDay = null;
    try {
      const got = await invoke<HeatQuote[]>("get_peers", { symbol: sym });
      if (mine !== seq) return;
      peers = got;
      const s = got.find((p) => p.symbol === sym.toUpperCase())?.sector;
      const fund = s ? SECTOR_ETF[s] : undefined;
      if (!fund) return;
      const [a, b] = await Promise.all([daily(sym), daily(fund)]);
      if (mine !== seq) return;
      strength = relativeStrength(a, b);
      etfDay = dayChange(b);
    } catch (e) {
      if (mine !== seq) return;
      if (peers === undefined) error = String(e);
      else strengthError = String(e);
    }
  }

  $effect(() => {
    void load(symbol);
  });

  const pct = (v: number | null | undefined) => (v == null ? "—" : `${signed(v)}%`);
</script>

<section class="peers">
  <h2>Sector peers{#if sector}{" "}· {sector}{/if}</h2>
  {#if error}
    <p class="muted">Could not load peers: {error} <button class="btn" onclick={() => load(symbol)}>Retry</button></p>
  {:else if peers === undefined}
    <span class="sk" style="width: 100%; height: 12px" aria-busy="true" aria-label="Loading peers"></span>
  {:else if !sector}
    <p class="muted">Sector peers are not available for {symbol}: it is not in the S&amp;P 500 sector list.</p>
  {:else}
    {#if etf}
      <h3>Relative strength vs {etf}</h3>
      {#if strength}
        <div class="rs">
          {#each strength as r (r.label)}
            <div class="cell" title="{me} {pct(r.symbol)} vs {etf} {pct(r.etf)} over {r.label}">
              <span class="muted">{r.label}</span>
              <b class={direction(r.relative)}>{pct(r.relative)}</b>
            </div>
          {/each}
        </div>
      {:else if strengthError}
        <p class="muted">Could not load the price history: {strengthError} <button class="btn" onclick={() => load(symbol)}>Retry</button></p>
      {:else}
        <span class="sk" style="width: 60%; height: 12px"></span>
      {/if}
    {/if}
    <div class="table">
      <div class="row head">
        <span>Symbol</span>
        <span class="r">Price</span>
        <span class="r">Chg</span>
        <span class="r">Mkt cap</span>
        <span class="r" title="Day change minus {etf ?? 'the sector ETF'}'s day change">vs {etf ?? "ETF"}</span>
      </div>
      <div class="body">
        {#each sorted as p (p.symbol)}
          {@const rel = etfDay == null ? null : p.change_pct - etfDay}
          <button class="row" class:me={p.symbol === me} title="Open {p.name} ({p.symbol})" aria-label="Open {p.name} ({p.symbol})" onclick={() => onopen(p.symbol)}>
            <span class="name"><b>{p.symbol}</b> {p.name}</span>
            <span class="r">{num(p.price)}</span>
            <span class="r {direction(p.change_pct)}">{pct(p.change_pct)}</span>
            <span class="r">{volume(p.market_cap)}</span>
            <span class="r {direction(rel)}">{pct(rel)}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</section>

<style>
  .peers {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 4px 10px 12px 4px;
    font-size: 12px;
  }
  h2,
  h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  h3 {
    font-size: 11px;
    margin-top: 4px;
  }
  .muted {
    color: var(--muted);
  }
  p {
    margin: 0;
  }
  .rs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 120px));
    gap: 8px;
  }
  .cell {
    display: flex;
    flex-direction: column;
    gap: 1px;
    font-variant-numeric: tabular-nums;
  }
  .table {
    display: flex;
    flex-direction: column;
    margin-top: 4px;
  }
  .body {
    max-height: 320px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 72px 64px 64px 64px;
    gap: 8px;
    align-items: baseline;
    width: 100%;
    padding: 3px 6px;
    border: 0;
    border-radius: 5px;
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
  .row.me {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }
  .head {
    color: var(--muted);
    font-size: 11px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name b {
    font-weight: 650;
  }
  .r {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
