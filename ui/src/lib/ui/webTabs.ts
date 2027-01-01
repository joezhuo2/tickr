export interface WebTab {
  id: number;
  url: string;
  title: string;
}

export interface WebState {
  tabs: WebTab[];
  active: number | null;
}

export const MAX_TABS = 12;

export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function openTab(s: WebState, url: string, title = siteName(url)): WebState {
  const found = s.tabs.find((t) => t.url === url);
  if (found) return { tabs: s.tabs, active: found.id };
  const id = Math.max(0, ...s.tabs.map((t) => t.id)) + 1;
  return { tabs: [...s.tabs, { id, url, title }].slice(-MAX_TABS), active: id };
}

export function closeTab(s: WebState, id: number): WebState {
  const i = s.tabs.findIndex((t) => t.id === id);
  if (i < 0) return s;
  const tabs = s.tabs.filter((t) => t.id !== id);
  return { tabs, active: s.active === id ? (tabs[Math.min(i, tabs.length - 1)]?.id ?? null) : s.active };
}

export function renameTab(s: WebState, id: number | null, title: string): WebState {
  const name = title.trim();
  return name ? { ...s, tabs: s.tabs.map((t) => (t.id === id ? { ...t, title: name } : t)) } : s;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function samplePoints(b: Box, step = 28): [number, number][] {
  const axis = (from: number, size: number) => {
    const n = Math.max(1, Math.ceil((size - 4) / step));
    return Array.from({ length: n + 1 }, (_, i) => from + 2 + ((size - 4) * i) / n);
  };
  return axis(b.top, b.height).flatMap((y) => axis(b.left, b.width).map((x): [number, number] => [x, y]));
}
