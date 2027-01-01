<script lang="ts">
  import { tick } from "svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import { addDays, localDay } from "../lib/market/calendar";
  import { addMonths, clampDay, monthGrid, parseDateText, withDay } from "../lib/ui/dateGrid";
  import { place } from "../lib/ui/micro";

  let {
    value = $bindable(""),
    type = "date",
    min,
    max,
    class: cls = "",
    autofocus = false,
    iconFirst = false,
    onchange,
    onkeydown,
    ...rest
  }: HTMLInputAttributes & { iconFirst?: boolean } = $props();

  const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const lo = $derived(min ? String(min) : undefined);
  const hi = $derived(max ? String(max) : undefined);
  let text = $state("");
  let open = $state(false);
  let active = $state(localDay());
  let pos = $state({ left: 0, top: 0 });
  let root: HTMLSpanElement | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let pop: HTMLDivElement | undefined = $state();
  const month = $derived(active.slice(0, 7));
  const days = $derived(monthGrid(month, lo, hi));
  const today = localDay();
  const timed = $derived(type === "datetime-local");
  const shown = (v: string | null | undefined) => (timed ? (v ?? "").replace("T", " ") : (v ?? ""));
  const day = $derived(parseDateText(value ?? "", timed)?.slice(0, 10) ?? "");

  $effect(() => {
    text = shown(value);
  });

  const parse = (s: string) => (s === "" ? "" : parseDateText(s, timed));
  const ok = (s: string) => {
    const v = parse(s);
    return v === "" || (v !== null && clampDay(v, lo, hi) === v);
  };
  const long = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { ...opts, timeZone: "UTC" });

  function grab(node: HTMLInputElement) {
    if (autofocus) node.focus();
  }

  async function focusActive() {
    await tick();
    pop?.querySelector<HTMLButtonElement>(`[data-iso="${active}"]`)?.focus();
  }

  async function show() {
    active = clampDay(day || today, lo, hi);
    open = true;
    await tick();
    if (!root || !pop) return;
    const p = place(root.getBoundingClientRect(), pop.offsetWidth, pop.offsetHeight, innerWidth, innerHeight, "below", "start", 4);
    pos = { left: p.left, top: p.top };
    void focusActive();
  }

  function close(refocus: boolean) {
    open = false;
    if (refocus) input?.focus();
  }

  async function pick(iso: string) {
    value = timed ? clampDay(withDay(value ?? "", iso), lo, hi) : iso;
    text = shown(value);
    close(true);
    await tick();
    input?.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function typed(e: Event & { currentTarget: HTMLInputElement }) {
    text = e.currentTarget.value;
    if (ok(text)) value = parse(text) ?? "";
  }

  function commit(e: Event & { currentTarget: EventTarget & HTMLInputElement }) {
    const el = e.currentTarget;
    if (!ok(el.value)) {
      text = el.value = shown(value);
      return;
    }
    value = parse(el.value) ?? "";
    el.value = value;
    onchange?.(e);
    el.value = text = shown(value);
  }

  function inputKey(e: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) {
    if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      void show();
      return;
    }
    if (open && e.key === "Escape") {
      e.stopPropagation();
      close(false);
      return;
    }
    onkeydown?.(e);
  }

  function move(next: string) {
    active = clampDay(next, lo, hi);
    void focusActive();
  }

  function gridKey(e: KeyboardEvent) {
    e.stopPropagation();
    const steps: Record<string, () => string> = {
      ArrowLeft: () => addDays(active, -1),
      ArrowRight: () => addDays(active, 1),
      ArrowUp: () => addDays(active, -7),
      ArrowDown: () => addDays(active, 7),
      PageUp: () => addMonths(active, -1),
      PageDown: () => addMonths(active, 1),
    };
    if (e.key === "Escape") close(true);
    else if (steps[e.key] && (e.target as Element).matches("[data-iso]")) move(steps[e.key]());
    else return;
    e.preventDefault();
  }

  function outside(e: PointerEvent) {
    if (open && !root?.contains(e.target as Node)) close(false);
  }

  function leave(e: FocusEvent) {
    if (open && !root?.contains(e.relatedTarget as Node | null)) close(false);
  }
</script>

<svelte:window onpointerdown={outside} />

{#snippet opener()}
  <button type="button" class="open" aria-label="Choose date" aria-haspopup="dialog" aria-expanded={open} onclick={() => (open ? close(true) : void show())}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
  </button>
{/snippet}

{#if type !== "date" && !timed}
  <input {...rest} {type} {min} {max} class={cls} bind:value {onchange} {onkeydown} use:grab />
{:else}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span
    class="date-input {cls}"
    bind:this={root}
    onfocusout={leave}
    onpointerdown={(e) => e.stopPropagation()}
    ondblclick={(e) => e.stopPropagation()}
    oncontextmenu={(e) => e.stopPropagation()}
  >
    {#if iconFirst}{@render opener()}{/if}
    <input
      {...rest}
      bind:this={input}
      type="text"
      class:timed
      inputmode="numeric"
      placeholder={timed ? "YYYY-MM-DD HH:MM" : "YYYY-MM-DD"}
      maxlength={timed ? 16 : 10}
      spellcheck="false"
      autocomplete="off"
      value={text}
      aria-invalid={!ok(text)}
      oninput={typed}
      onchange={commit}
      onkeydown={inputKey}
      use:grab
    />
    {#if !iconFirst}{@render opener()}{/if}
    {#if open}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="pop"
        bind:this={pop}
        role="dialog"
        tabindex="-1"
        aria-label="Choose date"
        style:left="{pos.left}px"
        style:top="{pos.top}px"
        onkeydown={gridKey}
      >
        <div class="head">
          <button type="button" aria-label="Previous month" disabled={!!lo && month <= lo.slice(0, 7)} onclick={() => (active = clampDay(addMonths(active, -1), lo, hi))}>‹</button>
          <strong aria-live="polite">{long(`${month}-01`, { month: "long", year: "numeric" })}</strong>
          <button type="button" aria-label="Next month" disabled={!!hi && month >= hi.slice(0, 7)} onclick={() => (active = clampDay(addMonths(active, 1), lo, hi))}>›</button>
        </div>
        <div class="grid">
          {#each WEEKDAYS as w (w)}<span class="wd" aria-hidden="true">{w}</span>{/each}
          {#each days as d (d.iso)}
            <button
              type="button"
              class="day"
              class:out={!d.inMonth}
              data-iso={d.iso}
              tabindex={d.iso === active ? 0 : -1}
              aria-label={long(d.iso, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
              aria-pressed={d.iso === day}
              aria-current={d.iso === today ? "date" : undefined}
              disabled={d.disabled}
              onclick={() => pick(d.iso)}>{d.day}</button
            >
          {/each}
        </div>
      </div>
    {/if}
  </span>
{/if}

<style>
  .date-input {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }
  input {
    width: 13ch;
    padding: 4px 8px;
    font: inherit;
    font-variant-numeric: tabular-nums;
  }
  input.timed {
    width: 19ch;
  }
  button {
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }
  button:hover:not(:disabled),
  button:focus-visible {
    background: var(--surface);
    color: var(--text);
    outline: none;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .open {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 3px;
  }
  .open svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .pop {
    position: fixed;
    z-index: 1900;
    width: 224px;
    padding: 8px;
    border: 1px solid var(--faint);
    border-radius: 10px;
    background: var(--bg);
    color: var(--text);
    box-shadow: var(--shadow);
    font-size: 12px;
    cursor: default;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  .head button {
    width: 24px;
    height: 24px;
    font-size: 16px;
    line-height: 1;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
  }
  .wd {
    padding: 2px 0;
    color: var(--muted);
    font-size: 11px;
    text-align: center;
  }
  .day {
    height: 26px;
    padding: 0;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .day.out {
    color: var(--muted);
  }
  .day[aria-current="date"] {
    box-shadow: inset 0 0 0 1px var(--faint);
  }
  .day:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .day[aria-pressed="true"] {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
