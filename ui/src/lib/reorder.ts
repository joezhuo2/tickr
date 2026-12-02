import { tick } from "svelte";

export interface ReorderOptions {
  enabled: boolean;
  onmove: (from: number, to: number) => void;
}

const THRESHOLD = 6;
const EDGE = 28;

export function reorder(node: HTMLElement, options: ReorderOptions) {
  let o = options;
  let start: { x: number; y: number; id: number; from: number; el: HTMLElement } | null = null;
  let dragging = false;
  let over: HTMLElement | null = null;
  let swallow = false;

  const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-row]") : null);
  const indexOf = (el: HTMLElement) => Number(el.dataset.row);
  const focusRow = (i: number) => {
    const row = node.querySelector<HTMLElement>(`[data-row="${i}"]`);
    (row?.matches("button, [tabindex]") ? row : row?.querySelector<HTMLElement>("button, [tabindex]"))?.focus();
  };

  function reset() {
    start?.el.classList.remove("dragging");
    over?.classList.remove("drop-target");
    node.classList.remove("reordering");
    start = null;
    over = null;
    dragging = false;
  }

  function down(e: PointerEvent) {
    if (!o.enabled || e.button !== 0 || (e.target as Element).closest("input, textarea, .no-drag")) return;
    const el = rowOf(e.target);
    if (el && node.contains(el)) start = { x: e.clientX, y: e.clientY, id: e.pointerId, from: indexOf(el), el };
  }

  function move(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return;
    if (!dragging) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < THRESHOLD) return;
      dragging = true;
      node.setPointerCapture(e.pointerId);
      node.classList.add("reordering");
      start.el.classList.add("dragging");
    }
    const box = node.getBoundingClientRect();
    if (e.clientY < box.top + EDGE) node.scrollTop -= 8;
    else if (e.clientY > box.bottom - EDGE) node.scrollTop += 8;
    const hit = rowOf(document.elementFromPoint(e.clientX, e.clientY));
    const target = hit && node.contains(hit) && hit !== start.el ? hit : null;
    if (target === over) return;
    over?.classList.remove("drop-target");
    over = target;
    over?.classList.add("drop-target");
  }

  function up(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return;
    const from = start.from;
    const to = dragging && over ? indexOf(over) : from;
    if (dragging) {
      swallow = true;
      setTimeout(() => (swallow = false));
    }
    reset();
    if (to !== from) o.onmove(from, to);
  }

  function click(e: MouseEvent) {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function key(e: KeyboardEvent) {
    if (!o.enabled || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    const el = rowOf(e.target);
    if (!el || !node.contains(el)) return;
    e.preventDefault();
    e.stopPropagation();
    const from = indexOf(el);
    const to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= node.querySelectorAll("[data-row]").length) return;
    o.onmove(from, to);
    void tick().then(() => focusRow(to));
  }

  const events = [
    ["pointerdown", down],
    ["pointermove", move],
    ["pointerup", up],
    ["pointercancel", reset],
    ["keydown", key],
  ] as const;
  for (const [name, fn] of events) node.addEventListener(name, fn as EventListener);
  node.addEventListener("click", click, true);
  return {
    update(next: ReorderOptions) {
      o = next;
      if (!o.enabled) reset();
    },
    destroy() {
      for (const [name, fn] of events) node.removeEventListener(name, fn as EventListener);
      node.removeEventListener("click", click, true);
    },
  };
}
