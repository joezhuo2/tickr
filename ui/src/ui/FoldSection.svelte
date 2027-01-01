<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { expand } from "../lib/ui/motion";
  import { readFold, writeFold } from "../lib/ui/fold";

  let { id, label, count, storageKey, children }: {
    id: string;
    label: string;
    count: number;
    storageKey: string;
    children: Snippet;
  } = $props();

  let open = $state(untrack(() => readFold(storageKey)));

  function toggle() {
    open = !open;
    writeFold(storageKey, open);
  }
</script>

<h3>
  <button type="button" class="fold" aria-expanded={open} aria-controls={id} title={`${open ? "Collapse" : "Expand"} ${label.toLowerCase()}`} aria-label={`${label}, ${count}`} onclick={toggle}>
    <svg class="chev" class:open viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
    {label} <span class="count">{count}</span>
  </button>
</h3>
{#if open}
  <div {id} transition:expand>{@render children()}</div>
{/if}

<style>
  h3 {
    margin: 4px 0 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .fold {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-transform: inherit;
    letter-spacing: inherit;
    cursor: pointer;
  }
  .fold:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .chev {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    transition: transform var(--motion-base) var(--ease-out);
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .count {
    padding: 0 5px;
    border-radius: 8px;
    background: var(--surface);
    font-variant-numeric: tabular-nums;
  }
</style>
