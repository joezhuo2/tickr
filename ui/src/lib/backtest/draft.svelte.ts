import { untrack } from "svelte";

export const FULL = "Not saved: the app's storage is full. Delete saved strategies, runs or Pine scripts you no longer need.";

export const unsaved = $state<{ keys: string[] }>({ keys: [] });

export function mark(key: string, ok: boolean) {
  untrack(() => {
    if (ok === unsaved.keys.includes(key)) unsaved.keys = ok ? unsaved.keys.filter((k) => k !== key) : [...unsaved.keys, key];
  });
}

export function put(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    mark(key, true);
  } catch {
    mark(key, false);
  }
}

export function readDraft(key: string): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function keepDraft(key: string, value: () => unknown) {
  let latest: unknown;
  let timer = 0;
  const flush = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    put(key, latest);
  };
  $effect(() => {
    latest = $state.snapshot(value());
    timer ||= window.setTimeout(flush, 300);
  });
  $effect(() => {
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  });
}
