<script lang="ts">
  import { untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { ago, newsDate } from "../lib/format";
  import { fetchPublic } from "../lib/webFetch";
  import { WIRE_EVERY, WIRE_SOURCES, companyName, filterWire, googleReuters, mergeWire, wireItems, type WireItem, type WirePrefs, type WireSourceId } from "../lib/market/newswire";
  import { paneIn } from "../lib/ui/motion";
  import { peek } from "../lib/watchlist/peek.svelte";
  import type { WatchQuote } from "../lib/types";

  let { now, watchlist, prefs = $bindable(), onopen }: { now: number; watchlist: string[]; prefs: WirePrefs; onopen: (a: { link: string }) => void } = $props();

  let items = $state.raw<WireItem[]>([]);
  let failed = $state<string[]>([]);
  let loading = $state(false);
  let loaded = $state(false);
  let lastAt = $state(0);
  let text = $state("");
  let mine = $state(false);
  let names = $state<Record<string, string>>({});
  let visible = $state(document.visibilityState === "visible");
  let scrolled = $state(false);
  let list: HTMLUListElement | undefined = $state();
  const unseen = new SvelteSet<string>();

  const offset = -new Date().getTimezoneOffset() * 60;
  const badge = Object.fromEntries(WIRE_SOURCES.map((s) => [s.id, s.badge]));
  const rows = $derived(filterWire(items, prefs.off, text, mine ? watchlist : null, names));
  const newCount = $derived(rows.filter((r) => unseen.has(r.link)).length);
  const mineQuery = $derived(mine ? watchlist.slice(0, 8).map((s) => `"${names[s] ? companyName(names[s]) : s}"`).join(" OR ") : "");
  const offKey = $derived(prefs.off.join());
  const every = $derived(prefs.every);
  const active = $derived((!prefs.paused || !loaded) && visible);

  $effect(() => {
    if (!mine || !watchlist.length) return;
    const symbols = [...watchlist];
    untrack(() => invoke<WatchQuote[]>("get_watch_quotes", { symbols }).then((ws) => (names = Object.fromEntries(ws.flatMap((w) => (w.quote?.name ? [[w.symbol, w.quote.name]] : []))))).catch(console.warn));
  });

  let seq = 0;
  async function load() {
    const id = ++seq;
    const extra = mineQuery ? [googleReuters(`(${mineQuery})`)] : [];
    const jobs = WIRE_SOURCES.filter((s) => !prefs.off.includes(s.id)).flatMap((s) => [...s.urls, ...(s.id === "reuters" ? extra : [])].map((url) => ({ s, url })));
    loading = true;
    const res = await Promise.allSettled(jobs.map((j) => fetchPublic(j.url).then((xml) => wireItems(j.s.id, xml))));
    if (id !== seq) return;
    loading = false;
    lastAt = Date.now();
    failed = [...new Set(jobs.filter((_, i) => res[i].status === "rejected").map((j) => j.s.label))];
    const fresh = res.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    const known = new Set(items.flatMap((i) => [i.key, i.link]));
    const next = mergeWire([items, fresh]);
    if (loaded) for (const it of next) if (!known.has(it.key) && !known.has(it.link)) unseen.add(it.link);
    items = next;
    loaded = true;
  }

  let lastKey = "";
  $effect(() => {
    if (!active) return;
    const key = `${offKey}|${mineQuery}`;
    const ms = every * 1000;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await load();
      if (live) timer = setTimeout(tick, ms);
    };
    untrack(() => {
      const wait = key === lastKey ? Math.max(0, lastAt + ms - Date.now()) : 0;
      lastKey = key;
      timer = setTimeout(tick, wait);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  });

  function toggle(id: WireSourceId) {
    prefs.off = prefs.off.includes(id) ? prefs.off.filter((x) => x !== id) : [...prefs.off, id];
  }

  function seen(node: Element, link: string) {
    if (!unseen.has(link)) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(t);
      if (e.isIntersecting) t = setTimeout(() => unseen.delete(link), 4000);
    });
    io.observe(node);
    return { destroy: () => (io.disconnect(), clearTimeout(t)) };
  }

  function toTop() {
    list?.scrollTo({ top: 0, behavior: "smooth" });
  }
</script>

<svelte:document onvisibilitychange={() => (visible = document.visibilityState === "visible")} />

<div class="controls">
  <div class="btn-group" role="group" aria-label="Sources">
    {#each WIRE_SOURCES as s (s.id)}
      <button class="btn" aria-pressed={!prefs.off.includes(s.id)} title={s.label} onclick={() => toggle(s.id)}>{s.badge}</button>
    {/each}
  </div>
  <button class="btn" aria-pressed={mine} disabled={!watchlist.length} title={watchlist.length ? "Only headlines that mention a watchlist ticker or company" : "Your watchlist is empty"} onclick={() => (mine = !mine)}>My symbols</button>
  <input type="search" placeholder="Filter headlines…" aria-label="Filter headlines" spellcheck="false" autocomplete="off" maxlength="60" bind:value={text} />
  <select aria-label="Refresh every" title="Refresh every" bind:value={prefs.every}>
    {#each WIRE_EVERY as s (s)}<option value={s}>{s < 60 ? `${s} s` : `${s / 60} min`}</option>{/each}
  </select>
  <button class="btn icon" title={prefs.paused ? "Resume auto-refresh" : "Pause auto-refresh"} aria-label={prefs.paused ? "Resume auto-refresh" : "Pause auto-refresh"} onclick={() => (prefs.paused = !prefs.paused)}><Icon name={prefs.paused ? "play" : "pause"} /></button>
</div>
<p class="status" aria-live="polite">
  Public RSS feeds, not the licensed Reuters or Dow Jones terminal wires.
  {#if loading}<span>Updating…</span>{:else if lastAt}<span>Updated {ago(lastAt / 1000, now)}{prefs.paused ? ", paused" : ""}.</span>{/if}
  {#if failed.length}<span class="bad">Failed: {failed.join(", ")}.</span>{/if}
</p>

{#if !loaded}
  <div class="msg" aria-busy="true">Loading the newswire…</div>
{:else if items.length === 0}
  <div class="msg">No headlines from the selected feeds</div>
{:else if rows.length === 0}
  <div class="msg">No headlines match these filters</div>
{:else}
  <div class="wrap">
    {#if scrolled && newCount}
      <button class="pill-new" onclick={toTop}>{newCount} new</button>
    {/if}
    <ul class="list" bind:this={list} onscroll={() => (scrolled = (list?.scrollTop ?? 0) > 40)}>
      {#each rows as a (a.link)}
        <li in:paneIn use:seen={a.link}>
          <button class="row" title={a.link} onclick={() => onopen(a)}>
            <span class="title">{#if unseen.has(a.link)}<span class="new">New</span>{/if}{a.title}</span>
            <span class="meta">
              <span class="src">{a.source === "reuters" ? a.publisher : badge[a.source]}</span>
              {#each a.symbols as ticker}<span class="ticker" use:peek={ticker}>{ticker}</span>{/each}
              <time datetime={new Date(a.published * 1000).toISOString()} title={newsDate(a.published, offset)}>{ago(a.published, now)}</time>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 0 0;
  }
  input,
  select {
    min-width: 0;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: inherit;
    font: inherit;
    padding: 3px 6px;
  }
  input {
    flex: 1 1 120px;
  }
  .status {
    margin: 4px 0 0;
    font-size: 11px;
    color: var(--muted);
  }
  .bad {
    color: var(--down);
  }
  .wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .pill-new {
    position: absolute;
    z-index: 1;
    top: 10px;
    left: 50%;
    translate: -50% 0;
    padding: 2px 10px;
    border: 0;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font: inherit;
    font-size: 11.5px;
    cursor: pointer;
  }
  .list {
    flex: 1;
    min-height: 0;
    margin: 6px 0 0;
    padding: 0 6px 0 0;
    list-style: none;
    overflow: auto;
    overscroll-behavior: contain;
  }
  li + li {
    border-top: 1px solid var(--faint);
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
    padding: 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .row:hover,
  .row:focus-visible {
    background: var(--surface);
  }
  .title {
    font-weight: 600;
    line-height: 1.3;
  }
  .new {
    margin-right: 6px;
    padding: 0 5px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11px;
    vertical-align: 1px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .src,
  .ticker {
    padding: 0 4px;
    border: 1px solid var(--faint);
    border-radius: 4px;
    font-size: 11px;
  }
  .src {
    font-weight: 650;
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    color: var(--muted);
    text-align: center;
  }
</style>
