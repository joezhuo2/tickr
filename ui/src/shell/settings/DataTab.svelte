<script lang="ts">
  import { isoDay } from "../../lib/format";
  import type { Sections } from "./sections";

  let { s }: { s: Sections } = $props();

  let csvInput = $state<HTMLInputElement>();
  const day = (t: number) => isoDay(t);
</script>

<h3>Market data</h3>
<label class="row">
  <span>Provider</span>
  <select class="field" bind:value={s.data.provider.provider} disabled={s.data.busy}>
    <option value="yahoo">Yahoo</option><option value="alpaca">Alpaca</option>
  </select>
</label>
{#if s.data.provider.provider === "alpaca"}
  <label class="row"><span>Feed</span><select class="field" bind:value={s.data.provider.feed} disabled={s.data.busy}>
    <option value="iex">IEX (free)</option><option value="sip">SIP (paid)</option>
  </select></label>
  <label class="row"><span>Key ID</span><input class="field" type="password" autocomplete="off" spellcheck="false" bind:value={s.data.keyId} placeholder={s.data.provider.has_keys ? "Key saved" : ""} disabled={s.data.busy} /></label>
  <label class="row"><span>Secret</span><input class="field" type="password" autocomplete="off" spellcheck="false" bind:value={s.data.secret} placeholder={s.data.provider.has_keys ? "Key saved" : ""} disabled={s.data.busy} /></label>
{/if}
<div class="row">
  <button class="link" disabled={s.data.busy} onclick={() => s.data.run("save")}>Save</button>
  <button class="link" disabled={s.data.busy || !s.data.provider.has_keys} onclick={() => s.data.run("test")}>Test connection</button>
  <button class="link" disabled={s.data.busy || !s.data.provider.has_keys} onclick={() => s.data.run("clear")}>Clear keys</button>
</div>
<p class="hint">Saved Alpaca keys stream real-time US stock trades with either provider. Choosing Alpaca also takes candles, volume and older history from its feed; the free IEX feed counts only one exchange's volume.</p>
{#if s.data.status}<p class="hint" class:error={!s.data.status.ok}>{s.data.status.text}</p>{/if}
<div class="row">
  <button class="link" onclick={s.data.clearHistory}>Clear cached history</button>
</div>
<p class="hint" class:error={s.data.historyError} role="status">{s.data.historyStatus || "Intraday candles you load are kept on this computer, so scrolling back reaches past Yahoo's limit over time."}</p>
<div class="row">
  <button class="link" disabled={s.data.importBusy} onclick={() => csvInput?.click()}>Import candles from CSV…</button>
  <input
    bind:this={csvInput}
    type="file"
    accept=".csv,text/csv"
    multiple
    hidden
    onchange={(e) => {
      const files = [...(e.currentTarget.files ?? [])];
      e.currentTarget.value = "";
      void s.data.importBars(files);
    }}
  />
</div>
<p class="hint" class:error={s.data.importError} role="status">{s.data.importStatus || "1, 5 or 15-minute candles from CSV files with timestamp, open, high, low, close and volume columns, named like MU_5m.csv, or tick files with timestamp, price and optional size columns, built into 1-minute candles as they import (name them like ES_ticks.csv; split very long histories into files of a few years). They fill the chart when you scroll back past the provider's history, and so reach bar replay, paper trading, practice and backtests over a date range."}</p>
{#each s.data.barImports as item, i (i)}
  <div class="row">
    <span>{item.symbol} {item.interval}{item.bars ? ` · ${item.bars.toLocaleString()} candles` : ""}{item.first && item.last ? ` · ${day(item.first)} to ${day(item.last)}` : ""}</span>
    <button class="link" disabled={s.data.importBusy} onclick={() => s.data.removeBarImport(item)}>Remove</button>
  </div>
{/each}
<label class="row">
  <span>SEC contact email</span>
  <input class="field" type="email" autocomplete="off" spellcheck="false" placeholder="you@example.com" bind:value={s.data.secEmail} onchange={s.data.saveSecEmail} />
</label>
<p class="hint" class:error={s.data.secStatus && !s.data.secStatus.ok} role="status">{s.data.secStatus ? s.data.secStatus.text : "SEC EDGAR requires a contact address in the User-Agent of every request. It is sent only to sec.gov, and the Ownership view's Filings tab stays off until you fill it."}</p>
