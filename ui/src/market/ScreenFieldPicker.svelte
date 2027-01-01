<script module lang="ts">
  const FAV_KEY = "tickr.screenFieldFavs";
  const RECENT_KEY = "tickr.screenFieldRecent";
  const RECENT_MAX = 8;

  function stored(key: string): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 100) : [];
    } catch {
      return [];
    }
  }

  function keep(key: string, list: string[]) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {
      /* storage unavailable */
    }
  }

  const prefs = $state({ favs: stored(FAV_KEY), recent: stored(RECENT_KEY) });
</script>

<script lang="ts">
  import { CATALOGUE, CATALOGUE_GROUPS, fieldById, searchFields, type ScreenField } from "../lib/market/screenFields";

  let { label, chosen, onpick, keepOpen = false }: { label: string; chosen?: string[]; onpick: (id: string) => void; keepOpen?: boolean } = $props();

  let open = $state(false);
  let query = $state("");
  let expanded = $state<string[]>([]);

  const results = $derived(searchFields(query));
  const searching = $derived(query.trim().length > 0);
  const known = (ids: string[]) => ids.flatMap((id) => fieldById(id) ?? []);
  const favs = $derived(known(prefs.favs));
  const recent = $derived(known(prefs.recent));

  function pick(f: ScreenField) {
    prefs.recent = [f.id, ...prefs.recent.filter((id) => id !== f.id)].slice(0, RECENT_MAX);
    keep(RECENT_KEY, prefs.recent);
    onpick(f.id);
    if (!keepOpen) {
      open = false;
      query = "";
    }
  }

  function toggleFav(f: ScreenField) {
    prefs.favs = prefs.favs.includes(f.id) ? prefs.favs.filter((id) => id !== f.id) : [...prefs.favs, f.id];
    keep(FAV_KEY, prefs.favs);
  }

  function toggleGroup(g: string) {
    expanded = expanded.includes(g) ? expanded.filter((x) => x !== g) : [...expanded, g];
  }
</script>

{#snippet row(f: ScreenField)}
  <span class="row">
    <button class="pick" aria-pressed={chosen ? chosen.includes(f.id) : undefined} title={f.group} onclick={() => pick(f)}>
      {#if chosen}<span class="check" aria-hidden="true">{chosen.includes(f.id) ? "✓" : ""}</span>{/if}{f.label}
    </button>
    <button class="fav" class:on={prefs.favs.includes(f.id)} aria-pressed={prefs.favs.includes(f.id)} aria-label={`Favourite ${f.label}`} title="Favourite" onclick={() => toggleFav(f)}>{prefs.favs.includes(f.id) ? "★" : "☆"}</button>
  </span>
{/snippet}

<details class="fpick" bind:open>
  <summary>{label}</summary>
  {#if open}
    <div class="panel">
      <!-- svelte-ignore a11y_autofocus -->
      <input type="search" placeholder={`Search ${CATALOGUE.length} fields`} aria-label={`${label}: search fields`} autofocus bind:value={query} />
      {#if !searching}
        {#if favs.length}
          <div class="sec"><span class="head">Favourites</span>{#each favs as f (f.id)}{@render row(f)}{/each}</div>
        {/if}
        {#if recent.length}
          <div class="sec"><span class="head">Recent</span>{#each recent as f (f.id)}{@render row(f)}{/each}</div>
        {/if}
      {/if}
      {#each CATALOGUE_GROUPS as g (g)}
        {@const list = results.filter((f) => f.group === g)}
        {#if list.length}
          {@const shown = searching || expanded.includes(g)}
          <div class="sec">
            <button class="group" aria-expanded={shown} onclick={() => toggleGroup(g)} disabled={searching}>
              <span aria-hidden="true">{shown ? "▾" : "▸"}</span>
              {g} <span class="count">{list.length}</span>
            </button>
            {#if shown}{#each list as f (f.id)}{@render row(f)}{/each}{/if}
          </div>
        {/if}
      {/each}
      {#if !results.length}<p class="empty">No field matches “{query}”.</p>{/if}
    </div>
  {/if}
</details>

<style>
  .fpick {
    flex: 1 1 260px;
    min-width: 0;
    font-size: 11px;
  }
  .fpick summary {
    cursor: pointer;
    color: var(--muted);
    font-weight: 600;
  }
  .fpick summary:hover {
    color: var(--text);
  }
  .panel {
    margin-top: 4px;
    max-height: 320px;
    overflow-y: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  input {
    width: 100%;
    box-sizing: border-box;
    padding: 3px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg, var(--surface));
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
  .sec {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    align-items: center;
  }
  .head {
    width: 100%;
    color: var(--muted);
    font-weight: 600;
  }
  .group {
    width: 100%;
    text-align: left;
    color: var(--muted);
    font-weight: 600;
  }
  .group:disabled {
    cursor: default;
  }
  .count {
    opacity: 0.7;
    font-weight: 400;
  }
  .row {
    display: inline-flex;
    align-items: center;
  }
  button {
    border: 0;
    background: none;
    padding: 1px 2px;
    color: var(--text);
    cursor: pointer;
    font: inherit;
  }
  .pick:hover,
  .group:hover:not(:disabled) {
    color: var(--accent);
  }
  .check {
    display: inline-block;
    width: 10px;
    color: var(--accent);
  }
  .fav {
    color: var(--muted);
  }
  .fav.on {
    color: var(--accent);
  }
  .empty {
    margin: 0;
    color: var(--muted);
  }
</style>
