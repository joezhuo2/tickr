import { tick } from "svelte";

export type Stop = { group?: string; checked?: boolean; mark?: boolean };

export function nextStop(stops: readonly Stop[], current: number, back: boolean): number {
  const n = stops.length;
  const rank = (i: number) => (stops[i].checked ? 2 : i === current ? 1 : 0);
  const lead = new Map<string, number>();
  stops.forEach((s, i) => {
    if (s.mark || s.group == null) return;
    const j = lead.get(s.group);
    if (j === undefined || rank(i) > rank(j)) lead.set(s.group, i);
  });
  const own = stops[current]?.group;
  const ok = (s: Stop, i: number) => !s.mark && (s.group == null || (s.group !== own && lead.get(s.group) === i));
  const from = current < 0 ? (back ? n : -1) : current;
  for (let k = 1; k <= n; k++) {
    const i = (((from + (back ? -k : k)) % n) + n) % n;
    if (ok(stops[i], i)) return i;
  }
  return own == null ? -1 : (lead.get(own) ?? -1);
}

export function topmost<T>(stack: readonly T[], live: (t: T) => boolean): T | undefined {
  for (let i = stack.length - 1; i >= 0; i--) if (live(stack[i])) return stack[i];
  return undefined;
}

type Entry = { node: HTMLElement; before: Element | null };

const FOCUSABLE = "a[href], area[href], button, input:not([type=hidden]), select, textarea, iframe, summary, [tabindex], [contenteditable]:not([contenteditable=false]), audio[controls], video[controls]";
const stack: Entry[] = [];
const live = (e: Entry) => e.node.isConnected && !e.node.closest("[inert]");
let blurred: Element | null = null;
let tabbing: KeyboardEvent | null = null;

function tabbable(el: HTMLElement) {
  if (el.tabIndex < 0 || el.matches(":disabled") || el.closest("[inert]") || !el.getClientRects().length || getComputedStyle(el).visibility === "hidden") return false;
  const d = el.parentElement;
  return el.localName !== "summary" || (d?.localName === "details" && d.querySelector(":scope > summary") === el);
}

function move(node: HTMLElement, back: boolean) {
  const active = document.activeElement;
  const els = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(tabbable);
  const stops: Stop[] = els.map((el) => (el instanceof HTMLInputElement && el.type === "radio" && el.name ? { group: el.name, checked: el.checked } : {}));
  let current = els.indexOf(active as HTMLElement);
  if (current < 0 && active instanceof HTMLElement && active !== node && node.contains(active)) {
    current = els.findIndex((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (current < 0) current = els.length;
    els.splice(current, 0, active);
    stops.splice(current, 0, { mark: true });
  }
  (els[nextStop(stops, current, back)] ?? node).focus();
}

function onKey(e: KeyboardEvent) {
  const top = topmost(stack, live);
  if (e.key !== "Tab" || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || !top) return;
  e.preventDefault();
  move(top.node, e.shiftKey);
}

function onDown(e: KeyboardEvent) {
  if (!stack.length) return;
  tabbing = e.key === "Tab" ? e : null;
  if (tabbing) setTimeout(() => (tabbing = null));
}

function onFocus(e: FocusEvent) {
  const top = topmost(stack, live);
  if (tabbing && top && e.target instanceof Node && !top.node.contains(e.target)) move(top.node, tabbing.shiftKey);
}

if (typeof document !== "undefined") {
  document.addEventListener("focusout", (e) => (blurred = e.target as Element), true);
  document.addEventListener("keydown", onDown, true);
  document.addEventListener("keydown", onKey);
  document.addEventListener("focusin", onFocus);
}

export function keepFocus(): () => void {
  const el = document.activeElement;
  return () =>
    void tick().then(() => {
      if (el instanceof HTMLElement && el.isConnected && document.activeElement === document.body) el.focus({ preventScroll: true });
    });
}

export function modal(node: HTMLElement, open = true) {
  let want = open;
  let entry: Entry | null = null;

  function on() {
    if (entry || !want || node.inert) return;
    const now = document.activeElement;
    const closing = stack.find((e) => !live(e) && now && e.node.contains(now));
    entry = { node, before: closing ? closing.before : now && node.contains(now) ? (blurred && !node.contains(blurred) ? blurred : null) : now };
    stack.push(entry);
    queueMicrotask(() => {
      if (entry && live(entry) && !node.contains(document.activeElement)) node.focus({ preventScroll: true });
    });
  }

  function off() {
    if (!entry) return;
    const { before } = entry;
    const i = stack.indexOf(entry);
    const above = stack.slice(i + 1).some(live);
    stack.splice(i, 1);
    entry = null;
    const now = document.activeElement;
    const free = !now || now === document.body || node.contains(now);
    if (!above && free && before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
  }

  const watch = new MutationObserver(() => (node.inert ? off() : on()));
  watch.observe(node, { attributes: true, attributeFilter: ["inert"] });
  on();

  return {
    update(next: boolean) {
      want = next;
      if (next) on();
      else off();
    },
    destroy() {
      want = false;
      watch.disconnect();
      off();
    },
  };
}
