<script lang="ts">
  import { untrack } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { num, signed } from "../lib/format";
  import { parseTags } from "../lib/paper/practiceStats";
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { allTags, filterByTag, journalKey, journalPrefix, journalRows, newPositionKeys, tagStats, type Journal, type JournalRow } from "../lib/paper/paperJournal";
  import type { Account } from "../lib/paper/paper";

  let { account, symbol, when, snapshot }: {
    account: Account;
    symbol: string;
    when: (t: number) => string;
    snapshot?: () => Promise<Blob> | null;
  } = $props();

  let journal = $state.raw<Journal>({ entries: [] });
  const NOTE_KEY = "tickr.paperNote";
  const stored = untrack(() => { const d = readDraft(NOTE_KEY); return d.account === (account.id ?? 1) && typeof d.editing === "string" ? d : {}; });
  let open = $state("editing" in stored);
  let tag = $state("");
  let editing = $state<string | null>((stored.editing as string) ?? null);
  let noteDraft = $state(String(stored.note ?? ""));
  let tagDraft = $state(String(stored.tags ?? ""));
  keepDraft(NOTE_KEY, () => (editing == null ? null : { account: account.id ?? 1, editing, note: noteDraft, tags: tagDraft }));
  let confirmShot = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let images = $state<Record<string, string>>({});
  let known: string[] | null = null;
  let knownId: number | undefined;

  const rows = $derived(journalRows(account, journal));
  const shown = $derived(filterByTag(rows, tag));
  const stats = $derived(tagStats(rows));
  const tags = $derived(allTags(rows));

  $effect(() => {
    invoke<Journal>("get_paper_journal").then((j) => (journal = j), (e) => (error = String(e)));
  });

  $effect(() => {
    const id = account.id ?? 1;
    if (knownId !== id) known = null;
    knownId = id;
    const fresh = newPositionKeys(known, account);
    known = account.positions.map((p) => journalKey(p.symbol, p.opened, id));
    const prefix = journalPrefix(symbol, id);
    untrack(() => {
      for (const key of fresh) if (key.startsWith(prefix)) void capture(key, "entry");
    });
  });

  $effect(() => {
    const r = rows.find((x) => x.id === editing);
    if (r) untrack(() => r.snapshots.forEach((s) => void load(s.file)));
  });

  function toDataUrl(b: Blob): Promise<string> {
    return new Promise((ok, fail) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => fail(r.error);
      r.readAsDataURL(b);
    });
  }

  async function capture(key: string, label: "entry" | "manual") {
    const manual = label === "manual";
    const png = snapshot?.();
    if (!png) {
      if (manual) error = "Load a chart first";
      return;
    }
    if (manual) busy = true;
    try {
      journal = await invoke<Journal>("add_paper_snapshot", { key, label, png: await toDataUrl(await png) });
      if (manual) error = null;
    } catch (e) {
      if (manual) error = String(e);
      else console.warn(e);
    } finally {
      if (manual) busy = false;
    }
  }

  async function load(file: string) {
    if (images[file]) return;
    try {
      const uri = await invoke<string>("paper_snapshot", { file });
      images = { ...images, [file]: uri };
    } catch (e) {
      error = String(e);
    }
  }

  function edit(r: JournalRow) {
    editing = r.id;
    noteDraft = r.note;
    tagDraft = r.tags.join(", ");
    confirmShot = null;
    error = null;
  }

  async function run(f: () => Promise<Journal>) {
    busy = true;
    try {
      journal = await f();
      error = null;
      return true;
    } catch (e) {
      error = String(e);
      return false;
    } finally {
      busy = false;
    }
  }

  async function save(r: JournalRow) {
    if (await run(() => invoke<Journal>("annotate_paper_trade", { key: r.key, note: noteDraft.trim(), tags: parseTags(tagDraft) }))) editing = null;
  }

  async function removeShot(r: JournalRow, file: string) {
    confirmShot = null;
    await run(() => invoke<Journal>("delete_paper_snapshot", { key: r.key, file }));
  }

  const tone = (v: number | null) => (v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");
</script>

<section class="journal" aria-label="Paper trading journal">
  <h3>
    <button type="button" aria-expanded={open} title="Tags, notes and chart snapshots for each paper trade" aria-label="Journal" onclick={() => (open = !open)}>{open ? "▾" : "▸"} Journal</button>
  </h3>
  {#if open}
    {#if stats.length}
      <table aria-label="Stats by tag">
        <thead><tr><th>Tag</th><th>Trades</th><th>Win rate</th><th>P&amp;L</th></tr></thead>
        <tbody>
          {#each stats as s (s.tag)}
            <tr><td>{s.tag}</td><td>{s.trades}</td><td>{num(s.winRate * 100, 0)}%</td><td class={tone(s.pnl)}>{signed(s.pnl)}</td></tr>
          {/each}
        </tbody>
      </table>
      <p class="note">Closed trades only; P&amp;L as in Closed trades.</p>
    {/if}
    {#if tags.length}
      <label>Tag <select aria-label="Filter the journal by tag" bind:value={tag}><option value="">All tags</option>{#each tags as t (t)}<option value={t}>{t}</option>{/each}</select></label>
    {/if}
    {#if shown.length}
      <table aria-label="Journal">
        <thead><tr><th>Symbol</th><th>Status</th><th>Side</th><th>Qty</th><th>Entry</th><th>Exit</th><th>P&amp;L</th><th>Opened</th><th>Tags</th><th>Note</th><th>Charts</th><th></th></tr></thead>
        <tbody>
          {#each shown as r (r.id)}
            {@const what = `${r.symbol} ${r.open ? "position" : "trade"} opened ${when(r.opened)}`}
            <tr>
              <td>{r.symbol}</td>
              <td>{r.open ? "Open" : r.reason ? `Closed · ${r.reason}` : "Closed"}</td>
              <td>{r.direction === "long" ? "Long" : "Short"}</td>
              <td>{num(r.qty, 0)}</td>
              <td>{num(r.entry)}</td>
              <td>{r.exit == null ? "—" : num(r.exit)}</td>
              <td class={tone(r.pnl)}>{r.pnl == null ? "—" : signed(r.pnl)}</td>
              <td>{when(r.opened)}</td>
              <td>{r.tags.join(", ")}</td>
              <td class="text">{r.note}</td>
              <td>{r.snapshots.length || ""}</td>
              <td><button type="button" class="btn icon" aria-expanded={editing === r.id} title={editing === r.id ? "Close" : "Edit tags, note and charts"} aria-label={`${editing === r.id ? "Close" : "Edit"} journal for ${what}`} onclick={() => (editing === r.id ? (editing = null) : edit(r))}><Icon name="edit" /></button></td>
            </tr>
            {#if editing === r.id}
              <tr>
                <td colspan="12">
                  <form class="edit" onsubmit={(e) => { e.preventDefault(); void save(r); }}>
                    <input class="tags" aria-label="Tags (comma separated, e.g. a setup name)" placeholder="Tags, e.g. breakout" maxlength="300" bind:value={tagDraft} />
                    <textarea aria-label="Note" placeholder="Note" rows="2" maxlength="2000" bind:value={noteDraft}></textarea>
                    <button type="submit" class="btn" title="Save tags and note" aria-label={`Save journal for ${what}`} disabled={busy}>Save</button>
                    <button type="button" class="btn" title={r.symbol === symbol ? "Save the chart as it looks now with this trade" : `Open ${r.symbol} on the chart to capture it`} aria-label={`Capture the chart for ${what}`} disabled={busy || r.symbol !== symbol} onclick={() => capture(r.key, "manual")}>Capture chart</button>
                  </form>
                  {#if r.snapshots.length}
                    <div class="shots">
                      {#each r.snapshots as s (s.file)}
                        {@const caption = `${s.label === "entry" ? "At entry" : "Snapshot"}, ${when(s.at)}`}
                        <figure>
                          {#if images[s.file]}<img src={images[s.file]} alt={`${r.symbol} chart: ${caption}`} />{:else}<span class="muted">Loading…</span>{/if}
                          <figcaption>
                            {caption}
                            {#if confirmShot === s.file}
                              <button type="button" class="btn danger" title="Delete this chart snapshot" aria-label={`Confirm deleting the ${r.symbol} chart: ${caption}`} disabled={busy} onclick={() => removeShot(r, s.file)}>Delete</button>
                              <button type="button" class="btn" title="Keep it" aria-label="Keep the snapshot" onclick={() => (confirmShot = null)}>Keep</button>
                            {:else}
                              <button type="button" class="btn icon danger" title="Delete this chart snapshot" aria-label={`Delete the ${r.symbol} chart: ${caption}`} onclick={() => (confirmShot = s.file)}><Icon name="trash" /></button>
                            {/if}
                          </figcaption>
                        </figure>
                      {/each}
                    </div>
                  {/if}
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="muted">{rows.length ? "No trades with this tag" : "No paper trades yet"}</p>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <p class="note">A chart snapshot is taken when a position opens on the symbol on the chart while this panel is open, and with Capture chart. Partial exits of one position share its journal entry. Saved on this computer.</p>
  {/if}
</section>

<style>
  h3 { margin: 10px 0 4px; font-size: 12px; font-weight: 600; }
  h3 button { font-weight: 600; padding: 0; border: 0; background: none; }
  p { margin: 2px 0; }
  .muted, .note, label { color: var(--muted); }
  label { display: flex; align-items: center; gap: 4px; margin: 6px 0; }
  input, select, button, textarea { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--faint); border-radius: 6px; padding: 3px 7px; }
  button { cursor: pointer; }
  button:disabled { opacity: 0.5; cursor: default; }
  .error { color: var(--down); }
  .up { color: var(--up); }
  .down { color: var(--down); }
  table { border-collapse: collapse; width: 100%; }
  th, td { padding: 3px 8px 3px 0; text-align: left; white-space: nowrap; }
  th { color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--faint); }
  td { border-bottom: 1px solid var(--grid); }
  td.text { white-space: normal; max-width: 260px; overflow-wrap: anywhere; }
  .edit { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0; }
  .tags { width: 200px; }
  textarea { flex: 1; min-width: 200px; resize: vertical; }
  .shots { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0; }
  figure { margin: 0; max-width: 420px; }
  img { display: block; max-width: 100%; border: 1px solid var(--faint); border-radius: 4px; }
  figcaption { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--muted); margin-top: 2px; }
</style>
