<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import { DRAW_GROUPS, toolAction, toolIcon, toolLabel, toolTitle, type GroupId } from "../lib/drawing/drawGroups";
  import { drawStrip, rememberTool, toggleDrawFavorite } from "../lib/drawing/drawStripStore.svelte";
  import { keyLabel } from "../lib/ui/keybinds";
  import type { Tool } from "../lib/drawing/drawTools";
  import type { Keybinds } from "../lib/types";

  let { tool, keybinds, onpick, docked = false, children }: { tool: Tool; keybinds?: Keybinds; onpick: (tool: Tool) => void; docked?: boolean; children?: Snippet } = $props();

  let open = $state<GroupId | null>(null);
  let top = $state(0);
  let left = $state(0);
  let root: HTMLDivElement | undefined = $state();
  let menu: HTMLDivElement | undefined = $state();
  let press: ReturnType<typeof setTimeout> | undefined;
  let held = false;

  $effect(() => rememberTool(tool));

  const group = $derived(DRAW_GROUPS.find((g) => g.id === open) ?? null);
  const shown = (g: (typeof DRAW_GROUPS)[number]) => drawStrip.last[g.id] ?? g.tools[0];
  const hotkey = (t: Tool) => {
    const a = toolAction(t);
    return a && keybinds?.[a] ? keyLabel(keybinds[a]) : "";
  };

  async function show(id: GroupId, focus: boolean) {
    const anchor = root?.querySelector<HTMLElement>(`[data-group="${id}"]`);
    open = id;
    await tick();
    if (!anchor || !root || !menu) return;
    if (docked) {
      const a = anchor.getBoundingClientRect();
      top = Math.max(4, Math.min(a.top, window.innerHeight - menu.offsetHeight - 4));
      left = a.right + 6;
      if (focus) menu.querySelector<HTMLButtonElement>("button.pick")?.focus();
      return;
    }
    const want = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top;
    top = Math.max(0, Math.min(want, root.clientHeight - menu.offsetHeight));
    if (focus) menu.querySelector<HTMLButtonElement>("button.pick")?.focus();
  }

  function close(refocus: boolean) {
    const id = open;
    open = null;
    if (refocus && id) root?.querySelector<HTMLButtonElement>(`[data-group="${id}"]`)?.focus();
  }

  function pick(t: Tool) {
    open = null;
    onpick(t);
  }

  function hold(id: GroupId) {
    held = false;
    clearTimeout(press);
    press = setTimeout(() => {
      held = true;
      void show(id, false);
    }, 450);
  }

  function groupKey(e: KeyboardEvent, id: GroupId) {
    if (e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    void show(id, true);
  }

  function menuKey(e: KeyboardEvent) {
    const items = [...(menu?.querySelectorAll<HTMLButtonElement>("button.pick") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") items[(i + 1) % items.length]?.focus();
    else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length]?.focus();
    else if (e.key === "Escape" || e.key === "ArrowLeft") close(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  function rootKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  }

  function outside(e: PointerEvent) {
    if (open && !root?.contains(e.target as Node)) open = null;
  }
</script>

<svelte:window onpointerdown={outside} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="drawing-tools" class:float={!docked} class:docked bind:this={root} onkeydown={rootKey}>
  <div class="strip" class:rail-group={docked} role={docked ? "group" : "toolbar"} aria-label="Drawing tools" aria-orientation={docked ? undefined : "vertical"}>
    <button aria-label="Cursor" aria-pressed={tool === "cursor"} title={toolTitle("cursor", keybinds)} onclick={() => pick("cursor")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={toolIcon("cursor")} /></svg></button>
    {#each DRAW_GROUPS as g (g.id)}
      {@const t = g.tools.includes(tool) ? tool : shown(g)}
      <div class="group">
        <button
          data-group={g.id}
          aria-label={toolLabel(t)}
          aria-pressed={tool === t}
          aria-haspopup="true"
          aria-expanded={open === g.id}
          title="{toolTitle(t, keybinds)} · {g.label}: hold, right-click or press Right arrow for more"
          onpointerdown={(e) => e.button === 0 && hold(g.id)}
          onpointerup={() => clearTimeout(press)}
          onpointerleave={() => clearTimeout(press)}
          oncontextmenu={(e) => { e.preventDefault(); clearTimeout(press); void show(g.id, false); }}
          onkeydown={(e) => groupKey(e, g.id)}
          onclick={() => { if (held) held = false; else pick(t); }}
        ><svg viewBox="0 0 24 24" aria-hidden="true"><path d={toolIcon(t)} /></svg></button>
        <span class="more" aria-hidden="true"></span>
      </div>
    {/each}
    <button aria-label="Eraser" aria-pressed={tool === "eraser"} title={toolTitle("eraser", keybinds)} onclick={() => pick("eraser")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={toolIcon("eraser")} /></svg></button>
    {#if drawStrip.favorites.length}
      <span class="sep" role="separator"></span>
      {#each drawStrip.favorites as t (t)}
        <button class="fav" aria-label="{toolLabel(t)} (favorite)" aria-pressed={tool === t} title={toolTitle(t, keybinds)} onclick={() => pick(t)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={toolIcon(t)} /></svg></button>
      {/each}
    {/if}
    {#if children}
      <span class="sep" role="separator"></span>
      {@render children()}
    {/if}
  </div>
  {#if group}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="flyout" bind:this={menu} role="group" aria-label={group.label} style:top="{top}px" style:left={docked ? `${left}px` : undefined} onkeydown={menuKey}>
      <div class="head">{group.label}</div>
      {#each group.tools as t (t)}
        {@const fav = drawStrip.favorites.includes(t)}
        <div class="row">
          <button class="pick" aria-pressed={tool === t} title={toolTitle(t, keybinds)} onclick={() => pick(t)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={toolIcon(t)} /></svg>
            <span>{toolLabel(t)}</span>
            {#if hotkey(t)}<kbd>{hotkey(t)}</kbd>{/if}
          </button>
          <button class="star" aria-pressed={fav} aria-label="{fav ? 'Unpin' : 'Pin'} {toolLabel(t)} {fav ? 'from' : 'to'} favorites" title={fav ? "Remove from favorites" : "Add to favorites"} onclick={() => toggleDrawFavorite(t)}>{fav ? "★" : "☆"}</button>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .float {
    position: absolute;
    top: 5px;
    left: 3px;
    bottom: 22px;
    pointer-events: none;
    z-index: 3;
  }
  .float .strip {
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 100%;
    overflow-y: auto;
    scrollbar-width: none;
    padding: 1px;
    border-radius: 4px;
    background: var(--bg);
    pointer-events: auto;
    cursor: default;
  }
  .float .strip :global(button) {
    border: 0;
    border-radius: 4px;
    padding: 4px 5px;
    font-size: 11px;
    background: var(--bg);
    color: var(--muted);
  }
  .float .strip :global(button[aria-pressed="true"]) { background: var(--surface); color: var(--text); }
  .float .strip :global(button:disabled) { opacity: 0.4; }
  .float .strip :global(button svg), .flyout svg {
    display: block;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .group { position: relative; }
  .strip .more {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 7px;
    height: 7px;
    padding: 0;
    border-radius: 0 0 4px 0;
    background: linear-gradient(135deg, transparent 50%, var(--muted) 50%);
    opacity: 0.6;
    pointer-events: none;
  }
  .group:hover .more { opacity: 1; }
  .sep { align-self: stretch; height: 1px; margin: 2px 3px; background: var(--faint); flex: none; }
  .docked .sep { margin: 4px 8px; }
  .docked .flyout { position: fixed; z-index: 40; max-height: calc(100vh - 8px); }
  .flyout {
    position: absolute;
    left: calc(100% + 4px);
    min-width: 190px;
    max-height: 100%;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
    pointer-events: auto;
    font-size: 11px;
  }
  .head { padding: 2px 6px 4px; color: var(--muted); font-size: 11px; }
  .row { display: flex; align-items: center; }
  .row button {
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .pick { flex: 1; display: flex; align-items: center; gap: 8px; padding: 4px 6px; text-align: left; }
  .pick span { flex: 1; }
  .pick[aria-pressed="true"], .row button:hover, .row button:focus-visible { background: var(--surface); }
  kbd { font: inherit; font-size: 11px; color: var(--muted); }
  .star { align-self: stretch; padding: 2px 7px; color: var(--muted); }
  .star[aria-pressed="true"] { color: var(--accent); }
</style>
