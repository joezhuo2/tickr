<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
  import { onMount, untrack } from "svelte";
  import { samplePoints, siteName } from "../lib/ui/webTabs";
  import { closeWeb, renameWeb, web } from "../lib/ui/webTabs.svelte";

  let host: HTMLDivElement;
  let loading = $state(true);
  let error = $state<string | null>(null);
  let title = $state("");
  const id = $derived(web.state.active);
  const tab = $derived(web.state.tabs.find((t) => t.id === id));

  let sent = "";
  let ready = false;
  let gone = false;
  let frame = 0;

  function place() {
    frame = 0;
    if (!ready || !host) return;
    const b = host.getBoundingClientRect();
    const shown = !error && b.width > 4 && b.height > 4 && samplePoints(b).every(([x, y]) => host.contains(document.elementFromPoint(x, y)));
    const rect = shown ? { x: b.left, y: b.top, w: b.width, h: b.height } : null;
    const key = JSON.stringify(rect);
    if (key === sent) return;
    sent = key;
    invoke("web_place", { rect }).catch(console.warn);
  }

  function schedule() {
    frame ||= requestAnimationFrame(place);
  }

  const act = (action: string) => invoke("web_act", { action }).catch(console.warn);

  function inBrowser() {
    if (error && tab) invoke("open_news", { url: tab.url }).catch(console.warn);
    else act("browser");
  }

  $effect(() => {
    const url = id == null ? null : untrack(() => tab?.url);
    if (!url) return;
    loading = true;
    title = "";
    error = null;
    invoke("web_open", { url }).then(
      () => {
        if (gone) return void invoke("web_close").catch(console.warn);
        ready = true;
        sent = "";
        schedule();
      },
      (e) => {
        error = String(e);
        loading = false;
        schedule();
      },
    );
  });

  onMount(() => {
    const page = getCurrentWebviewWindow().listen<{ title: string | null; loading: boolean | null }>("web-page", ({ payload }) => {
      if (payload.title) {
        title = payload.title;
        if (tab && tab.title === siteName(tab.url)) renameWeb(title);
      }
      if (payload.loading != null) loading = payload.loading;
    });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(host);
    const covers = new MutationObserver(schedule);
    covers.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "open"] });
    const again = () => {
      sent = "";
      schedule();
    };
    window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", again);
    document.addEventListener("transitionend", schedule);
    document.addEventListener("animationend", schedule);
    return () => {
      gone = true;
      page.then((off) => off());
      sizes.disconnect();
      covers.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", again);
      document.removeEventListener("transitionend", schedule);
      document.removeEventListener("animationend", schedule);
      invoke("web_close").catch(console.warn);
    };
  });
</script>

<div class="web" role="region" aria-label="Web page">
  <div class="bar" role="toolbar" aria-label="Web page controls">
    <button title="Back" aria-label="Page back" onclick={() => act("back")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
    <button title="Forward" aria-label="Page forward" onclick={() => act("forward")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
    <button title="Reload" aria-label="Reload page" onclick={() => act("reload")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6M20 5v6h-6" /></svg></button>
    <span class="title" aria-live="polite">{title || (loading ? "Loading…" : tab?.title)}</span>
    <button title="Open in your browser" aria-label="Open in your browser" onclick={inBrowser}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg></button>
    <button title="Close page" aria-label="Close page" onclick={() => id != null && closeWeb(id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
  </div>
  <div class="host" bind:this={host}>
    {#if error}<p>Could not open the page: {error}</p>{/if}
  </div>
</div>

<style>
  .web {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    background: var(--bg);
  }
  .bar {
    flex: none;
    display: flex;
    align-items: center;
    gap: 2px;
    height: 34px;
    padding: 0 4px;
    border-bottom: 1px solid var(--faint);
  }
  .title {
    flex: 1;
    min-width: 0;
    padding: 0 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--muted);
  }
  button {
    flex: none;
    width: 26px;
    height: 26px;
    padding: 5px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  button:hover,
  button:focus-visible {
    background: var(--surface);
    color: var(--text);
  }
  svg {
    display: block;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .host {
    flex: 1;
    min-height: 0;
  }
  p {
    margin: 0;
    padding: 24px;
    text-align: center;
    font-size: 13px;
    color: var(--muted);
  }
</style>
