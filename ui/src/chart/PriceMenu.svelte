<script lang="ts">
  import type { Scene } from "../lib/chart/paint/scene";
  import { priceActions, type PriceAction } from "../lib/chart/priceMenu";
  import type { Pixel } from "../lib/drawing/drawing";
  import { num } from "../lib/format";
  import { priceDigits } from "../lib/instrument";

  let { scene, onopen, onpriceaction }: {
    scene: Scene;
    onopen: (p: Pixel) => void;
    onpriceaction?: (action: PriceAction, price: number) => void;
  } = $props();

  const priceText = (p: number) => num(p, priceDigits(scene.chart?.meta.symbol, p));
  const menuItems = $derived(scene.priceMenu ? priceActions(scene.priceMenu.price, scene.candles.at(-1)?.c ?? null, priceText(scene.priceMenu.price), !!onpriceaction) : []);

  function runPriceAction(a: PriceAction) {
    const m = scene.priceMenu;
    scene.priceMenu = null;
    if (!m) return;
    if (a.id === "level") { if (!scene.drawingBusy) scene.tools.addDrawing({ id: 0, kind: "hline", points: [{ t: m.t, price: m.price }], text: "" }); }
    else if (a.id === "copy") navigator.clipboard.writeText(String(m.price)).catch(console.warn);
    else onpriceaction?.(a, m.price);
  }
</script>

{#if scene.plusY != null && scene.geo.n > 0}
  <span class="axis-price" style:left="{scene.width - scene.PAD.r + 2}px" style:top="{scene.plusY - 9}px" style:width="{scene.PAD.r - 4}px">{priceText(scene.geo.price(scene.plusY))}</span>
  <button class="axis-plus" aria-label="Price actions" title="Alert, level, paper order or copy at this price" style:left="{scene.width - scene.PAD.r + 2}px" style:top="{scene.plusY - 9}px" onpointerdown={(e) => e.stopPropagation()} onclick={() => onopen({ x: scene.width - scene.PAD.r, y: scene.plusY! })}>+</button>
{/if}
{#if scene.priceMenu}
  <div class="price-menu" role="menu" tabindex="-1" aria-label="Price actions" style:left="{Math.max(4, Math.min(scene.priceMenu.x, scene.width - 212))}px" style:top="{Math.max(4, Math.min(scene.priceMenu.y, scene.height - 8 - menuItems.length * 24))}px" onpointerdown={(e) => e.stopPropagation()} onpointermove={(e) => e.stopPropagation()}>
    {#each menuItems as item (item.label)}
      <button role="menuitem" disabled={item.action.id === "level" && scene.drawingBusy} onclick={() => runPriceAction(item.action)}>{item.label}</button>
    {/each}
  </div>
{/if}

<style>
  .price-menu {
    position: absolute;
    z-index: 3;
    display: flex;
    flex-direction: column;
    width: 208px;
    padding: 3px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
    cursor: default;
  }
  .price-menu button { height: 24px; padding: 0 8px; border: 0; border-radius: 4px; background: none; color: var(--text); font-size: 12px; text-align: left; cursor: pointer; }
  .price-menu button:hover:not(:disabled), .price-menu button:focus-visible { background: var(--surface); }
  .axis-price { position: absolute; z-index: 2; box-sizing: border-box; height: 18px; padding-left: 20px; border: 1px solid var(--faint); border-radius: 3px; background: var(--tooltip-bg); color: var(--text); font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; pointer-events: none; }
  .axis-plus { position: absolute; z-index: 2; box-sizing: border-box; width: 18px; height: 18px; padding: 0; border: 1px solid var(--faint); border-radius: 3px; background: var(--surface); color: var(--text); font-size: 13px; line-height: 16px; cursor: pointer; }
  .axis-plus:hover, .axis-plus:focus-visible { border-color: var(--accent); color: var(--accent); outline: none; }
</style>
