<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "../ui/Icon.svelte";
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { amount, num, price, signed } from "../lib/format";
  import { expand } from "../lib/ui/motion";
  import { accountStats } from "../lib/paper/paperStats";
  import Broker from "./Broker.svelte";
  import PaperJournal from "./PaperJournal.svelte";
  import { toBrokerRequest, type Tif } from "../lib/paper/broker";
  import { CURRENCIES, DEFAULT_MAINTENANCE, DEFAULT_STARTING_CASH, KIND_LABEL, LEVERAGES, LIMITS, MAX_NAME, accountNameError, cashError, costsError, currencyOf, leverageError, leverageOf, maintenanceError, positionOf, positionSize, qtyError, summary, unrealized, type Account, type AccountList, type Costs, type OrderKind, type OrderRequest, type Side } from "../lib/paper/paper";

  let {
    account,
    symbol,
    currency,
    replay,
    mark,
    markLabel,
    marketBlock,
    disabled = null,
    error = null,
    notice = null,
    when,
    onorder,
    oncancel,
    oncosts,
    onreset,
    accounts,
    fxRate = null,
    oncreate,
    onrename,
    onswitch,
    ondelete,
    brokerAvailable = false,
    brokerOn = false,
    onbroker,
    prefill = null,
    snapshot,
  }: {
    account: Account;
    symbol: string;
    currency: string;
    replay: boolean;
    mark: number | null;
    markLabel: string;
    marketBlock: string | null;
    disabled?: string | null;
    error?: string | null;
    notice?: string | null;
    when: (t: number) => string;
    onorder: (req: OrderRequest) => void;
    oncancel: (id: number) => void;
    oncosts: (costs: Costs, margin: { leverage: number; maintenance_pct: number }) => void;
    onreset: (startingCash: number) => void;
    accounts: AccountList;
    fxRate?: number | null;
    oncreate: (name: string, currency: string, startingCash: number, leverage: number) => void;
    onrename: (id: number, name: string) => void;
    onswitch: (id: number) => void;
    ondelete: (id: number) => void;
    brokerAvailable?: boolean;
    brokerOn?: boolean;
    onbroker?: (on: boolean) => void;
    prefill?: { side: Side; kind: OrderKind; price: number } | null;
    snapshot?: () => Promise<Blob> | null;
  } = $props();

  const TICKET_KEY = "tickr.paperTicket";
  const stored = readDraft(TICKET_KEY);
  const ticket = untrack(() => stored.symbol === symbol) ? stored : {};
  const typed = (v: unknown) => (typeof v === "number" ? v : undefined);
  let side = $state<Side>(ticket.side === "sell" ? "sell" : "buy");
  let kind = $state<OrderKind>(typeof ticket.kind === "string" && Object.hasOwn(KIND_LABEL, ticket.kind) ? (ticket.kind as OrderKind) : "market");
  let qty = $state<number | undefined>(typed(ticket.qty) ?? 1);
  let limit = $state<number | undefined>(typed(ticket.limit));
  let stopLimit = $state<number | undefined>(typed(ticket.stopLimit));
  let trail = $state<number | undefined>(typed(ticket.trail));
  let trailUnit = $state<"amount" | "pct">(ticket.trailUnit === "pct" ? "pct" : "amount");
  let stopLoss = $state<number | undefined>(typed(ticket.stopLoss));
  let takeProfit = $state<number | undefined>(typed(ticket.takeProfit));
  let confirming = $state(false);
  const FORMS_KEY = "tickr.paperForms";
  const keptForms = readDraft(FORMS_KEY) as { id?: unknown; settings?: Record<string, unknown> | null; account?: Record<string, unknown> | null };
  const mine = untrack(() => !replay && keptForms.id === accounts.active);
  const setForm = mine ? keptForms.settings : null;
  const acctForm = mine ? keptForms.account : null;
  const level = (v: unknown) => LEVERAGES.find((l) => l === v) ?? 1;
  let showSettings = $state(!!setForm);
  let startCash = $state<number | undefined>(typed(setForm?.startCash));
  let commission = $state<number | undefined>(typed(setForm?.commission));
  let commissionBps = $state<number | undefined>(typed(setForm?.commissionBps));
  let slippageBps = $state<number | undefined>(typed(setForm?.slippageBps));
  let leverage = $state<number>(level(setForm?.leverage));
  let maintenance = $state<number | undefined>(setForm ? typed(setForm.maintenance) : DEFAULT_MAINTENANCE);
  let acctMode = $state<"new" | "rename" | "delete" | null>(acctForm ? (acctForm.mode === "rename" ? "rename" : "new") : null);
  let acctName = $state(String(acctForm?.name ?? ""));
  let acctCcy = $state(CURRENCIES.find((c) => c === acctForm?.ccy) ?? "USD");
  let acctCash = $state<number | undefined>(acctForm ? typed(acctForm.cash) : DEFAULT_STARTING_CASH);
  let acctLev = $state<number>(level(acctForm?.lev));
  keepDraft(FORMS_KEY, () => {
    const settings = showSettings ? { startCash, commission, commissionBps, slippageBps, leverage, maintenance } : null;
    const form = acctMode === "new" || acctMode === "rename" ? { mode: acctMode, name: acctName, ccy: acctCcy, cash: acctCash, lev: acctLev } : null;
    return settings || form ? { id: accounts.active, settings, account: form } : null;
  });
  let acctError = $state<string | null>(null);
  let formError = $state<string | null>(null);
  let sizeAccount = $state<number | undefined>(typed(stored.sizeAccount));
  let riskPct = $state<number | undefined>(typed(stored.riskPct) ?? 1);
  let sizeEntry = $state<number | undefined>(typed(ticket.sizeEntry));
  let sizeStop = $state<number | undefined>(typed(ticket.sizeStop));
  let tif = $state<Tif>(ticket.tif === "gtc" ? "gtc" : "day");
  keepDraft(TICKET_KEY, () => ({ symbol, side, kind, qty, limit, stopLimit, trail, trailUnit, stopLoss, takeProfit, sizeAccount, riskPct, sizeEntry, sizeStop, tif }));
  let sending = $state(false);
  let placedAt = -Infinity;
  let brokerView: Broker | undefined = $state();
  const viaAlpaca = $derived(brokerAvailable && brokerOn);

  $effect(() => {
    if (!prefill) return;
    side = prefill.side;
    kind = prefill.kind;
    limit = prefill.price;
    confirming = false;
  });

  const marks = $derived<Record<string, number>>(mark != null ? { [symbol]: mark } : {});
  const acct = $derived(currencyOf(account));
  const rate = $derived(fxRate ?? 1);
  const rates = $derived<Record<string, number>>(fxRate != null ? { [symbol]: fxRate } : {});
  const tag = $derived(currency !== acct ? ` ${currency}` : "");
  const sum = $derived(summary(account, marks, rates));
  const pos = $derived(positionOf(account, symbol));
  const orders = $derived(account.orders.filter((o) => o.symbol === symbol));
  const otherOrders = $derived(account.orders.length - orders.length);
  const trades = $derived([...account.trades].reverse());
  const marketOff = $derived(kind === "market" && !!marketBlock);
  const ticketOff = $derived(viaAlpaca ? !!disabled || sending : !!disabled || marketOff);
  const perf = $derived(accountStats(account));
  const perfLine = $derived.by(() => {
    const c = perf.curve;
    if (c.length < 2) return null;
    const lo = Math.min(...c.map((p) => p.equity));
    const hi = Math.max(...c.map((p) => p.equity));
    return c.map((p, i) => `${i ? "L" : "M"}${((i / (c.length - 1)) * 600).toFixed(1)} ${(4 + (1 - (p.equity - lo) / (hi - lo || 1)) * 52).toFixed(1)}`).join("");
  });
  const sizing = $derived(positionSize(Number(sizeAccount ?? sum.equity) / rate, Number(riskPct), Number(sizeEntry ?? mark), Number(sizeStop)));

  function useSizing() {
    if (!sizing || sizing.shares < 1) return;
    side = sizing.side;
    qty = Math.min(sizing.shares, LIMITS.maxQty);
    stopLoss = Number(sizeStop);
    takeProfit = sizing.target;
  }

  function money(v: number): string {
    return amount(v, acct);
  }

  function pnl(v: number): string {
    return v > 0 ? `+${money(v)}` : money(v);
  }

  function openAcct(mode: "new" | "rename" | "delete") {
    acctMode = acctMode === mode ? null : mode;
    acctError = null;
    if (mode === "new") {
      acctName = "";
      acctCcy = "USD";
      acctCash = DEFAULT_STARTING_CASH;
      acctLev = 1;
    } else if (mode === "rename") acctName = account.name ?? "";
  }

  function submitAcct(e: SubmitEvent) {
    e.preventDefault();
    const creating = acctMode === "new";
    const others = accounts.accounts.filter((a) => creating || a.id !== accounts.active).map((a) => a.name);
    acctError = accountNameError(acctName, others) ?? (creating ? cashError(Number(acctCash)) : null);
    if (acctError) return;
    if (creating) oncreate(acctName.trim(), acctCcy, Number(acctCash), acctLev);
    else onrename(accounts.active, acctName.trim());
    acctMode = null;
  }

  function confirmDelete() {
    acctMode = null;
    ondelete(accounts.active);
  }

  function tone(v: number): string {
    return v > 0 ? "up" : v < 0 ? "down" : "";
  }

  function openSettings() {
    showSettings = !showSettings;
    if (showSettings) {
      startCash = account.starting_cash;
      commission = account.costs.commission;
      commissionBps = account.costs.commission_bps;
      slippageBps = account.costs.slippage_bps;
      leverage = leverageOf(account);
      maintenance = account.maintenance_pct ?? DEFAULT_MAINTENANCE;
      formError = null;
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    formError = qtyError(Number(qty));
    const trailing = kind === "trailing_stop";
    if (!formError && kind !== "market" && !trailing && !(Number(limit) > 0)) formError = `${kind === "limit" ? "Limit" : "Stop"} price must be a positive number`;
    if (!formError && kind === "stop_limit" && !(Number(stopLimit) > 0)) formError = "Limit price must be a positive number";
    if (!formError && trailing && !(Number(trail) > 0)) formError = "Trail must be a positive number";
    if (formError || ticketOff) return;
    const exit = (v: number | undefined) => (v == null || (v as unknown) === "" ? null : Number(v));
    const req: OrderRequest = {
      symbol,
      side,
      qty: Number(qty),
      kind,
      price: kind === "market" || trailing ? null : Number(limit),
      limit: kind === "stop_limit" ? Number(stopLimit) : null,
      trail_amount: trailing && trailUnit === "amount" ? Number(trail) : null,
      trail_pct: trailing && trailUnit === "pct" ? Number(trail) : null,
      bracket: viaAlpaca ? null : { stop: exit(stopLoss), target: exit(takeProfit) },
    };
    if (viaAlpaca) return void sendToAlpaca(req);
    if (performance.now() - placedAt < 500) return;
    placedAt = performance.now();
    onorder(req);
  }

  async function sendToAlpaca(req: OrderRequest) {
    const r = toBrokerRequest(req, tif);
    if (typeof r === "string" || !brokerView) {
      formError = typeof r === "string" ? r : "The Alpaca paper account is still loading";
      return;
    }
    sending = true;
    formError = await brokerView.place(r);
    sending = false;
  }

  function saveCosts(e: SubmitEvent) {
    e.preventDefault();
    const costs = { commission: Number(commission ?? 0), commission_bps: Number(commissionBps ?? 0), slippage_bps: Number(slippageBps ?? 0) };
    formError = costsError(costs) ?? leverageError(leverage) ?? maintenanceError(Number(maintenance));
    if (!formError) oncosts(costs, { leverage, maintenance_pct: Number(maintenance) });
  }

  function askReset() {
    const cash = Number(startCash ?? account.starting_cash);
    formError = cashError(cash);
    if (!formError) confirming = true;
  }

  function doReset() {
    confirming = false;
    onreset(Number(startCash ?? account.starting_cash));
  }
</script>

<div class="paper" aria-label={viaAlpaca ? "Alpaca paper trading" : "Simulated paper trading"}>
  {#if !viaAlpaca}
    <div class="accounts" role="group" aria-label="Paper accounts">
      <label>
        Account
        <select aria-label="Active paper account" title={replay ? "Accounts cannot be switched during replay" : "Switch paper account"} disabled={replay} value={accounts.active} onchange={(e) => onswitch(Number(e.currentTarget.value))}>
          {#each accounts.accounts as a (a.id)}
            <option value={a.id}>{a.name} · {a.currency}{a.leverage > 1 ? ` · ${a.leverage}x` : ""}</option>
          {/each}
        </select>
      </label>
      <div class="btn-group">
        <button type="button" class="btn icon" title="New account" aria-label="New account" disabled={replay} aria-expanded={acctMode === "new"} onclick={() => openAcct("new")}><Icon name="plus" /></button>
        <button type="button" class="btn icon" title="Rename account" aria-label="Rename account" disabled={replay} aria-expanded={acctMode === "rename"} onclick={() => openAcct("rename")}><Icon name="edit" /></button>
        <button type="button" class="btn icon danger" title={accounts.accounts.length < 2 ? "The last account cannot be deleted" : "Delete account"} aria-label="Delete account" disabled={replay || accounts.accounts.length < 2} aria-expanded={acctMode === "delete"} onclick={() => openAcct("delete")}><Icon name="trash" /></button>
      </div>
    </div>
    {#if acctMode === "new" || acctMode === "rename"}
      <form class="settings" transition:expand onsubmit={submitAcct} aria-label={acctMode === "new" ? "New paper account" : "Rename paper account"}>
        <label>Name <input class="name" type="text" maxlength={MAX_NAME} required bind:value={acctName} /></label>
        {#if acctMode === "new"}
          <label>Currency <select bind:value={acctCcy}>{#each CURRENCIES as c (c)}<option value={c}>{c}</option>{/each}</select></label>
          <label>Starting cash <input type="number" min={LIMITS.minCash} max={LIMITS.maxCash} step="any" bind:value={acctCash} /></label>
          <label>Leverage <select bind:value={acctLev}>{#each LEVERAGES as l (l)}<option value={l}>{l}x</option>{/each}</select></label>
        {/if}
        <button type="submit" class="btn">{acctMode === "new" ? "Create account" : "Rename"}</button>
        <button type="button" class="btn" onclick={() => (acctMode = null)}>Cancel</button>
        {#if acctError}<span class="error" role="alert">{acctError}</span>{/if}
      </form>
    {:else if acctMode === "delete"}
      <span class="confirm" role="alert">
        Delete {account.name ?? "this account"} with all its positions, orders and history?
        <button type="button" class="btn danger" onclick={confirmDelete}>Confirm delete</button>
        <button type="button" class="btn" onclick={() => (acctMode = null)}>Cancel</button>
      </span>
    {/if}
  {/if}
  <div class="head">
    <span class="sim" class:alpaca={viaAlpaca}>{viaAlpaca ? "Alpaca paper" : "Simulated"}</span>
    <h2>Paper trading</h2>
    {#if brokerAvailable}
      <select aria-label="Paper account" title="Where orders from this ticket go" value={viaAlpaca ? "alpaca" : "local"} onchange={(e) => onbroker?.(e.currentTarget.value === "alpaca")}>
        <option value="local">Simulated (local)</option>
        <option value="alpaca">Alpaca paper account</option>
      </select>
    {/if}
    <span class="scope">{viaAlpaca ? "Orders go to your Alpaca paper trading account (paper-api.alpaca.markets); no real money" : replay ? "Replay session account: not saved, discarded when replay exits" : "Live simulated account: saved on this computer"}</span>
    {#if !viaAlpaca}<button class="btn icon" title="Simulation settings" aria-label="Simulation settings" aria-expanded={showSettings} onclick={openSettings}><Icon name="settings" /></button>{/if}
  </div>

  {#if viaAlpaca}
    <Broker bind:this={brokerView} />
  {:else}

  <div class="stats" role="group" aria-label="Simulated account">
    <div><span>Equity</span><strong>{money(sum.equity)}</strong><em class={tone(sum.return_pct)}>{signed(sum.return_pct)}%</em></div>
    <div><span>Cash</span><strong>{money(sum.cash)}</strong></div>
    <div><span>Used margin</span><strong>{money(sum.used_margin)}</strong></div>
    <div><span>Free margin</span><strong class={tone(Math.min(0, sum.free_margin))}>{money(sum.free_margin)}</strong></div>
    <div><span title="Equity divided by used margin. Below the maintenance margin of {account.maintenance_pct ?? DEFAULT_MAINTENANCE}% of the initial requirement, positions are closed (margin call).">Margin level</span><strong>{sum.margin_level != null ? `${num(sum.margin_level * 100, 0)}%` : "—"}</strong></div>
    <div><span title="Free margin times leverage ({leverageOf(account)}x)">Buying power</span><strong>{money(sum.buying_power)}</strong></div>
    <div><span>Realized P&amp;L</span><strong class={tone(sum.realized)}>{pnl(sum.realized)}</strong></div>
    <div><span>Unrealized P&amp;L</span><strong class={tone(sum.unrealized)}>{pnl(sum.unrealized)}</strong></div>
  </div>
  {#if sum.unmarked.length}
    <p class="note">Valued at cost (no current price): {sum.unmarked.join(", ")}</p>
  {/if}

  {#if showSettings}
    <form class="settings" transition:expand onsubmit={saveCosts} aria-label="Simulation settings">
      <label>Commission per trade <input type="number" min="0" max={LIMITS.maxCommission} step="any" bind:value={commission} /></label>
      <label>Commission (bps of notional) <input type="number" min="0" max={LIMITS.maxBps} step="any" bind:value={commissionBps} /></label>
      <label>Slippage (bps) <input type="number" min="0" max={LIMITS.maxBps} step="any" bind:value={slippageBps} /></label>
      <label>Leverage <select bind:value={leverage}>{#each LEVERAGES as l (l)}<option value={l}>{l}x</option>{/each}</select></label>
      <label title="A margin call closes positions when equity falls below this share of the used margin">Maintenance margin (%) <input type="number" min="1" max="100" step="any" bind:value={maintenance} /></label>
      <button type="submit" class="btn">Save settings</button>
      <label>Starting cash <input type="number" min={LIMITS.minCash} max={LIMITS.maxCash} step="any" bind:value={startCash} /></label>
      {#if confirming}
        <span class="confirm" role="alert">
          Reset the {replay ? "replay session" : "simulated"} account to {money(Number(startCash ?? account.starting_cash))}? Positions, orders and history are cleared.
          <button type="button" class="btn danger" onclick={doReset}>Confirm reset</button>
          <button type="button" class="btn" onclick={() => (confirming = false)}>Cancel</button>
        </span>
      {:else}
        <button type="button" class="btn danger" onclick={askReset}>Reset…</button>
      {/if}
    </form>
  {/if}
  {/if}

  {#if !viaAlpaca}
  <div class="settings" role="group" aria-label="Position size calculator">
    <strong>Position size</strong>
    <label>Account <input type="number" min="0" step="any" placeholder={num(sum.equity, 0)} bind:value={sizeAccount} /></label>
    <label>Risk % <input type="number" min="0" max="100" step="any" bind:value={riskPct} /></label>
    <label>Entry <input type="number" min="0" step="any" placeholder={mark != null ? String(mark) : ""} bind:value={sizeEntry} /></label>
    <label>Stop <input type="number" min="0" step="any" bind:value={sizeStop} /></label>
    {#if sizing}
      <span role="status">
        <strong class={sizing.side === "buy" ? "up" : "down"}>{sizing.side === "buy" ? "Buy" : "Short"} {num(sizing.shares, 0)} shares</strong>
        · risk {money(sizing.risk * rate)} ({price(sizing.per_share, currency)}{tag} a share) · cost {money(sizing.cost * rate)} · 2R target {price(sizing.target, currency)}{tag}
      </span>
      <button type="button" class="btn" disabled={sizing.shares < 1} onclick={useSizing}>Use in ticket</button>
    {:else}
      <span class="muted">Enter a stop to size the trade.</span>
    {/if}
  </div>
  {/if}

  <div class="row">
    {#if !viaAlpaca}
    <section class="position" aria-label="Simulated position">
      <h3>{symbol} position</h3>
      {#if pos}
        <p>
          <strong class={pos.qty > 0 ? "up" : "down"}>{pos.qty > 0 ? "Long" : "Short"} {num(Math.abs(pos.qty), 0)}</strong>
          @ {price(pos.avg_price, currency)}{tag}
          {#if mark != null}· <span class={tone(unrealized(pos, mark, fxRate ?? pos.fx ?? 1))}>{pnl(unrealized(pos, mark, fxRate ?? pos.fx ?? 1))}</span> unrealized{/if}
        </p>
      {:else}
        <p class="muted">Flat</p>
      {/if}
      <p class="muted">{markLabel}: {mark != null ? `${price(mark, currency)}${tag}` : "—"}</p>
    </section>
    {/if}

    <form class="ticket" onsubmit={submit} aria-label={viaAlpaca ? "Alpaca paper order ticket" : "Simulated order ticket"}>
      <div class="side jelly" role="group" aria-label="Side">
        <button type="button" class:on={side === "buy"} class:buy={side === "buy"} aria-pressed={side === "buy"} onclick={() => (side = "buy")}>Buy</button>
        <button type="button" class:on={side === "sell"} class:sell={side === "sell"} aria-pressed={side === "sell"} onclick={() => (side = "sell")}>Sell</button>
      </div>
      <label>Qty <input class="qty" type="number" min="1" max={LIMITS.maxQty} step="1" required bind:value={qty} /></label>
      <label>
        Type
        <select bind:value={kind}>
          <option value="market">Market</option>
          <option value="limit">Limit</option>
          <option value="stop">Stop</option>
          <option value="stop_limit">Stop-limit</option>
          <option value="trailing_stop">Trailing stop</option>
        </select>
      </label>
      {#if kind === "trailing_stop"}
        <label title="Distance the stop trails behind the best price since the order was placed: below the high for a sell, above the low for a buy">Trail <input class="px" type="number" min="0" step="any" required bind:value={trail} /></label>
        <select aria-label="Trail unit" bind:value={trailUnit}><option value="amount">{currency}</option><option value="pct">%</option></select>
      {:else if kind !== "market"}
        <label>{kind === "limit" ? "Limit" : "Stop"} <input class="px" type="number" min="0" step="any" required bind:value={limit} /></label>
        {#if kind === "stop_limit"}
          <label title="Once the stop trades, the order rests as a limit order at this price">Limit <input class="px" type="number" min="0" step="any" required bind:value={stopLimit} /></label>
        {/if}
      {/if}
      {#if viaAlpaca}
        <label>Time in force <select bind:value={tif}><option value="day">Day</option><option value="gtc">Good till canceled</option></select></label>
      {:else}
      <label title="Optional. Placed as a stop order when the entry fills.">Stop-loss <input class="px" type="number" min="0" step="any" placeholder="none" bind:value={stopLoss} /></label>
      <label title="Optional. Placed as a limit order when the entry fills; filling one exit cancels the other.">Take-profit <input class="px" type="number" min="0" step="any" placeholder="none" bind:value={takeProfit} /></label>
      {/if}
      <button type="submit" class="btn primary" disabled={ticketOff} title={disabled ?? (marketOff && !viaAlpaca ? marketBlock : undefined) ?? undefined}>{viaAlpaca ? (sending ? "Sending…" : "Send to Alpaca paper") : "Place simulated order"}</button>
    </form>
  </div>
  {#if disabled}
    <p class="note">{disabled}</p>
  {:else if viaAlpaca}
    <p class="note">Alpaca fills or rejects this order on its paper servers; outside market hours it queues or rejects it.</p>
  {:else if marketOff}
    <p class="note">Market orders unavailable: {marketBlock}</p>
  {:else if replay && kind === "market"}
    <p class="note">Simulated market orders fill at the next bar's open.</p>
  {/if}
  {#if formError}<p class="error" role="alert">{formError}</p>{/if}
  {#if !viaAlpaca}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}

  <section aria-label="Open simulated orders">
    <h3>Open orders{otherOrders ? ` (${otherOrders} on other symbols)` : ""}</h3>
    {#if orders.length}
      <table>
        <thead><tr><th>Side</th><th>Qty</th><th>Type</th><th>Price</th><th></th></tr></thead>
        <tbody>
          {#each orders as o (o.id)}
            <tr>
              <td class={o.side === "buy" ? "up" : "down"}>{o.side === "buy" ? "Buy" : "Sell"}</td>
              <td>{num(o.qty, 0)}</td>
              <td>{o.kind === "market" ? "Market (next open)" : KIND_LABEL[o.kind]}{o.kind === "stop_limit" && o.limit != null ? ` · limit ${price(o.limit, currency)}${o.triggered ? " · triggered" : ""}` : ""}{o.kind === "trailing_stop" ? ` · trail ${o.trail_pct != null ? `${num(o.trail_pct, 2)}%` : price(o.trail_amount ?? 0, currency)}` : ""}{o.oco != null ? " · OCO" : ""}{o.bracket ? ` · bracket ${[o.bracket.stop, o.bracket.target].map((p) => (p != null ? price(p, currency) : "—")).join(" / ")}` : ""}</td>
              <td>{o.price != null ? `${price(o.price, currency)}${tag}` : "—"}</td>
              <td><button class="btn" aria-label={`Cancel ${o.side} ${o.qty} ${o.kind} order`} onclick={() => oncancel(o.id)}>Cancel</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="muted">None</p>
    {/if}
  </section>

  {#if perf.trades}
    <section aria-label="Simulated account performance">
      <h3>Performance</h3>
      <div class="stats" role="group" aria-label="Closed trade statistics">
        <div><span>Return</span><strong class={tone(sum.return_pct)}>{signed(sum.return_pct)}%</strong></div>
        <div><span>Win rate</span><strong>{perf.win_rate != null ? `${num(perf.win_rate, 1)}%` : "—"}</strong></div>
        <div><span>Profit factor</span><strong>{perf.profit_factor == null ? "—" : perf.profit_factor === Infinity ? "∞" : num(perf.profit_factor, 2)}</strong></div>
        <div><span>Max drawdown</span><strong class={perf.max_drawdown > 0 ? "down" : ""}>{perf.max_drawdown > 0 ? "−" : ""}{num(perf.max_drawdown, 2)}%</strong></div>
        <div><span>Average win</span><strong class="up">{perf.avg_win != null ? pnl(perf.avg_win) : "—"}</strong></div>
        <div><span>Average loss</span><strong class="down">{perf.avg_loss != null ? pnl(perf.avg_loss) : "—"}</strong></div>
        <div><span title="Mean over standard deviation of the equity change per closed trade, annualized by trades per calendar year; no risk-free rate">Sharpe (per trade)</span><strong>{perf.sharpe != null ? num(perf.sharpe, 2) : "—"}</strong></div>
      </div>
      {#if perfLine}
        <svg class="perf" viewBox="0 0 600 60" preserveAspectRatio="none" role="img" aria-label="Equity after each closed trade"><path d={perfLine} /></svg>
      {/if}
      <p class="note">Return includes open positions at the current price; the other figures and the curve use closed trades only, after costs.</p>
    </section>
  {/if}

  <section aria-label="Simulated trade history">
    <h3>Closed trades</h3>
    {#if trades.length}
      <table>
        <thead><tr><th>Symbol</th><th>Side</th><th>Qty</th><th>Entry</th><th>Exit</th><th>P&amp;L</th><th>Costs</th><th>Opened</th><th>Closed</th></tr></thead>
        <tbody>
          {#each trades as t (t.id)}
            <tr>
              <td>{t.symbol}{t.reason ? ` · ${t.reason}` : ""}</td>
              <td>{t.direction === "long" ? "Long" : "Short"}</td>
              <td>{num(t.qty, 0)}</td>
              <td>{num(t.entry_price)}{t.currency ? ` ${t.currency}` : ""}</td>
              <td>{num(t.exit_price)}{t.currency ? ` ${t.currency}` : ""}</td>
              <td class={tone(t.pnl)}>{pnl(t.pnl)}</td>
              <td>{num(t.costs, 2)}</td>
              <td>{when(t.opened)}</td>
              <td>{when(t.closed)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="muted">No closed trades yet</p>
    {/if}
  </section>
  {#if !replay}<PaperJournal {account} {symbol} {when} {snapshot} />{/if}
  {/if}
</div>

<style>
  .paper {
    flex: 0 1 auto;
    max-height: 56%;
    min-height: 120px;
    overflow: auto;
    overscroll-behavior: contain;
    border-top: 1px solid var(--faint);
    padding: 8px 4px 2px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .sim {
    padding: 1px 6px;
    border: 1px solid var(--accent);
    border-radius: 4px;
    color: var(--accent);
    font-weight: 700;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .sim.alpaca {
    border-color: var(--up);
    color: var(--up);
  }
  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .scope,
  .muted,
  .note,
  .stats span {
    color: var(--muted);
  }
  .accounts {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin-bottom: 8px;
  }
  .name {
    width: 150px;
  }
  .head .scope {
    flex: 1;
    min-width: 160px;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 8px 0 2px;
  }
  .stats div {
    display: flex;
    flex-direction: column;
  }
  .stats strong {
    font-size: 14px;
    font-weight: 600;
  }
  .stats em {
    font-style: normal;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 24px;
  }
  form,
  .settings {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 8px 0 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  input,
  select,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input {
    width: 90px;
  }
  .qty {
    width: 70px;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .side {
    display: flex;
    gap: 2px;
  }
  .side button.buy {
    background: var(--up);
    border-color: var(--up);
    color: var(--on-up);
  }
  .side button.sell {
    background: var(--down);
    border-color: var(--down);
    color: var(--on-down);
  }
  .confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .error {
    color: var(--down);
  }
  .notice {
    color: var(--text);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    padding: 3px 8px 3px 0;
    text-align: left;
    white-space: nowrap;
  }
  th {
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  .perf {
    display: block;
    width: 100%;
    height: 60px;
  }
  .perf path {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
</style>
