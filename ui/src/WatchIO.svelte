<script lang="ts">
  import { saveBlob } from "./lib/download";
  import { exportCsv, exportText, type WatchMeta } from "./lib/watchMeta";

  let { symbols, meta, label, onimport }: { symbols: string[]; meta: WatchMeta; label: string; onimport: (text: string) => Promise<string> } = $props();

  let text = $state("");
  let message = $state("");
  let busy = $state(false);
  let file: HTMLInputElement | undefined = $state();

  const base = $derived(`tickr-${label.replace(/[^\w-]+/g, "-").toLowerCase() || "watchlist"}`);

  async function run(input: string) {
    if (!input.trim() || busy) return;
    busy = true;
    try {
      message = await onimport(input);
      text = "";
    } catch (e) {
      message = String(e);
    } finally {
      busy = false;
    }
  }

  async function pickFile(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (file) await run(await file.text());
  }
</script>

<div class="io">
  <div class="row">
    <span class="lbl">Export {symbols.length}</span>
    <button title="Export as text, one symbol per line" disabled={!symbols.length} onclick={() => saveBlob(new Blob([exportText(symbols)], { type: "text/plain" }), `${base}.txt`)}>Text</button>
    <button title="Export as CSV with flags and notes" disabled={!symbols.length} onclick={() => saveBlob(new Blob([exportCsv(symbols, meta)], { type: "text/csv" }), `${base}.csv`)}>CSV</button>
    <button title="Import a text or CSV file" onclick={() => file?.click()}>Import file</button>
    <input type="file" hidden accept=".txt,.csv,text/plain,text/csv" bind:this={file} onchange={pickFile} />
  </div>
  <textarea aria-label="Symbols to import" placeholder="Paste symbols, one per line or separated by commas, or CSV with a Symbol column" rows="3" bind:value={text}></textarea>
  <div class="row">
    <button disabled={!text.trim() || busy} onclick={() => run(text)}>Import into {label}</button>
    {#if message}<span class="msg" role="status">{message}</span>{/if}
  </div>
</div>

<style>
  .io {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 6px;
    padding: 8px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--surface);
    font-size: 12px;
    flex: none;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .lbl,
  .msg {
    color: var(--muted);
  }
  .lbl {
    margin-right: 2px;
  }
  button {
    border: 1px solid var(--faint);
    background: var(--bg);
    padding: 2px 9px;
    border-radius: 6px;
    color: var(--text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  button:disabled {
    color: var(--muted);
    cursor: default;
  }
  textarea {
    resize: vertical;
    padding: 5px 7px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
</style>
