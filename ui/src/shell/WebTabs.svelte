<script lang="ts">
  import { popIn } from "../lib/ui/motion";
  import { siteLinks } from "../lib/links";
  import { closeWeb, openWeb, showWeb, web } from "../lib/ui/webTabs.svelte";

  let { symbol, currency = null }: { symbol: string; currency?: string | null } = $props();

  let open = $state(false);
  let root: HTMLDivElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();
  const shown = $derived(web.state.tabs.find((t) => t.id === web.state.active));
  const links = $derived(siteLinks(symbol, currency).filter((l) => !web.state.tabs.some((t) => t.url === l.url)));

  function pick(run: () => void) {
    run();
    open = false;
    trigger?.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      open = false;
      trigger?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    e.stopPropagation();
    const items = [...(root?.querySelectorAll<HTMLButtonElement>(".menu .item") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }

  $effect(() => {
    if (!open) return;
    root?.querySelector<HTMLButtonElement>(".menu .item[aria-current=true]")?.focus();
    const close = (e: PointerEvent) => {
      if (root && !root.contains(e.target as Node)) open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  });
</script>

<div class="web-tabs" bind:this={root}>
  <button class="trigger" class:on={!!shown} bind:this={trigger} title="Show the chart or a web page" aria-label="Show the chart or a web page: {shown?.title ?? "Chart"}" aria-expanded={open} onclick={() => (open = !open)}>
    <span>{shown?.title ?? "Chart"}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
  </button>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="menu" role="group" aria-label="Chart or web page" {onkeydown} in:popIn>
      <button class="item" aria-current={!shown} onclick={() => pick(() => showWeb(null))}>Chart</button>
      {#if web.state.tabs.length}
        <hr />
        {#each web.state.tabs as t (t.id)}
          <div class="row">
            <button class="item" aria-current={t.id === web.state.active} title={t.url} onclick={() => pick(() => showWeb(t.id))}>{t.title}</button>
            <button class="x" title="Close page" aria-label="Close {t.title}" onclick={() => closeWeb(t.id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
        {/each}
      {/if}
      {#if links.length}
        <hr />
        {#each links as l (l.site)}
          <button class="item" onclick={() => pick(() => openWeb(l.url, `${symbol} · ${l.label}`))}>{symbol} on {l.label}</button>
        {/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  .web-tabs {
    position: relative;
    flex: none;
  }
  button {
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 6px 0 9px;
    border-radius: 7px;
    background: var(--surface);
  }
  .trigger span {
    max-width: 96px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .trigger.on span {
    max-width: 320px;
  }
  .trigger.on {
    color: var(--accent);
  }
  svg {
    flex: none;
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 30;
    width: 250px;
    max-height: min(420px, 70vh);
    overflow-y: auto;
    padding: 5px;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 9px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  .row {
    display: flex;
    align-items: center;
  }
  .item {
    display: block;
    flex: 1;
    width: 100%;
    min-width: 0;
    min-height: 28px;
    padding: 4px 8px;
    border-radius: 6px;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item[aria-current="true"] {
    color: var(--accent);
    font-weight: 600;
  }
  .x {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 6px;
    color: var(--muted);
  }
  .item:hover,
  .item:focus-visible,
  .x:hover,
  .x:focus-visible {
    background: var(--bg);
  }
  hr {
    margin: 5px 4px;
    border: 0;
    border-top: 1px solid var(--faint);
  }
</style>
