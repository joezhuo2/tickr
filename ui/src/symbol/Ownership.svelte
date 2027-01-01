<script lang="ts">
  import { openWeb } from "../lib/ui/webTabs.svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { compactMoney, direction, fullTime, num, signed, volume } from "../lib/format";
  import { isUsEquity } from "../lib/links";
  import type { Filing, Holder, Ownership, WatchQuote } from "../lib/types";

  let { symbol }: { symbol: string } = $props();

  let tab = $state<"insiders" | "holders" | "filings">("insiders");
  let data = $state<Ownership | null | undefined>(undefined);
  let currency = $state<string | null>(null);
  let dataError = $state<string | null>(null);
  let filings = $state<Filing[] | null | undefined>(undefined);
  let filingsError = $state<string | null>(null);
  let email = $state<string | null>(null);
  let dataSeq = 0;
  let filingsSeq = 0;

  const day = (t: number | null) => (t == null ? "—" : fullTime(t, 0, "1d"));
  const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(2)}%`);
  const money = (v: number | null) => compactMoney(v, currency);

  async function currencyOf(sym: string): Promise<string | null> {
    if (isUsEquity(sym)) return "USD";
    const [w] = await invoke<WatchQuote[]>("get_watch_quotes", { symbols: [sym] }).catch((): WatchQuote[] => []);
    return w?.quote?.currency ?? null;
  }

  async function loadData() {
    const mine = ++dataSeq;
    const sym = symbol;
    data = undefined;
    dataError = null;
    try {
      const [o, cur] = await Promise.all([invoke<Ownership | null>("get_ownership", { symbol: sym }), currencyOf(sym)]);
      if (mine === dataSeq) {
        data = o;
        currency = cur;
      }
    } catch (e) {
      if (mine === dataSeq) {
        data = null;
        dataError = String(e);
      }
      return String(e);
    }
  }

  async function loadFilings(force = false) {
    const mine = ++filingsSeq;
    const sym = symbol;
    try {
      email = await invoke<string>("get_sec_email");
    } catch (e) {
      email = "";
      console.warn(e);
    }
    filingsError = null;
    if (!email) {
      filings = undefined;
      return;
    }
    if (!force) filings = undefined;
    try {
      const list = await invoke<Filing[] | null>("get_filings", { symbol: sym, force });
      if (mine === filingsSeq) filings = list;
    } catch (e) {
      if (mine === filingsSeq) {
        filings = null;
        filingsError = String(e);
      }
      return String(e);
    }
  }

  export function refresh() {
    return tab === "filings" ? loadFilings(true) : loadData();
  }

  $effect(() => {
    symbol;
    loadData();
  });

  $effect(() => {
    symbol;
    if (tab === "filings") loadFilings();
  });

  function open(url: string) {
    openWeb(url);
  }
</script>

{#snippet holders(list: Holder[])}
  {#if list.length}
    <div class="scroll holders"><table>
      <thead><tr><th>Holder</th><th>Shares</th><th>% held</th><th>Value</th><th>Change</th><th>Reported</th></tr></thead>
      <tbody>
        {#each list as h, i (i)}
          <tr>
            <td class="name">{h.name}</td>
            <td>{volume(h.shares)}</td>
            <td>{pct(h.pct_held)}</td>
            <td>{money(h.value)}</td>
            <td class={direction(h.pct_change)}>{h.pct_change == null ? "—" : `${signed(h.pct_change * 100)}%`}</td>
            <td>{day(h.reported)}</td>
          </tr>
        {/each}
      </tbody>
    </table></div>
  {:else}
    <div class="sub holders">None reported</div>
  {/if}
{/snippet}

<div class="bar holders">
  <div class="seg seg-box" role="tablist" aria-label="Ownership view">
    {#each [["insiders", "Insiders"], ["holders", "Holders"], ["filings", "Filings"]] as [id, label] (id)}
      <button role="tab" class:on={tab === id} aria-selected={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
    {/each}
  </div>
</div>

<div class="panel holders">
  {#if tab === "filings"}
    {#if email === null}
      <span class="sk" style="width: 100%; height: 14px"></span>
    {:else if !email}
      <div class="msg msg-mid">
        <div>SEC filings are off until you add a contact email.</div>
        <div class="sub">The SEC requires every automated client to identify itself. Set "SEC contact email" under Settings, Market data. It is only sent to sec.gov.</div>
        <button class="btn" onclick={() => loadFilings()}>Check again</button>
      </div>
    {:else if filings === undefined && !filingsError}
      {#each [0, 1, 2, 3, 4] as i (i)}<span class="sk" style="width: 100%; height: 14px; margin-bottom: 10px"></span>{/each}
    {:else if filingsError}
      <div class="msg msg-mid">Could not load filings: {filingsError}<button class="btn" onclick={() => loadFilings(true)}>Retry</button></div>
    {:else if !filings?.length}
      <div class="msg msg-mid">No SEC filings for {symbol}</div>
    {:else}
      <div class="scroll"><table>
        <thead><tr><th>Form</th><th>Filed</th><th>Description</th></tr></thead>
        <tbody>
          {#each filings as f (f.url)}
            <tr>
              <td class="form"><button class="link" onclick={() => open(f.url)} title="Open on sec.gov">{f.form}</button></td>
              <td>{f.date}</td>
              <td class="name">{f.description ?? "—"}</td>
            </tr>
          {/each}
        </tbody>
      </table></div>
    {/if}
  {:else if data === undefined}
    {#each [0, 1, 2, 3, 4] as i (i)}<span class="sk" style="width: 100%; height: 14px; margin-bottom: 10px"></span>{/each}
  {:else if data === null}
    <div class="msg msg-mid">
      {#if dataError}
        Could not load ownership: {dataError}<button class="btn" onclick={loadData}>Retry</button>
      {:else}
        No ownership data for {symbol}
      {/if}
    </div>
  {:else if tab === "insiders"}
    {#if data.breakdown?.insiders_pct != null}
      <dl><dt>Held by insiders</dt><dd>{pct(data.breakdown.insiders_pct)}</dd></dl>
    {/if}
    {#if data.insiders.length}
      <div class="scroll"><table>
        <thead><tr><th>Insider</th><th>Transaction</th><th>Shares</th><th>Value</th><th>Date</th></tr></thead>
        <tbody>
          {#each data.insiders as i, n (n)}
            <tr>
              <td class="name">{i.name}{#if i.relation}<div class="sub">{i.relation}</div>{/if}</td>
              <td class="name">{i.text || "—"}</td>
              <td>{i.shares == null ? "—" : num(i.shares, 0)}</td>
              <td>{money(i.value)}</td>
              <td>{day(i.date)}</td>
            </tr>
          {/each}
        </tbody>
      </table></div>
    {:else}
      <div class="sub">No insider transactions reported</div>
    {/if}
  {:else}
    {#if data.breakdown}
      <dl>
        <dt>Held by institutions</dt><dd>{pct(data.breakdown.institutions_pct)}</dd>
        <dt>Institutions of float</dt><dd>{pct(data.breakdown.institutions_float_pct)}</dd>
        <dt>Institutions</dt><dd>{data.breakdown.institutions_count == null ? "—" : num(data.breakdown.institutions_count, 0)}</dd>
      </dl>
    {/if}
    <h2>Institutions</h2>
    {@render holders(data.institutions)}
    <h2>Funds</h2>
    {@render holders(data.funds)}
  {/if}
</div>

<style>
  .bar {
    padding: 8px 4px;
  }
  .seg {
    display: inline-flex;
  }
  .seg button {
    font: inherit;
    font-size: 12px;
  }
  .seg button:focus-visible,
  .link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  h2 {
    margin: 10px 0 0;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 3px 10px;
    margin: 0;
    font-size: 12px;
    max-width: 320px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  table {
    width: 100%;
  }
  th:first-child,
  td:first-child,
  td.name {
    text-align: left;
  }
  td.name {
    white-space: normal;
  }
  .link {
    font: inherit;
    cursor: pointer;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .msg {
    max-width: 420px;
    margin: 0 auto;
  }
</style>
