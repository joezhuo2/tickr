<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { onMount, tick } from "svelte";
  import { fetchChart } from "./lib/chart/chartFetch";
  import { applyDisplay } from "./lib/ui/display";
  import { change, direction, price, span } from "./lib/format";
  import type { Palette, Quote, Theme, WatchQuote } from "./lib/types";
  import Sparkline from "./watchlist/Sparkline.svelte";

  const init: { theme: Theme; palette: Palette; symbol: string } = window.__TICKR_QUOTE__ ?? { theme: "system", palette: "standard", symbol: "" };
  const SYMBOL = /^\^?[A-Z0-9][A-Z0-9.\-=^]{0,19}$/;

  let text = $state("");
  let shown = $state<{ symbol: string; quote: Quote; closes: number[] } | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let input: HTMLInputElement | undefined = $state();

  applyDisplay(document.documentElement, init.theme, init.palette);
  onMount(() => input?.focus());

  const close = () => invoke("close_quick_quote").catch(console.warn);

  async function submit() {
    const symbol = text.trim().toUpperCase();
    if (shown && symbol === shown.symbol) return open();
    if (!SYMBOL.test(symbol)) {
      error = "Type a ticker such as AAPL";
      return;
    }
    busy = true;
    error = null;
    try {
      const [[w], chart] = await Promise.all([
        invoke<WatchQuote[]>("get_watch_quotes", { symbols: [symbol] }),
        fetchChart(symbol, { range: "1mo", interval: "1d", extended: false, secondary: true }).catch(() => null),
      ]);
      if (!w?.quote) throw new Error(w?.error ?? `No quote for ${symbol}`);
      shown = { symbol, quote: w.quote, closes: chart?.candles.map((c) => c.c).filter(Number.isFinite) ?? [] };
    } catch (e) {
      shown = null;
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
      await tick();
      input?.focus();
    }
  }

  async function open() {
    if (!shown) return;
    busy = true;
    try {
      await invoke("quick_quote_open", { symbol: shown.symbol });
    } catch (e) {
      error = String(e);
      busy = false;
    }
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    close();
  }
</script>

<svelte:window {onkeydown} />

<main>
  <form onsubmit={(e) => { e.preventDefault(); void submit(); }}>
    <input bind:this={input} bind:value={text} placeholder={init.symbol ? `Ticker, e.g. ${init.symbol}` : "Ticker"} aria-label="Ticker" spellcheck="false" autocomplete="off" disabled={busy} />
  </form>
  {#if shown}
    {@const q = shown.quote}
    <div class="head"><b>{q.symbol}</b><span class="muted">{q.name || q.exchange}</span></div>
    <div class="line">
      <span class="price num">{price(q.price, q.currency, q.symbol)}</span>
      <span class="num {direction(q.change)}">{change(q.change, q.change_pct)}</span>
      <button class="open" title="Open chart (Enter)" aria-label="Open the {q.symbol} chart" disabled={busy} onclick={open}>Open chart</button>
    </div>
    <div class="muted">Day range <span class="num">{span(q.day_low, q.day_high, q.symbol)}</span></div>
    {#if shown.closes.length >= 2}<Sparkline values={shown.closes} width={316} height={40} />{/if}
  {/if}
  {#if error}<div class="error" role="alert">{error}</div>{:else}<div class="muted small">{shown ? "Enter opens the chart · Esc closes" : busy ? "Loading…" : "Enter shows the quote · Esc closes"}</div>{/if}
</main>

<style>
  :global(html, body) {
    margin: 0;
    height: 100%;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font: 13px var(--font);
  }
  main {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    height: 100%;
    box-sizing: border-box;
    border: 1px solid var(--faint);
  }
  input {
    width: 100%;
    box-sizing: border-box;
    padding: 7px 9px;
    border: 1px solid var(--faint);
    border-radius: 7px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 15px;
    text-transform: uppercase;
    outline: none;
  }
  input:focus {
    border-color: var(--accent);
  }
  .head {
    display: flex;
    gap: 8px;
    align-items: baseline;
    white-space: nowrap;
    overflow: hidden;
  }
  .head .muted {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .price {
    font-size: 20px;
    font-weight: 650;
  }
  .num {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .open {
    margin-left: auto;
    padding: 3px 9px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .open:hover {
    border-color: var(--accent);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .flat,
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 11px;
    margin-top: auto;
  }
  .error {
    color: var(--down);
    font-size: 12px;
    margin-top: auto;
  }
</style>
