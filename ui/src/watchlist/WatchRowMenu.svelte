<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { FLAGS, NOTE_MAX, type WatchFlag } from "../lib/watchlist/watchMeta";
  import { fadeOut, popIn } from "../lib/ui/motion";

  let {
    symbol,
    x,
    y,
    flag,
    note,
    canMove,
    onflag,
    onnote,
    onmove,
    ondivider,
    onclose,
  }: {
    symbol: string;
    x: number;
    y: number;
    flag: WatchFlag | undefined;
    note: string;
    canMove: boolean;
    onflag: (flag: WatchFlag | null) => void;
    onnote: (note: string) => void;
    onmove: (step: -1 | 1) => void;
    ondivider: () => void;
    onclose: () => void;
  } = $props();

  let el: HTMLDivElement | undefined = $state();
  let draft = $state(untrack(() => note));
  let left = $state(untrack(() => x));
  let top = $state(untrack(() => y));

  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }

  function commit() {
    if (draft.trim() !== note) onnote(draft);
  }

  function close() {
    commit();
    onclose();
  }

  onMount(() => {
    const prev = document.activeElement as HTMLElement | null;
    if (el) {
      const r = el.getBoundingClientRect();
      left = Math.max(4, Math.min(x, innerWidth - r.width - 4));
      top = Math.max(4, Math.min(y, innerHeight - r.height - 4));
      el.querySelector<HTMLElement>("button")?.focus();
    }
    const outside = (e: PointerEvent) => {
      if (el && !el.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onclose();
    };
    addEventListener("pointerdown", outside, true);
    addEventListener("keydown", key, true);
    return () => {
      removeEventListener("pointerdown", outside, true);
      removeEventListener("keydown", key, true);
      if (prev?.isConnected) prev.focus();
    };
  });
</script>

<div class="menu" use:portal in:popIn out:fadeOut role="dialog" aria-label="{symbol} options" bind:this={el} style="left: {left}px; top: {top}px">
  <div class="flags" role="group" aria-label="Flag">
    {#each FLAGS as f (f.id)}
      <button class="swatch" style="--c: {f.color}" aria-pressed={flag === f.id} title="{f.label} flag" aria-label="{f.label} flag" onclick={() => onflag(flag === f.id ? null : f.id)}></button>
    {/each}
    <button class="none" title="No flag" aria-label="No flag" aria-pressed={!flag} onclick={() => onflag(null)}>×</button>
  </div>
  <input
    aria-label="Note for {symbol}"
    placeholder="Note"
    maxlength={NOTE_MAX}
    bind:value={draft}
    onblur={commit}
    onkeydown={(e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        close();
      }
    }}
  />
  <div class="acts">
    <button disabled={!canMove} title={canMove ? "Move up (Alt+↑)" : "Sort by Order to move rows"} onclick={() => onmove(-1)}>Move up</button>
    <button disabled={!canMove} title={canMove ? "Move down (Alt+↓)" : "Sort by Order to move rows"} onclick={() => onmove(1)}>Move down</button>
    <button title="Add divider above" onclick={ondivider}>Add divider</button>
  </div>
</div>

<style>
  .menu {
    position: fixed;
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 200px;
    padding: 8px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--bg);
    box-shadow: var(--shadow);
    font-size: 12px;
  }
  .flags {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .swatch,
  .none {
    width: 20px;
    height: 20px;
    padding: 0;
    border-radius: 50%;
    cursor: pointer;
  }
  .swatch {
    border: 2px solid transparent;
    background: var(--c);
    background-clip: padding-box;
  }
  .swatch[aria-pressed="true"] {
    box-shadow: 0 0 0 2px var(--bg), 0 0 0 3px var(--text);
  }
  .none {
    margin-left: auto;
    border: 1px solid var(--faint);
    background: none;
    color: var(--muted);
    line-height: 1;
  }
  input {
    padding: 4px 7px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }
  .acts {
    display: flex;
    flex-direction: column;
  }
  .acts button {
    border: 0;
    background: none;
    padding: 4px 6px;
    border-radius: 6px;
    text-align: left;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .acts button:hover:not(:disabled) {
    background: var(--surface);
  }
  .acts button:disabled {
    color: var(--muted);
    cursor: default;
  }
</style>
