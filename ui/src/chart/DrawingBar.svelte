<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import type { Scene } from "../lib/chart/paint/scene";
  import { DRAWING_COLORS, ICONS, INTERVAL_CLASSES, MAX_TEMPLATES, WIDTHS, clampWidth, saveTemplate, toggleVisible, visibleOn, type DrawingStyle } from "../lib/drawing/drawing";
  import { drawingStyles, setDrawingStyles } from "../lib/drawing/drawingStyleStore.svelte";
  import type { Drawing } from "../lib/types";
  import DrawingTree from "./DrawingTree.svelte";

  let { scene, tools, treeOpen = $bindable() }: { scene: Scene; tools: Scene["tools"]; treeOpen: boolean } = $props();

  let stylesOpen = $state(false);
  let visibleOpen = $state(false);
  let templateName = $state("");

  const styleOf = (d: Drawing): DrawingStyle => ({ color: d.color ?? "", width: d.width || 1, dashed: !!d.dashed });

  function addTemplate(d: Drawing) {
    setDrawingStyles({ ...drawingStyles, templates: saveTemplate(drawingStyles.templates, templateName, styleOf(d)) });
    templateName = "";
  }
</script>

{#if scene.chart}
  <div class="drawing-bar">
  {#if tools.tool === "icon" || tools.selectedDrawing?.kind === "icon"}
    <div class="drawing-tools drawing-style" role="toolbar" aria-label="Icon">
      {#each ICONS as item}
        <button aria-label={item.label} title={item.label} aria-pressed={(tools.tool === "icon" ? tools.iconGlyph : tools.selectedDrawing?.icon) === item.icon} disabled={tools.tool !== "icon" && (scene.drawingBusy || !!tools.selectedDrawing?.locked)} onclick={() => { if (tools.tool === "icon") tools.iconGlyph = item.icon; else tools.restyle({ icon: item.icon }); }}>{item.glyph}</button>
      {/each}
    </div>
  {/if}
  {#if tools.selectedDrawing}
    {@const d = tools.selectedDrawing}
    {@const def = drawingStyles.defaults[d.kind]}
    <div class="drawing-tools drawing-style" role="toolbar" aria-label="Drawing style">
      {#each DRAWING_COLORS as color}
        <button class="swatch color-box" aria-label={color ? `Color ${color}` : "Default color"} aria-pressed={(d.color ?? "") === color} disabled={scene.drawingBusy} style:--swatch={color || "var(--muted)"} onclick={() => tools.restyle({ color })}></button>
      {/each}
      <select aria-label="Line width" title="Line width" value={d.width || 1} disabled={scene.drawingBusy} onchange={(e) => tools.restyle({ width: clampWidth(Number(e.currentTarget.value)) })}>
        {#each WIDTHS as w}<option value={w}>{w}px</option>{/each}
      </select>
      <button class="btn icon" title="Dashed line" aria-label="Dashed" aria-pressed={!!d.dashed} disabled={scene.drawingBusy} onclick={() => tools.restyle({ dashed: !d.dashed })}><Icon name="dash" /></button>
      <span class="sep" aria-hidden="true"></span>
      <button aria-label="Save as default for this tool" aria-pressed={!!def && def.color === (d.color ?? "") && def.width === (d.width || 1) && def.dashed === !!d.dashed} title="New drawings of this tool start with this style" onclick={() => setDrawingStyles({ ...drawingStyles, defaults: { ...drawingStyles.defaults, [d.kind]: styleOf(d) } })}>Default</button>
      <button aria-label="Style templates" aria-pressed={stylesOpen} aria-expanded={stylesOpen} title="Style templates" onclick={() => (stylesOpen = !stylesOpen)}>Templates</button>
      <button aria-label="Visible on intervals" aria-pressed={!!d.visible?.length} aria-expanded={visibleOpen} title="Choose the candle intervals this drawing shows on" onclick={() => (visibleOpen = !visibleOpen)}>Intervals</button>
      <div class="btn-group">
      {#if d.kind === "text" || d.kind === "callout"}
        <button class="btn icon" aria-label="Edit text" title="Edit text (double-click)" disabled={scene.drawingBusy} onclick={() => tools.editText(d)}><Icon name="edit" /></button>
      {/if}
      <button class="btn icon" aria-label="Clone" title="Clone (Ctrl+D); copy and paste with Ctrl+C and Ctrl+V" disabled={scene.drawingBusy || tools.list.length >= 200} onclick={() => tools.pasteDrawing(d)}><Icon name="copy" /></button>
      <button class="btn icon" aria-label="Lock" aria-pressed={!!d.locked} title="Lock: locked drawings cannot be moved or deleted" disabled={scene.drawingBusy} onclick={() => tools.restyle({ locked: !d.locked })}><Icon name="lock" /></button>
      </div>
    </div>
    {#if visibleOpen}
      <div class="drawing-tools drawing-style" role="group" aria-label="Visible on">
        <span class="label">Visible on</span>
        <button aria-pressed={!d.visible?.length} disabled={scene.drawingBusy} onclick={() => tools.restyle({ visible: undefined })}>All intervals</button>
        {#each INTERVAL_CLASSES as c}
          <button aria-pressed={!!d.visible?.includes(c.cls)} disabled={scene.drawingBusy} onclick={() => tools.restyle({ visible: toggleVisible(d.visible, c.cls) })}>{c.label}</button>
        {/each}
        {#if !visibleOn(d, scene.intervalCls)}<span class="label">Hidden on this interval</span>{/if}
      </div>
    {/if}
    {#if stylesOpen}
      <div class="drawing-tools drawing-style" role="group" aria-label="Style templates">
        {#each drawingStyles.templates as t (t.name)}
          <button class="template" aria-label="Apply template {t.name}" disabled={scene.drawingBusy} style:--swatch={t.color || "var(--muted)"} onclick={() => tools.restyle({ color: t.color, width: t.width, dashed: t.dashed })}>{t.name}</button>
          <button class="btn icon" aria-label="Delete template {t.name}" title="Delete template" onclick={() => setDrawingStyles({ ...drawingStyles, templates: drawingStyles.templates.filter((x) => x.name !== t.name) })}><Icon name="close" /></button>
        {/each}
        <input aria-label="Template name" placeholder="Template name" maxlength="40" bind:value={templateName} onkeydown={(e) => { if (e.key === "Enter") addTemplate(d); }} />
        <button disabled={!templateName.trim() || (drawingStyles.templates.length >= MAX_TEMPLATES && !drawingStyles.templates.some((x) => x.name === templateName.trim()))} title="Save the current style under this name" onclick={() => addTemplate(d)}>Save style</button>
      </div>
    {/if}
  {/if}
  {#if treeOpen}
    <DrawingTree symbol={tools.drawingSymbol} list={tools.list} selected={tools.selected} interval={scene.intervalCls} busy={scene.drawingBusy} onselect={tools.selectDrawing} onchange={tools.treeChange} onclose={() => { treeOpen = false; scene.wrap?.focus(); }} />
  {/if}
  </div>
{/if}

<style>
  .drawing-bar {
    position: absolute;
    top: 5px;
    left: 40px;
    right: 96px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    pointer-events: none;
  }
  .drawing-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    cursor: default;
    pointer-events: auto;
    background: var(--bg);
    border-radius: 4px;
  }
  .drawing-tools button {
    border: 0;
    border-radius: 4px;
    padding: 3px 5px;
    font-size: 11px;
    background: var(--bg);
    color: var(--muted);
  }
  .drawing-tools button[aria-pressed="true"] { background: var(--surface); color: var(--text); }
  .drawing-tools button:disabled { opacity: 0.4; }
  .drawing-tools select { font-size: 11px; padding: 2px 4px; }
  .drawing-style { align-items: center; padding: 2px 4px; border: 1px solid var(--faint); border-radius: 7px; }
  .drawing-style .sep { width: 1px; height: 16px; margin: 0 4px; background: var(--faint); }
  .drawing-style .btn-group { margin-left: 6px; }
  .drawing-style .swatch { width: 14px; height: 14px; padding: 0; background: var(--swatch); }
  .drawing-style .swatch[aria-pressed="true"] { background: var(--swatch); box-shadow: 0 0 0 2px var(--text); }
  .drawing-style .template { border-left: 3px solid var(--swatch); color: var(--text); }
  .drawing-style input { width: 110px; font-size: 11px; padding: 1px 4px; }
  .drawing-style .label { font-size: 11px; color: var(--muted); padding: 0 4px; }
</style>
