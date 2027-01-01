<script lang="ts">
  import { tickLoad } from "../lib/chart/tickFeed.svelte";
  import { SECOND_INTERVALS, TICK_INTERVALS, intervalHint, isTradeInterval, intervalLabel, parseInterval, pickerIntervals } from "../lib/types";

  let {
    value,
    label,
    recent = [],
    disabled = false,
    trades,
    onchange,
  }: {
    value: string;
    label: string;
    recent?: readonly string[];
    disabled?: boolean;
    trades?: string | null;
    onchange: (interval: string) => void;
  } = $props();

  const seconds = $derived([...new Set([...SECOND_INTERVALS, ...[...recent, value].filter((i) => i.endsWith("s") && isTradeInterval(i))])].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)));
  const groups = $derived([["Seconds", seconds], ["Ticks", TICK_INTERVALS]] as const);

  let typing = $state(false);
  let text = $state("");
  const parsed = $derived(text.trim() ? parseInterval(text) : null);
  const error = $derived(parsed && "error" in parsed ? parsed.error : null);
  const hint = $derived(error ?? (parsed && "hint" in parsed ? parsed.hint : null) ?? "Seconds (s), minutes (m), hours (h), days (D), weeks (W) or months (mo)");

  function pick(next: string) {
    if (next !== "custom") return onchange(next);
    text = "";
    typing = true;
  }

  function apply() {
    if (!parsed || "error" in parsed) return;
    typing = false;
    onchange(parsed.interval);
  }

  function focus(node: HTMLInputElement) {
    node.focus();
  }
</script>

{#if typing}
  <span class="custom">
    <input
      use:focus
      aria-label={`${label}, custom`}
      aria-invalid={!!error}
      placeholder="45s, 4h, 2D"
      maxlength="8"
      spellcheck="false"
      bind:value={text}
      onkeydown={(e) => {
        if (e.key === "Enter") apply();
        else if (e.key === "Escape") typing = false;
      }}
      onblur={() => (typing = false)}
    />
    <span class="hint" class:error role={error ? "alert" : "status"}>{hint}</span>
  </span>
{:else}
  <select aria-label={label} {value} {disabled} onchange={(e) => pick(e.currentTarget.value)}>
    <option value="auto">Auto</option>
    {#each pickerIntervals([...recent, value]) as i (i)}
      <option value={i} title={intervalHint(i) ?? undefined}>{intervalLabel(i)}</option>
    {/each}
    {#if trades !== undefined || isTradeInterval(value)}
      {#each groups as [name, list] (name)}
        <optgroup label={trades ? `${name} (${trades})` : name}>
          {#each list as i (i)}
            <option value={i} disabled={!!trades && i !== value} title={trades ?? intervalHint(i) ?? undefined}>{intervalLabel(i)}</option>
          {/each}
        </optgroup>
      {/each}
    {/if}
    <option value="custom">Custom…</option>
  </select>
  {#if trades !== undefined && tickLoad.busy}
    <span class="loading" role="status">Loading trades… {tickLoad.trades.toLocaleString()}</span>
  {/if}
{/if}

<style>
  select,
  input {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px;
    font-size: 12px;
  }
  .custom {
    position: relative;
    display: inline-flex;
  }
  input {
    width: 9ch;
  }
  .hint {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 30;
    width: 240px;
    padding: 6px 8px;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    box-shadow: var(--shadow);
    font-size: 11px;
    color: var(--muted);
  }
  .hint.error {
    color: var(--down);
  }
  .loading {
    margin-left: 6px;
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }
</style>
