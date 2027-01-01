<script lang="ts">
  import { onMount, tick } from "svelte";
  import { backdrop, dialog, fadeOut, duration, paneIn } from "../lib/ui/motion";
  import { modal } from "../lib/ui/modal";
  import { inline, parseChangelog, searchReleases, type Release } from "../lib/ui/changelog";

  let { version = "", onclose }: { version?: string; onclose: () => void } = $props();

  const PAGE = 6;
  let all = $state.raw<Release[] | null>(null);
  let query = $state("");
  let shown = $state(PAGE);
  let active = $state("");
  let scrolled = $state(false);
  let panel: HTMLDivElement | undefined = $state();
  let scroller: HTMLDivElement | undefined = $state();
  let sentinel: HTMLDivElement | undefined = $state();
  let nav: HTMLElement | undefined = $state();

  const found = $derived(all ? searchReleases(all, query) : []);
  const visible = $derived(found.slice(0, shown));

  onMount(async () => {
    panel?.focus();
    try {
      all = parseChangelog((await import("../../../CHANGELOG.md?raw")).default);
    } catch (e) {
      console.warn(e);
      all = [];
    }
    if (version) await jump(version);
    else active = all?.[0]?.version ?? "";
  });

  $effect(() => {
    if (!sentinel || !scroller) return;
    void visible.length;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && requestAnimationFrame(() => (shown += PAGE)), { root: scroller });
    io.observe(sentinel);
    return () => io.disconnect();
  });

  $effect(() => {
    if (active) nav?.querySelector(`[data-nav="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest" });
  });

  async function jump(v: string) {
    const i = found.findIndex((r) => r.version === v);
    if (i < 0) return;
    if (i >= shown) shown = i + PAGE;
    await tick();
    const el = scroller?.querySelector<HTMLElement>(`[data-v="${CSS.escape(v)}"]`);
    if (scroller && el) scroller.scrollTop = el.offsetTop - scroller.offsetTop;
    active = v;
  }

  function onscroll() {
    if (!scroller) return;
    scrolled = scroller.scrollTop > 240;
    const edge = scroller.scrollTop + scroller.offsetTop + 8;
    for (const el of scroller.querySelectorAll<HTMLElement>("[data-v]")) {
      if (el.offsetTop + el.offsetHeight > edge) return void (active = el.dataset.v ?? "");
    }
  }

  function search() {
    shown = PAGE;
    if (scroller) scroller.scrollTop = 0;
    active = found[0]?.version ?? "";
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    onclose();
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" bind:this={panel} role="dialog" tabindex="-1" aria-modal="true" use:modal aria-label="Changelog" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>Changelog</h2>
      <input type="search" placeholder="Search the changelog…" aria-label="Search the changelog" spellcheck="false" autocomplete="off" bind:value={query} oninput={search} />
      <button class="close" aria-label="Close" title="Close (Esc)" onclick={onclose}>×</button>
    </header>
    <div class="body">
      <nav bind:this={nav} aria-label="Versions">
        {#if all}
          {#each found as r (r.version)}
            <button type="button" data-nav={r.version} class:on={active === r.version} aria-current={active === r.version ? "true" : undefined} onclick={() => jump(r.version)}>v{r.version}</button>
          {/each}
        {:else}
          {#each { length: 12 }, i (i)}<span class="sk navsk"></span>{/each}
        {/if}
      </nav>
      <div class="content" bind:this={scroller} {onscroll}>
        {#each visible as r (r.version)}
          <article data-v={r.version}>
            <h3>v{r.version}{#if r.date}<time datetime={r.date}>{r.date}</time>{/if}</h3>
            {#each r.groups as g, i (i)}
              {#if g.heading}<h4>{g.heading}</h4>{/if}
              <ul>
                {#each g.items as item, j (j)}
                  <li>{#each inline(item) as p, k (k)}{#if p.kind === "bold"}<b>{p.text}</b>{:else if p.kind === "code"}<code>{p.text}</code>{:else}{p.text}{/if}{/each}</li>
                {/each}
              </ul>
            {/each}
          </article>
        {/each}
        {#if !all || found.length > visible.length}
          <div class="more" bind:this={sentinel} aria-busy="true" aria-label="Loading more versions">
            {#each { length: all ? 1 : 3 }, i (i)}
              <span class="sk title"></span>
              {#each [92, 78, 85, 60] as w (w)}<span class="sk line" style:width="{w}%"></span>{/each}
            {/each}
          </div>
        {:else if !found.length}
          <p class="muted">Nothing in the changelog matches “{query.trim()}”.</p>
        {/if}
      </div>
      {#if scrolled}
        <button type="button" class="top" title="Back to top" aria-label="Back to top" transition:paneIn onclick={() => scroller?.scrollTo({ top: 0, behavior: duration("base") ? "smooth" : "auto" })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.35);
  }
  .panel {
    position: relative;
    width: min(760px, calc(100% - 32px));
    height: min(620px, calc(100% - 32px));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 14px 16px 16px;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
  }
  .panel:focus {
    outline: none;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  header input {
    flex: 1;
    max-width: 260px;
    margin-right: auto;
    font: inherit;
    font-size: 12px;
    padding: 5px 10px;
    border-radius: 7px;
    border: 1px solid var(--faint);
    background: var(--surface);
    color: var(--text);
    outline: none;
  }
  header input:focus {
    border-color: var(--accent);
  }
  .close {
    border: 0;
    background: none;
    font-size: 18px;
    line-height: 1;
    color: var(--muted);
    cursor: pointer;
  }
  .close:hover {
    color: var(--text);
  }
  .body {
    position: relative;
    flex: 1;
    display: flex;
    gap: 14px;
    min-height: 0;
    margin-top: 8px;
  }
  nav {
    flex: 0 0 84px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-right: 10px;
    border-right: 1px solid var(--faint);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  nav button {
    flex: none;
    border: 0;
    border-radius: 6px;
    padding: 4px 8px;
    background: none;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: left;
    cursor: pointer;
  }
  nav button:hover {
    color: var(--text);
  }
  nav button.on {
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
  }
  nav button:focus-visible,
  .top:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .navsk {
    flex: none;
    height: 14px;
    margin: 4px 0;
  }
  .content {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-right: 8px;
    font-size: 12px;
    line-height: 1.45;
  }
  article {
    padding-bottom: 10px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--faint);
  }
  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 600;
  }
  time {
    font-size: 11px;
    font-weight: 400;
    color: var(--muted);
  }
  h4 {
    margin: 8px 0 2px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  ul {
    margin: 0;
    padding-left: 16px;
  }
  li {
    margin: 4px 0;
  }
  code {
    padding: 0 3px;
    border-radius: 4px;
    background: var(--surface);
    font-size: 11px;
  }
  .more {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 12px;
  }
  .title {
    width: 90px;
    height: 16px;
    margin-top: 4px;
  }
  .line {
    height: 11px;
  }
  .muted {
    color: var(--muted);
  }
  .top {
    position: absolute;
    right: 18px;
    bottom: 6px;
    width: 30px;
    height: 30px;
    padding: 6px;
    border: 1px solid var(--faint);
    border-radius: 50%;
    background: var(--surface);
    color: var(--muted);
    box-shadow: var(--shadow);
    cursor: pointer;
    transition: color var(--motion-fast) var(--ease-out), transform var(--motion-fast) var(--ease-out);
  }
  .top:hover {
    color: var(--text);
    transform: translateY(-2px);
  }
  .top:active {
    transform: scale(0.92);
  }
  .top svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (max-width: 520px) {
    nav {
      display: none;
    }
  }
</style>
