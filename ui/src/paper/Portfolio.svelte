<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { untrack } from "svelte";
  import AnimatedNumber from "../ui/AnimatedNumber.svelte";
  import DateInput from "../ui/DateInput.svelte";
  import Icon from "../ui/Icon.svelte";
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { amount, direction, num, price, signed } from "../lib/format";
  import { dividendHistory, wantDividends } from "../lib/chart/dividendStore.svelte";
  import { holdings, lotError, removeLot, totals, upsertLot, type Lot } from "../lib/paper/portfolio";
  import { closedRest } from "../lib/watchlist/ticker";
  import type { Quote, RefreshMode, WatchQuote } from "../lib/types";

  let { refreshMode, onopen }: { refreshMode: RefreshMode; onopen: (symbol: string) => void } = $props();

  const REFRESH_MS = 60_000;

  let lots = $state.raw<Lot[] | undefined>(undefined);
  let loadError = $state<string | null>(null);
  let saveError = $state<string | null>(null);
  let quotes = $state.raw<Record<string, Quote | null>>({});
  let open = $state.raw<Set<string>>(new Set());
  type Form = { id?: number; symbol: string; shares: string; cost: string; date: string };
  const FORM_KEY = "tickr.lotForm";
  const stored = readDraft(FORM_KEY);
  let form = $state<Form | null>(typeof stored.symbol === "string" && typeof stored.date === "string" ? (stored as Form) : null);
  keepDraft(FORM_KEY, () => form);
  let formError = $state<string | null>(null);
  let write = Promise.resolve();

  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  };

  const symbols = $derived([...new Set((lots ?? []).map((l) => l.symbol))].sort());
  const rows = $derived(holdings(lots ?? [], quotes, dividendHistory, Date.now() / 1000));
  const sums = $derived(totals(rows));

  async function loadLots() {
    loadError = null;
    try {
      lots = await invoke<Lot[]>("get_portfolio");
      if (form?.id != null && !lots.some((l) => l.id === form?.id)) form = null;
    } catch (e) {
      loadError = String(e);
    }
  }
  loadLots();

  function save(next: Lot[]) {
    const before = lots;
    lots = next;
    saveError = null;
    write = write.then(() =>
      invoke<Lot[]>("set_portfolio", { lots: next }).then(
        (saved) => {
          if (lots === next) lots = saved;
        },
        (e) => {
          if (lots === next) lots = before;
          saveError = `Could not save the portfolio: ${e}`;
        },
      ),
    );
  }

  function startAdd(symbol = "") {
    form = { symbol, shares: "", cost: "", date: today() };
    formError = null;
  }

  function startEdit(l: Lot) {
    form = { id: l.id, symbol: l.symbol, shares: String(l.shares), cost: String(l.cost), date: l.date };
    formError = null;
  }

  const typed = (v: unknown) => (v == null || v === "" ? NaN : Number(v));

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!form || !lots) return;
    const lot = { id: form.id, symbol: form.symbol.trim().toUpperCase(), shares: typed(form.shares), cost: typed(form.cost), date: form.date };
    formError = lotError(lot, today());
    if (formError) return;
    save(upsertLot(lots, lot));
    open = new Set([...open, lot.symbol]);
    form = null;
  }

  function remove(l: Lot) {
    if (!lots) return;
    if (form?.id === l.id) form = null;
    save(removeLot(lots, l.id));
  }

  function toggle(symbol: string) {
    const next = new Set(open);
    if (!next.delete(symbol)) next.add(symbol);
    open = next;
  }

  let loading = false;
  let loadedAt = 0;

  export function refresh(): Promise<string | undefined> {
    return loadQuotes([...symbols], true);
  }

  async function loadQuotes(list: string[], manual = false): Promise<string | undefined> {
    if (!list.length) return;
    loading = true;
    try {
      const got = await invoke<WatchQuote[]>("get_watch_quotes", { symbols: list });
      const next = { ...quotes };
      for (const q of got) if (q.quote || !next[q.symbol]) next[q.symbol] = q.quote;
      quotes = next;
      loadedAt = Date.now();
      if (manual) return got.find((q) => q.error)?.error ?? undefined;
    } catch (e) {
      return String(e);
    } finally {
      loading = false;
    }
  }

  const key = $derived(symbols.join(","));
  $effect(() => {
    key;
    const list = untrack(() => symbols);
    for (const s of list) wantDividends(s);
    const tick = () => {
      if (document.hidden || closedRest(list.map((s) => quotes[s]), loadedAt, Date.now())) return;
      if (refreshMode === "balanced" || !loading) loadQuotes(list);
    };
    const onVisible = () => {
      if (!document.hidden && Date.now() - loadedAt > REFRESH_MS) tick();
    };
    untrack(() => {
      if (!document.hidden) loadQuotes(list);
    });
    const t = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });

  const money = (v: number | null, currency: string) => (v == null ? "—" : price(v, currency));
  const total = (v: number | null, currency: string) => (v == null ? "—" : amount(v, currency));
  const signedMoney = (v: number | null, currency: string) => (v == null ? "—" : `${v < 0 ? "" : "+"}${amount(v, currency)}`);
  const pct = (v: number | null) => (v == null ? "" : `${signed(v)}%`);
  const shares = (v: number) => num(v, Number.isInteger(v) ? 0 : Math.min(4, Math.max(2, (String(v).split(".")[1] ?? "").length)));
</script>

<div class="bar">
  <h2>Portfolio</h2>
  {#if lots}<button class="btn primary" onclick={() => startAdd()} title="Add a lot">Add lot</button>{/if}
</div>

<div class="panel">
  {#if loadError}
    <div class="msg">Could not load the portfolio: {loadError}<button class="btn" onclick={loadLots}>Retry</button></div>
  {:else if lots === undefined}
    {#each [0, 1, 2, 3] as i (i)}<span class="sk" style="width: 100%; height: 14px; margin-bottom: 10px"></span>{/each}
  {:else}
    {#if saveError}<div class="error" role="alert">{saveError}</div>{/if}
    {#if form}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <form class="lot-form" onsubmit={submit} onkeydown={(e) => { if (e.key === "Escape") { e.stopPropagation(); form = null; } }}>
        <label>Symbol <input bind:value={form.symbol} placeholder="AAPL" autocomplete="off" spellcheck="false" /></label>
        <label>Shares <input type="number" bind:value={form.shares} min="0" step="any" inputmode="decimal" /></label>
        <label>Cost per share <input type="number" bind:value={form.cost} min="0" step="any" inputmode="decimal" /></label>
        <label>Purchase date <DateInput bind:value={form.date} max={today()} /></label>
        <div class="actions">
          {#if formError}<span class="error" role="alert">{formError}</span>{/if}
          <button type="button" class="btn" onclick={() => (form = null)} title="Cancel (Esc)">Cancel</button>
          <button type="submit" class="btn primary" title="Save lot (Enter)">{form.id == null ? "Add" : "Save"}</button>
        </div>
      </form>
    {/if}
    {#if !lots.length}
      {#if !form}
        <div class="msg">
          <div>Track what you really own.</div>
          <div class="sub">Add each purchase as a lot to see market value, day and unrealized P&amp;L, and dividends received.</div>
          <button class="btn" onclick={() => startAdd()}>Add lot</button>
        </div>
      {/if}
    {:else}
      {#each sums as t (t.currency)}
        <div class="headline">
          <span class="value"><AnimatedNumber value={t.value} format={(v) => amount(v, t.currency)} /></span>
          <span class={direction(t.dayPnl)}><AnimatedNumber value={t.dayPnl} format={(v) => signedMoney(v, t.currency)} /> {pct(t.dayPct)} today</span>
          {#if sums.length > 1}<span class="sub">{t.currency}</span>{/if}
        </div>
      {/each}
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Symbol</th><th>Shares</th><th>Avg cost</th><th>Last</th><th>Value</th><th>Day P&amp;L</th><th>Unrealized</th><th>Weight</th>
              <th title="Dividends paid since each lot's purchase date">Dividends</th><th title="Trailing 12 months of dividends on the shares held now">TTM income</th><th title="Trailing 12-month income divided by cost basis">Yield on cost</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as r (r.symbol)}
              <tr class="holding">
                <td><div class="sym">
                  <button class="chev" class:on={open.has(r.symbol)} aria-expanded={open.has(r.symbol)} aria-label={`${open.has(r.symbol) ? "Hide" : "Show"} ${r.symbol} lots`} title={open.has(r.symbol) ? "Hide lots" : "Show lots"} onclick={() => toggle(r.symbol)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  </button>
                  <button class="link" onclick={() => onopen(r.symbol)} title={`Open ${r.symbol} chart`}>{r.symbol}</button>
                </div></td>
                <td>{shares(r.shares)}</td>
                <td>{money(r.avgCost, r.currency)}</td>
                <td>{money(r.price, r.currency)}</td>
                <td>{total(r.value, r.currency)}</td>
                <td class={direction(r.dayPnl)}>{signedMoney(r.dayPnl, r.currency)}<div class="pct">{pct(r.dayPct)}</div></td>
                <td class={direction(r.pnl)}>{signedMoney(r.pnl, r.currency)}<div class="pct">{pct(r.pnlPct)}</div></td>
                <td>{r.weight == null ? "—" : `${num(r.weight, 1)}%`}</td>
                <td>{total(r.received, r.currency)}</td>
                <td>{total(r.ttm, r.currency)}</td>
                <td>{r.yoc == null ? "—" : `${num(r.yoc, 2)}%`}</td>
              </tr>
              {#if open.has(r.symbol)}
                {#each r.lots as l (l.id)}
                  <tr class="lot">
                    <td colspan="11">
                      <span>Bought {l.date}</span>
                      <span>{shares(l.shares)} sh @ {price(l.cost, r.currency)}</span>
                      <span class="sub">basis {amount(l.shares * l.cost, r.currency)}</span>
                      <span class="btn-group">
                        <button class="btn icon" onclick={() => startEdit(l)} title="Edit lot" aria-label="Edit lot"><Icon name="edit" /></button>
                        <button class="btn icon danger" onclick={() => remove(l)} title="Remove lot" aria-label="Remove lot"><Icon name="trash" /></button>
                      </span>
                    </td>
                  </tr>
                {/each}
                <tr class="lot">
                  <td colspan="11"><button class="link" onclick={() => startAdd(r.symbol)} title={`Add a ${r.symbol} lot`}>Add {r.symbol} lot</button></td>
                </tr>
              {/if}
            {/each}
          </tbody>
          <tfoot>
            {#each sums as t (t.currency)}
              <tr>
                <td>Total{sums.length > 1 ? ` ${t.currency}` : ""}</td>
                <td></td>
                <td title="Cost basis">{amount(t.basis, t.currency)}</td>
                <td></td>
                <td>{amount(t.value, t.currency)}</td>
                <td class={direction(t.dayPnl)}>{signedMoney(t.dayPnl, t.currency)}<div class="pct">{pct(t.dayPct)}</div></td>
                <td class={direction(t.pnl)}>{signedMoney(t.pnl, t.currency)}<div class="pct">{pct(t.pnlPct)}</div></td>
                <td></td>
                <td>{amount(t.received, t.currency)}</td>
                <td>{amount(t.ttm, t.currency)}</td>
                <td>{t.yoc == null ? "—" : `${num(t.yoc, 2)}%`}</td>
              </tr>
            {/each}
          </tfoot>
        </table>
      </div>
      {#if sums.some((t) => t.missing)}<p class="sub">Holdings without a price yet are left out of value and P&amp;L totals.</p>{/if}
      <p class="sub">Day P&amp;L uses today's change on all shares held. Dividends count ex-dates after each purchase date.</p>
    {/if}
  {/if}
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px 8px 4px;
  }
  h2,
  label {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  h2 {
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .panel {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 10px 8px 4px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  button {
    font: inherit;
    font-size: 12px;
    border: 1px solid var(--faint);
    background: var(--surface);
    color: inherit;
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
  }
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .lot-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--faint);
    border-radius: 8px;
    background: var(--surface);
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-weight: 500;
  }
  input {
    font: inherit;
    font-size: 12px;
    padding: 4px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    min-width: 0;
  }
  .actions {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }
  .actions .error {
    margin-right: auto;
  }
  .headline {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .value {
    font-size: 20px;
    font-weight: 600;
  }
  .scroll {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    width: 100%;
  }
  th {
    color: var(--muted);
    font-weight: 600;
    text-align: right;
    padding: 4px 6px;
    white-space: nowrap;
  }
  td {
    text-align: right;
    padding: 5px 6px;
    border-top: 1px solid var(--faint);
    white-space: nowrap;
    vertical-align: top;
  }
  th:first-child,
  td:first-child {
    text-align: left;
  }
  tfoot td {
    font-weight: 600;
    border-top: 1px solid var(--muted);
  }
  .sym {
    display: flex;
    align-items: center;
    gap: 2px;
    font-weight: 600;
  }
  .chev {
    border: 0;
    background: none;
    padding: 0;
    width: 18px;
    height: 18px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .chev svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    transition: transform var(--motion-fast) ease;
  }
  .chev.on svg {
    transform: rotate(90deg);
  }
  .lot td {
    border-top: 0;
    padding: 2px 6px 2px 26px;
    color: var(--text);
  }
  .lot td > * + * {
    margin-left: 10px;
  }
  .lot .btn-group {
    vertical-align: middle;
  }
  .link {
    border: 0;
    background: none;
    color: var(--accent);
    padding: 0;
  }
  .link:hover {
    text-decoration: underline;
  }
  .pct {
    font-size: 11px;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .sub {
    color: var(--muted);
    font-size: 12px;
    margin: 0;
  }
  .error {
    color: var(--down);
    font-size: 12px;
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
    max-width: 420px;
    margin: 0 auto;
  }
</style>
