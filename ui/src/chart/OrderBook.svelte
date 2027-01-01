<script lang="ts">
  import { Channel, invoke } from "@tauri-apps/api/core";
  import { untrack } from "svelte";
  import { DEFAULT_STEP, bookDigits, bookRows, bookSteps, decimals, failText, spreadOf, stepScale, type DepthFrame, type LiveBook, type Row } from "../lib/chart/depth";
  import { compactSize } from "../lib/chart/footprint";
  import { num } from "../lib/format";
  import { isCrypto } from "../lib/links";

  let { symbol, price = null }: { symbol: string; price?: number | null } = $props();

  const ROW = 20;
  const MIN_ROWS = 5;
  const MAX_ROWS = 40;

  let visible = $state(!document.hidden);
  let book = $state.raw<LiveBook | null>(null);
  let status = $state<"live" | "retrying" | "failed">("live");
  let error = $state("");
  let attempt = $state(0);
  let scale = $state<number | null>(null);
  let pick = $state(DEFAULT_STEP);
  let height = $state(0);
  let live: { id: number; step: number } | null = null;

  const crypto = $derived(isCrypto(symbol));
  const base = $derived(symbol.toUpperCase().split("-")[0]);
  const steps = $derived(scale ? bookSteps(scale) : []);
  const step = $derived(pick < 0 ? 0 : (steps[pick] ?? 0));
  const count = $derived(Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.floor((height - ROW * 2.5) / 2 / ROW))));
  const asks = $derived(book ? bookRows(book.asks, count) : []);
  const bids = $derived(book ? bookRows(book.bids, count) : []);
  const peak = $derived(Math.max(asks.at(-1)?.total ?? 0, bids.at(-1)?.total ?? 0));
  const spread = $derived(book && spreadOf(book));
  const digits = $derived(book ? bookDigits(book, step) : 2);

  $effect(() => {
    void symbol;
    book = null;
    scale = null;
  });

  $effect(() => {
    if (scale == null) scale = stepScale(price);
  });

  $effect(() => {
    void attempt;
    if (!crypto || !visible) return;
    const sym = symbol.toUpperCase();
    const id = Date.now();
    let open = true;
    const fail = (message: string) => {
      status = "failed";
      error = failText(sym, message);
    };
    const channel = new Channel<DepthFrame>((frame) => {
      if (!open) return;
      if (frame.state === "failed") return fail(frame.message);
      status = frame.state;
      if (frame.state !== "live") return;
      book = frame;
      if (scale == null) scale = stepScale(frame.bid ?? frame.ask);
    });
    status = "live";
    live = { id, step: untrack(() => step) };
    invoke("depth_open", { ...live, symbol: sym, onFrame: channel }).catch((e) => open && fail(String(e)));
    return () => {
      open = false;
      live = null;
      invoke("depth_close", { id }).catch(console.warn);
    };
  });

  $effect(() => {
    if (step === live?.step || !live) return;
    live.step = step;
    invoke("depth_step", { ...live }).catch(console.warn);
  });
</script>

<svelte:document onvisibilitychange={() => (visible = !document.hidden)} />

{#snippet row(r: Row, side: "bid" | "ask")}
  <tr class={side}>
    <td class="price">{num(r.price, digits)}</td>
    <td>{compactSize(r.size)}</td>
    <td class="total"><span class="bar" style:transform="scaleX({peak > 0 ? r.total / peak : 0})"></span><span>{compactSize(r.total)}</span></td>
  </tr>
{/snippet}

{#if !crypto}
  <div class="msg">
    <strong>No order book for {symbol}</strong>
    <span>It works for crypto pairs that trade on Coinbase, such as BTC-USD. Stock and futures depth needs paid data.</span>
  </div>
{:else if status === "failed"}
  <div class="msg" role="alert">
    <span>{error}</span>
    <button class="btn" onclick={() => attempt++}>Retry</button>
  </div>
{:else}
  <div class="book">
    <header>
      <h2>Order book</h2>
      <span class="note" role="status">{status === "retrying" ? "Reconnecting…" : ""}</span>
      <label>
        Group
        <select aria-label="Group prices by" title="Group prices by" value={pick} onchange={(e) => (pick = Number(e.currentTarget.value))}>
          <option value={-1}>Exact</option>
          {#each steps as s, i (i)}<option value={i}>{num(s, decimals(s))}</option>{/each}
        </select>
      </label>
    </header>
    <div class="body" bind:clientHeight={height} class:old={status === "retrying"}>
      {#if !book}
        <div class="msg" role="status">{status === "retrying" ? "Could not reach Coinbase. Trying again…" : "Loading order book…"}</div>
      {:else if !asks.length && !bids.length}
        <div class="msg" role="status">No open orders for {symbol}</div>
      {:else}
        <table aria-label="{symbol} order book from Coinbase">
          <thead><tr><th scope="col">Price</th><th scope="col">Size ({base})</th><th scope="col">Total ({base})</th></tr></thead>
          <tbody aria-label="Asks">{#each [...asks].reverse() as r, i (i)}{@render row(r, "ask")}{/each}</tbody>
          <tbody>
            <tr class="spread">
              <th colspan="3" scope="rowgroup">{#if spread}Spread <strong>{num(spread.value, Math.max(2, decimals(Number(spread.value.toPrecision(2)))))}</strong> ({num(spread.pct, 3)}%){:else}No spread{/if}</th>
            </tr>
          </tbody>
          <tbody aria-label="Bids">{#each bids as r, i (i)}{@render row(r, "bid")}{/each}</tbody>
        </table>
      {/if}
    </div>
  </div>
{/if}

<style>
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 8px;
    padding: 0 24px;
    color: var(--muted);
    text-align: center;
  }
  .msg strong {
    color: var(--text);
    font-weight: 600;
  }
  .msg span {
    max-width: 38ch;
  }
  .book {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 4px 10px 8px 4px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 8px;
  }
  h2 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }
  .note {
    flex: 1;
    color: var(--muted);
    font-size: 12px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12px;
  }
  select {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px;
    font-size: 12px;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .body.old table {
    opacity: 0.5;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  tr {
    height: 20px;
  }
  th,
  td {
    padding: 0 8px;
    line-height: 20px;
    text-align: right;
    white-space: nowrap;
  }
  thead th {
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
  }
  th:first-child,
  td:first-child {
    text-align: left;
  }
  .bid .price {
    color: var(--up);
  }
  .ask .price {
    color: var(--down);
  }
  .total {
    position: relative;
  }
  .total span:last-child {
    position: relative;
  }
  .bar {
    position: absolute;
    inset: 1px 0;
    transform-origin: right;
    opacity: 0.18;
  }
  .bid .bar {
    background: var(--up);
  }
  .ask .bar {
    background: var(--down);
  }
  .spread th {
    height: 28px;
    border-block: 1px solid var(--grid);
    color: var(--muted);
    font-weight: 400;
    text-align: center;
  }
  .spread strong {
    color: var(--text);
    font-weight: 600;
  }
</style>
