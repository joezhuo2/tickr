<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
  import { amount, num, price, signed } from "../lib/format";
  import { KIND_LABEL, type OrderKind } from "../lib/paper/paper";
  import { dayChange, orderRow, positionRow, type BrokerOrder, type BrokerRequest, type BrokerState } from "../lib/paper/broker";

  let data = $state.raw<BrokerState | null>(null);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);

  const currency = $derived(data?.account.currency ?? "USD");
  const money = (v: number) => amount(v, currency);
  const change = $derived(data ? dayChange(data.account) : null);
  const orders = $derived((data?.orders ?? []).map((o) => orderRow(o, (v) => price(v, currency))));
  const positions = $derived((data?.positions ?? []).map(positionRow));

  function tone(v: number | null): string {
    return v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
  }

  async function refresh() {
    try {
      data = await invoke<BrokerState>("broker_state");
      error = null;
    } catch (e) {
      error = String(e);
    }
  }

  export async function place(req: BrokerRequest): Promise<string | null> {
    notice = null;
    try {
      const o = await invoke<BrokerOrder>("broker_place", { order: req });
      notice = `Sent to Alpaca paper: ${o.side} ${o.qty} ${o.symbol} ${(KIND_LABEL[o.kind as OrderKind] ?? o.kind).toLowerCase()}, ${o.status.replace(/_/g, " ")}`;
      return null;
    } catch (e) {
      return String(e);
    } finally {
      void refresh();
    }
  }

  async function cancel(id: string) {
    notice = null;
    try {
      await invoke("broker_cancel", { id });
      notice = "Cancel sent to Alpaca";
    } catch (e) {
      error = String(e);
    }
    void refresh();
  }

  onMount(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15_000);
    return () => clearInterval(timer);
  });
</script>

{#if data}
  <div class="stats ledger" role="group" aria-label="Alpaca paper account">
    <div><span>Equity</span><strong>{money(data.account.equity)}</strong>{#if change != null}<em class={tone(change)}>{signed(change)} today</em>{/if}</div>
    <div><span>Cash</span><strong>{money(data.account.cash)}</strong></div>
    <div><span>Buying power</span><strong>{money(data.account.buying_power)}</strong></div>
  </div>
  {#if data.account.trading_blocked}<p class="error ledger">Alpaca reports trading is blocked on this paper account.</p>{/if}
{:else if !error}
  <p class="muted ledger">Loading the Alpaca paper account…</p>
{/if}
{#if error}<p class="error ledger" role="alert">{error}</p>{/if}
{#if notice}<p class="notice ledger" role="status">{notice}</p>{/if}

<section class="ledger" aria-label="Alpaca paper positions">
  <h3>Positions</h3>
  {#if positions.length}
    <table>
      <thead><tr><th>Symbol</th><th>Side</th><th>Qty</th><th>Avg price</th><th>Last</th><th>Unrealized P&amp;L</th></tr></thead>
      <tbody>
        {#each positions as p (p.symbol)}
          <tr>
            <td>{p.symbol}</td>
            <td class={p.direction === "long" ? "up" : "down"}>{p.direction === "long" ? "Long" : "Short"}</td>
            <td>{num(p.qty, 0)}</td>
            <td>{price(p.avg_price, currency)}</td>
            <td>{p.mark != null ? price(p.mark, currency) : "—"}</td>
            <td class={tone(p.unrealized)}>{p.unrealized != null ? signed(p.unrealized) : "—"}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="muted">{data ? "None" : "—"}</p>
  {/if}
</section>

<section class="ledger" aria-label="Open Alpaca paper orders">
  <h3>Open orders</h3>
  {#if orders.length}
    <table>
      <thead><tr><th>Symbol</th><th>Side</th><th>Qty</th><th>Type</th><th>Price</th><th>Status</th><th></th></tr></thead>
      <tbody>
        {#each orders as o (o.id)}
          <tr>
            <td>{o.symbol}</td>
            <td class={o.side === "buy" ? "up" : "down"}>{o.side === "buy" ? "Buy" : "Sell"}</td>
            <td>{num(o.qty, 0)}</td>
            <td>{o.type}</td>
            <td>{o.price != null ? price(o.price, currency) : "—"}</td>
            <td>{o.status}</td>
            <td><button class="btn" aria-label={`Cancel ${o.side} ${o.qty} ${o.symbol} order`} onclick={() => cancel(o.id)}>Cancel</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="muted">{data ? "None" : "—"}</p>
  {/if}
</section>
<p class="note ledger">Fills, positions and history live in your Alpaca paper account; refreshed every 15 seconds and after each order.</p>

<style>
  .muted,
  .note,
  .stats span {
    color: var(--muted);
  }
  .stats {
    margin: 8px 0 2px;
  }
  .error {
    color: var(--down);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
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
  button {
    background: none;
    padding: 3px 7px;
  }
</style>
