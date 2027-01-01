<script lang="ts">
  import ColorPicker from "../ui/ColorPicker.svelte";
  import Icon from "../ui/Icon.svelte";
  import { NOTE_MAX } from "../lib/chart/notes";
  import type { Scene } from "../lib/chart/paint/scene";
  import { MAIN_PRESETS } from "../lib/ui/display";

  let { scene, tools, note, text = $bindable(), color = $bindable() }: {
    scene: Scene;
    tools: Scene["tools"];
    note: { id: number | null; x: number; y: number };
    text: string;
    color: string;
  } = $props();
</script>

<div class="note-pop" role="dialog" aria-label="Note" style:left="{Math.max(4, Math.min(note.x + 10, scene.width - 244))}px" style:top="{Math.max(4, Math.min(note.y + 10, scene.height - 170))}px">
  <!-- svelte-ignore a11y_autofocus -->
  <textarea aria-label="Note text" rows="5" maxlength={NOTE_MAX} autofocus bind:value={text} onkeydown={(e) => { if (e.key === "Escape") { e.stopPropagation(); tools.noteEdit = null; } }}></textarea>
  <div class="note-actions">
    <button aria-label="Note color" title="Note color" class="swatch color-box" style:--swatch={color || "var(--accent)"} onclick={() => (tools.notePicking = true)}></button>
    <button class="btn" onclick={tools.saveNote} disabled={scene.drawingBusy || !text.trim()}>Save</button>
    {#if note.id != null}<button class="btn icon danger" title="Delete note" aria-label="Delete note" onclick={tools.deleteNote} disabled={scene.drawingBusy}><Icon name="trash" /></button>{/if}
    <button class="btn icon end" title="Close (Escape)" aria-label="Close note" onclick={() => (tools.noteEdit = null)}><Icon name="close" /></button>
  </div>
</div>
{#if tools.notePicking}
  <ColorPicker label="Note color" value={color} presets={MAIN_PRESETS} onchange={(hex) => { color = hex; }} onreset={() => { color = ""; tools.notePicking = false; }} onclose={() => (tools.notePicking = false)} />
{/if}

<style>
  .note-pop {
    position: absolute;
    z-index: 3;
    width: 240px;
    padding: 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
  }
  .note-pop textarea { box-sizing: border-box; width: 100%; resize: none; font: inherit; font-size: 12px; }
  .note-actions { display: flex; align-items: center; gap: 4px; margin-top: 4px; }
  .note-actions .end { margin-left: auto; }
  .note-actions .swatch { width: 16px; height: 16px; padding: 0; border-radius: 50%; background: var(--swatch); }
</style>
