import { cubicOut } from "svelte/easing";
import { fade, fly, slide } from "svelte/transition";

export type Speed = "fast" | "base" | "slow";

export function ms(value: string): number {
  const v = value.trim();
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : n;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

export function duration(speed: Speed): number {
  return ms(token(`--motion-${speed}`));
}

export function paneIn(node: Element, { y = 6, speed = "base" }: { y?: number; speed?: Speed } = {}) {
  return fly(node, { y, duration: duration(speed), easing: cubicOut });
}

export function sideIn(node: Element) {
  return slide(node, { axis: "x", duration: duration("base"), easing: cubicOut });
}

let byKey = false;

export function openedByKey() {
  byKey = true;
  setTimeout(() => (byKey = false));
}

export function backdrop(node: Element) {
  return fade(node, { duration: byKey ? 0 : duration("fast") });
}

export function dialog(_node: Element) {
  return {
    duration: byKey ? 0 : duration("fast"),
    easing: cubicOut,
    css: (t: number, u: number) => `opacity: ${t}; translate: 0 ${6 * u}px`,
  };
}

export function dockIn(_node: Element) {
  return {
    duration: duration("base"),
    easing: cubicOut,
    css: (t: number, u: number) => `opacity: ${t}; translate: ${16 * u}px 0`,
  };
}

export function dockOut(_node: Element) {
  return {
    duration: duration("fast"),
    easing: cubicOut,
    css: (t: number, u: number) => `opacity: ${t}; translate: ${10 * u}px 0`,
  };
}

export function fadeOut(node: Element) {
  return fade(node, { duration: duration("fast") });
}

export function popIn(_node: Element) {
  return {
    duration: duration("fast"),
    easing: cubicOut,
    css: (_t: number, u: number) => `opacity: ${1 - u}; translate: 0 ${-3 * u}px; filter: blur(${2 * u}px)`,
  };
}

export function fadeIn(el: Element | undefined) {
  const d = duration("base");
  if (el && d) el.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: d, easing: token("--ease-out").trim() || "ease-out" });
}

export function tintTone(prev: number, next: number): "--up" | "--down" | null {
  if (!Number.isFinite(prev) || !Number.isFinite(next) || prev === next) return null;
  return next > prev ? "--up" : "--down";
}

export function tint(node: HTMLElement, value: number) {
  return {
    update(next: number) {
      const tone = tintTone(value, next);
      value = next;
      if (!tone) return;
      node.getAnimations().forEach((a) => a.cancel());
      const from = token(tone).trim();
      if (from) node.animate([{ color: from }, { color: getComputedStyle(node).color }], { duration: 400, easing: token("--ease-out").trim() || "ease-out" });
    },
  };
}

export function expand(node: Element) {
  return slide(node, { duration: duration("base"), easing: cubicOut });
}
