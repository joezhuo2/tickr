<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { chartLayouts, setChartLayouts } from "../lib/chart/layoutStore.svelte";
  import { MAX_NAME, deleteNamed, findNamed, renameNamed, saveNamed, type ChartSetup } from "../lib/chart/layouts";
  import { keyTip } from "../lib/ui/keybinds";
  import { saveError } from "../lib/ui/storage";

  let { capture, onapply, disabled = false, hotkey = "" }: {
    hotkey?: string;
    capture: () => ChartSetup;
    onapply: (setup: ChartSetup) => Promise<string | null>;
    disabled?: boolean;
  } = $props();

  const FULL = "Not saved: tickr's storage is full. Delete some saved backtest runs or layouts, then try again.";
  let open = $state(false);
  let name = $state("");
  let renaming = $state<string | null>(null);
  let renameTo = $state("");
  let note = $state<string | null>(null);
  let busy = $state(false);

  export function show() {
    open = true;
    note = null;
  }

  function result(r: ReturnType<typeof saveNamed>, done: string): boolean {
    if (typeof r === "string") {
      note = r;
      return false;
    }
    if (!setChartLayouts(r)) {
      note = saveError(FULL);
      return false;
    }
    note = done;
    return true;
  }

  export function save(as: string): string | null {
    const existed = findNamed(chartLayouts.list, as);
    const r = saveNamed(chartLayouts.list, as, capture());
    if (!result(r, existed ? `Overwrote ${existed.name}` : `Saved ${as.trim()}`)) return note;
    name = "";
    return null;
  }

  export async function load(as: string): Promise<string | null> {
    const l = findNamed(chartLayouts.list, as);
    if (!l) return `No layout named ${as}`;
    busy = true;
    const error = await onapply(l).catch((e) => `${l.name} did not load. Try again. (${e})`);
    busy = false;
    note = error ?? `Loaded ${l.name}`;
    return error;
  }

  function rename(from: string) {
    if (result(renameNamed(chartLayouts.list, from, renameTo), `Renamed to ${renameTo.trim()}`)) renaming = null;
  }

  function remove(n: string) {
    note = setChartLayouts(deleteNamed(chartLayouts.list, n)) ? `Deleted ${n}` : saveError(FULL);
  }

  let root: HTMLDivElement | undefined = $state();
  $effect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (root && !root.contains(e.target as Node)) open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  });
</script>

<div class="layouts" bind:this={root}>
  <button class="icon" class:on={open} aria-expanded={open} title={keyTip("Chart layouts: save and load the whole chart setup", hotkey)} aria-label="Chart layouts" {disabled} onclick={() => (open ? (open = false) : show())}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 17.5h7M17.5 14v7" /></svg>
  </button>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="panel" role="dialog" aria-label="Chart layouts" tabindex="-1" onkeydown={(e) => { if (e.key === "Escape") open = false; }}>
      <form onsubmit={(e) => { e.preventDefault(); save(name); }}>
        <input aria-label="Layout name" placeholder="Layout name" maxlength={MAX_NAME} bind:value={name} />
        <button type="submit" class="btn" disabled={!name.trim()}>Save</button>
      </form>
      {#if chartLayouts.list.length}
        <ul>
          {#each chartLayouts.list as l (l.name)}
            <li>
              {#if renaming === l.name}
                <form onsubmit={(e) => { e.preventDefault(); rename(l.name); }}>
                  <input aria-label="New name for {l.name}" maxlength={MAX_NAME} bind:value={renameTo} />
                  <button type="submit" class="btn">OK</button>
                  <button type="button" class="btn" onclick={() => (renaming = null)}>Cancel</button>
                </form>
              {:else}
                <button class="name" title="Load {l.name}: {l.symbol}" disabled={busy} onclick={() => load(l.name)}>{l.name}<span>{l.symbol}</span></button>
                <button class="btn icon" title="Overwrite {l.name} with the current setup" aria-label="Overwrite {l.name}" onclick={() => save(l.name)}><Icon name="save" /></button>
                <button class="btn icon" title="Rename {l.name}" aria-label="Rename {l.name}" onclick={() => { renaming = l.name; renameTo = l.name; }}><Icon name="edit" /></button>
                <button class="btn icon danger" title="Delete {l.name}" aria-label="Delete {l.name}" onclick={() => remove(l.name)}><Icon name="trash" /></button>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p>Saves the symbol, range, interval, chart type, studies and panes, the chart grid and Pine scripts on or off.</p>
      {/if}
      {#if note}<p class="note" role="status">{note}</p>{/if}
    </div>
  {/if}
</div>

<style>
  .layouts {
    position: relative;
    display: flex;
  }
  .icon {
    display: flex;
    align-items: center;
    border: 0;
    background: none;
    padding: 3px 6px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
  }
  .icon.on {
    background: var(--bg);
    color: var(--text);
  }
  .icon:disabled {
    opacity: 0.4;
    cursor: default;
  }
  svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .panel {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    width: 320px;
    padding: 10px;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
    display: grid;
    gap: 8px;
  }
  form,
  li {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
    max-height: 260px;
    overflow: auto;
  }
  input,
  .panel button {
    font: inherit;
    font-size: 12px;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 6px;
  }
  input {
    flex: 1;
    min-width: 0;
  }
  .panel button {
    cursor: pointer;
  }
  .panel button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .panel .name {
    flex: 1;
    min-width: 0;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name span {
    margin-left: 6px;
    color: var(--muted);
  }
  p {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
