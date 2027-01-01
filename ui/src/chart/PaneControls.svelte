<script lang="ts">
  import { mergeUp, movePane, paneName, resizePanes, unmerge, type PaneId, type PaneState, type PaneSizes, type Slot } from "../lib/chart/panes";
  import { panes, setPanes } from "../lib/chart/paneStore.svelte";
  import type { Scene } from "../lib/chart/paint/scene";
  import { openPineEditor, updatePineScript } from "../lib/pine/pineStore.svelte";
  import { isHidden, openIndicators, setHidden } from "../lib/studies/indicatorStore.svelte";
  import { removeInstance } from "../lib/studies/studyStore.svelte";

  let { scene, layout, paneOn, maxPane = $bindable() }: {
    scene: Scene;
    layout: PaneState;
    paneOn: (id: PaneId) => boolean;
    maxPane: Slot | null;
  } = $props();

  const paneTools = $derived([
    ...(scene.geo.hidePrice ? [] : [{ ids: ["price", ...scene.geo.overlays] as Slot[], top: scene.PAD.t }]),
    ...scene.geo.slots.map((s) => ({ ids: s.ids as Slot[], top: s.top })),
  ]);

  function legendEdit(key: string) {
    scene.legendHover = null;
    if (key.startsWith("pine:")) openPineEditor(Number(key.slice(5)));
    else openIndicators(`study:${key.split("-")[0]}`, key);
  }

  function legendRemove(key: string) {
    scene.legendHover = null;
    setHidden(key, false);
    if (key.startsWith("pine:")) updatePineScript(Number(key.slice(5)), { on: false });
    else removeInstance(key);
  }

  function layoutPanes(next: typeof panes) {
    if (next !== layout) setPanes(next);
  }

  let paneDrag: { y: number; border: number; sizes: PaneSizes; heights: Record<string, number> } | null = null;

  function borderDown(e: PointerEvent, border: number) {
    e.stopPropagation();
    if (!scene.geo.sizes || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    paneDrag = { y: e.clientY, border, sizes: scene.geo.sizes, heights: panes.heights ?? {} };
  }

  function borderMove(e: PointerEvent) {
    e.stopPropagation();
    if (paneDrag) setPanes({ ...layout, heights: resizePanes(paneDrag.heights, paneDrag.sizes, paneDrag.border, e.clientY - paneDrag.y) });
  }

  function borderUp(e: PointerEvent) {
    e.stopPropagation();
    paneDrag = null;
  }

  function borderKey(e: KeyboardEvent, border: number) {
    if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || !scene.geo.sizes) return;
    e.preventDefault();
    e.stopPropagation();
    setPanes({ ...layout, heights: resizePanes(panes.heights ?? {}, scene.geo.sizes, border, (e.shiftKey ? 40 : 10) * (e.key === "ArrowUp" ? -1 : 1)) });
  }
</script>

{#if scene.candles.length && scene.legendHover}
  {@const h = scene.legendHover}
  {@const off = isHidden(h.key)}
  <div class="pane-tools legend-tools" role="toolbar" aria-label="Indicator" style:left="{h.x + h.w + 4}px" style:top="{h.y - 3}px">
    <button title={off ? "Show" : "Hide"} aria-label={off ? "Show indicator" : "Hide indicator"} aria-pressed={off} onclick={() => setHidden(h.key, !off)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={off ? "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 4l16 16" : "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"} /></svg>
    </button>
    <button title="Settings" aria-label="Indicator settings" onclick={() => legendEdit(h.key)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>
    </button>
    <button title="Remove" aria-label="Remove indicator" onclick={() => legendRemove(h.key)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  </div>
{/if}
{#if scene.candles.length}
  {#each paneTools as p, k (p.ids.join())}
    {@const id = p.ids[0]}
    {@const name = p.ids.map((s) => paneName(s)).join(" + ")}
    {@const maxed = maxPane != null && p.ids.includes(maxPane)}
    <div class="pane-tools" class:maxed role="toolbar" aria-label="{name} pane" style:top="{p.top + 6}px" style:right="{scene.PAD.r + 4}px">
      {#if id !== "price" && !scene.geo.hidePrice}
        <button title="Move {name} up" aria-label="Move {name} pane up" disabled={k <= 1} onclick={() => layoutPanes(movePane(layout, id, -1, paneOn))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
        </button>
        <button title="Move {name} down" aria-label="Move {name} pane down" disabled={k === paneTools.length - 1} onclick={() => layoutPanes(movePane(layout, id, 1, paneOn))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        {#if p.ids.length === 1}
          <button title="Merge {name} into the {k === 1 ? 'price pane' : 'pane above'} on its own scale" aria-label="Merge {name} pane into the {k === 1 ? 'price pane' : 'pane above'}" onclick={() => layoutPanes(mergeUp(layout, id, paneOn))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16M12 20V9M8 13l4-4 4 4" /></svg>
          </button>
        {/if}
      {/if}
      {#if p.ids.length > 1}
        <button title="Unmerge {name}" aria-label="Unmerge {name}" onclick={() => layoutPanes(unmerge(layout, id))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 3v5M9 6l3 3 3-3M12 21v-5M9 18l3-3 3 3" /></svg>
        </button>
      {/if}
      {#if p.ids.length === 1 && scene.outputs.byKey.has(id)}
        <button title="Remove {name}" aria-label="Remove {name} study" onclick={() => removeInstance(id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      {/if}
      <button title={maxed ? "Restore panes (Escape)" : `Maximize ${name} (double-click a lower pane's header)`} aria-label={maxed ? "Restore panes" : `Maximize ${name} pane`} aria-pressed={maxed} onclick={() => (maxPane = maxed ? null : id)}>
        {#if maxed}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>
        {:else}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
        {/if}
      </button>
    </div>
  {/each}
{/if}
{#if scene.candles.length && scene.geo.sizes}
  {#each scene.geo.slots as s, k (s.ids.join())}
    {@const name = s.ids.map((x) => paneName(x)).join(" + ")}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div class="pane-border" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Resize {name} pane" aria-valuenow={Math.round(scene.geo.sizes.sizes[k + 1])} title="Drag to resize {name}; arrow keys nudge it, double-click resets all pane heights" style:top="{s.top - 3}px" style:left="{scene.PAD.l}px" style:right="{scene.PAD.r}px" onpointerdown={(e) => borderDown(e, k + 1)} onpointermove={borderMove} onpointerup={borderUp} onpointercancel={borderUp} onkeydown={(e) => borderKey(e, k + 1)} ondblclick={(e) => { e.stopPropagation(); setPanes({ ...layout, heights: undefined }); }}></div>
  {/each}
{/if}

<style>
  .pane-tools {
    position: absolute;
    display: flex;
    gap: 6px;
    z-index: 1;
    cursor: default;
    opacity: 0;
    transition: opacity var(--motion-fast) var(--ease-out);
  }
  :global(.chart:hover) .pane-tools,
  .pane-tools:focus-within,
  .pane-tools.maxed {
    opacity: 1;
  }
  .pane-border {
    position: absolute;
    height: 6px;
    z-index: 1;
    cursor: row-resize;
  }
  .pane-border:hover,
  .pane-border:focus-visible {
    background: color-mix(in srgb, var(--accent) 35%, transparent);
    outline: none;
  }
  .pane-tools button {
    position: relative;
    width: 18px;
    height: 18px;
    padding: 2px;
    border: 0;
    border-radius: 4px;
    background: var(--bg);
    color: var(--muted);
    cursor: pointer;
  }
  .pane-tools button::before {
    content: "";
    position: absolute;
    inset: -3px;
  }
  .pane-tools button:hover:not(:disabled) {
    background: var(--surface);
    color: var(--text);
  }
  .pane-tools button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .pane-tools svg {
    display: block;
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
