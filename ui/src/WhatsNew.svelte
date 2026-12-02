<script lang="ts">
  import { getVersion } from "@tauri-apps/api/app";
  import { invoke } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
  import { RELEASES_URL, highlights, releaseSection, shouldShow, type Highlight } from "./lib/changelog";
  import { whatsNew } from "./lib/whatsNew.svelte";

  const KEY = "tickr.seenVersion";
  let version = $state("");
  let notes = $state<{ items: Highlight[]; more: number } | null>(null);

  onMount(async () => {
    if (window.__TICKR_CHART__) return;
    try {
      version = await getVersion();
    } catch {
      return;
    }
    let seen: string | null = null;
    try {
      seen = localStorage.getItem(KEY);
      localStorage.setItem(KEY, version);
    } catch {
      return;
    }
    if (shouldShow(seen, version, window.__TICKR_INIT__?.tour_seen === true)) whatsNew.open = true;
  });

  $effect(() => {
    if (whatsNew.open && !notes) void load();
  });

  async function load() {
    try {
      const [{ default: text }, v] = await Promise.all([import("../../CHANGELOG.md?raw"), version ? Promise.resolve(version) : getVersion()]);
      version = v;
      const section = releaseSection(text, v);
      notes = section ? highlights(section) : { items: [], more: 0 };
    } catch (e) {
      console.warn(e);
      notes = { items: [], more: 0 };
    }
  }

  function onkeydown(e: KeyboardEvent) {
    if (!whatsNew.open || e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    whatsNew.open = false;
  }
</script>

<svelte:window {onkeydown} />

{#if whatsNew.open}
  <section class="card" aria-label="What's new in tickr">
    <header>
      <b>What's new{version ? ` in v${version}` : ""}</b>
      <button class="x" title="Close (Esc)" aria-label="Close what's new" onclick={() => (whatsNew.open = false)}>×</button>
    </header>
    {#if notes}
      {#if notes.items.length}
        <ul>
          {#each notes.items as h, i (i)}<li>{#if h.title}<b>{h.title}:</b> {/if}{h.text}</li>{/each}
        </ul>
      {:else}
        <p>No highlights for this version.</p>
      {/if}
      {#if version}
        <button class="link" title="Open the release notes in your browser" aria-label="Open the full release notes" onclick={() => invoke("open_news", { url: `${RELEASES_URL}v${version}` }).catch(console.warn)}>
          {notes.more ? `Full release notes (${notes.more} more)` : "Full release notes"}
        </button>
      {/if}
    {:else}
      <p aria-busy="true">Loading…</p>
    {/if}
  </section>
{/if}

<style>
  .card {
    position: fixed;
    right: 16px;
    bottom: 40px;
    z-index: 10;
    width: min(340px, calc(100vw - 32px));
    max-height: 60vh;
    overflow: auto;
    box-sizing: border-box;
    padding: 10px 12px 12px;
    border: 1px solid var(--faint);
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
    font-size: 12px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
  }
  .x {
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 16px;
    cursor: pointer;
  }
  .x:hover {
    color: var(--text);
  }
  ul {
    margin: 8px 0;
    padding-left: 16px;
  }
  li {
    margin: 4px 0;
    line-height: 1.35;
  }
  p {
    color: var(--muted);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
</style>
