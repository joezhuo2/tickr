import { mount } from "svelte";
import PeekCard from "../../watchlist/PeekCard.svelte";
import { fetchChart } from "../chart/chartFetch";
import { latestLoader } from "../latestLoader";
import { prefs } from "../ui/prefsStore.svelte";
import { daySummary, type DaySummary } from "./spark";

const DELAY = 450;

export interface PeekView {
  symbol: string;
  anchor: DOMRect | null;
  data: DaySummary | null;
  error: string | null;
}

const view = $state<PeekView>({ symbol: "", anchor: null, data: null, error: null });
const loader = latestLoader((symbol) => fetchChart(symbol, { range: "1mo", interval: "1d", extended: false, secondary: true }).then(daySummary), 60_000);
let timer: ReturnType<typeof setTimeout> | undefined;
let owner: HTMLElement | null = null;
let mounted = false;

function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  hide();
}

function hide() {
  clearTimeout(timer);
  loader.cancel();
  owner = null;
  view.anchor = null;
  removeEventListener("keydown", onKey, true);
  removeEventListener("scroll", hide, true);
  removeEventListener("pointerdown", hide, true);
}

function show(node: HTMLElement, symbol: string) {
  if (!prefs.hover_peek || !symbol || !node.isConnected) return;
  if (!mounted) {
    mount(PeekCard, { target: document.body, props: { view } });
    mounted = true;
  }
  owner = node;
  view.symbol = symbol;
  view.anchor = node.getBoundingClientRect();
  view.data = loader.cached(symbol) ?? null;
  view.error = null;
  addEventListener("keydown", onKey, true);
  addEventListener("scroll", hide, true);
  addEventListener("pointerdown", hide, true);
  if (!view.data) loader.want(symbol, (r) => ("value" in r ? (view.data = r.value) : (view.error = r.error)));
}

export function peek(node: HTMLElement, symbol: string) {
  let current = symbol;
  const enter = () => {
    clearTimeout(timer);
    timer = setTimeout(() => show(node, current), DELAY);
  };
  const leave = () => {
    clearTimeout(timer);
    if (owner === node) hide();
  };
  const events = [["pointerenter", enter], ["focus", enter], ["pointerleave", leave], ["blur", leave]] as const;
  for (const [name, fn] of events) node.addEventListener(name, fn);
  return {
    update(next: string) {
      current = next;
    },
    destroy() {
      for (const [name, fn] of events) node.removeEventListener(name, fn);
      if (owner === node) hide();
    },
  };
}
