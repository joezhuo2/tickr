<!-- Ported from thinking-orbs (MIT, Copyright (c) 2026 Jakub Antalik); full notice in lib/thinkingOrb.ts. -->
<script lang="ts">
  import { ORB_LABELS, orbPainter, paintFrame, type OrbSize, type OrbState } from "../lib/ui/thinkingOrb";

  let { state: orb, size = 20, label }: { state: OrbState; size?: OrbSize; label?: string } = $props();

  let canvas = $state<HTMLCanvasElement | undefined>();
  let dark = $state(true);
  let reduced = $state(false);

  function themeDark(el: Element | null): boolean {
    for (let node = el; node; node = node.parentElement) {
      const attr = node.getAttribute("data-theme");
      if (attr === "dark" || node.classList.contains("dark")) return true;
      if (attr === "light" || node.classList.contains("light")) return false;
    }
    return typeof matchMedia === "undefined" || matchMedia("(prefers-color-scheme: dark)").matches;
  }

  $effect(() => {
    if (typeof matchMedia === "undefined") return;
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const resolve = () => {
      dark = themeDark(canvas ?? null);
      reduced = motion.matches;
    };
    resolve();
    scheme.addEventListener("change", resolve);
    motion.addEventListener("change", resolve);
    const mo = new MutationObserver(resolve);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"], subtree: true });
    return () => {
      scheme.removeEventListener("change", resolve);
      motion.removeEventListener("change", resolve);
      mo.disconnect();
    };
  });

  $effect(() => {
    if (!canvas) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { speed, frame } = orbPainter(orb, size);
    const isDark = dark;
    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      paintFrame(ctx, frame(t), isDark);
    };
    if (reduced) {
      draw(0.6);
      return;
    }
    let raf = 0;
    const loop = () => {
      draw((performance.now() / 1000) * speed);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  });
</script>

<span class="orb" role="status" aria-label={label ?? ORB_LABELS[orb]}><canvas bind:this={canvas} aria-hidden="true" style:width="{size}px" style:height="{size}px"></canvas></span>

<style>
  .orb {
    display: inline-block;
    vertical-align: middle;
    flex: none;
  }
  canvas {
    display: block;
  }
</style>
