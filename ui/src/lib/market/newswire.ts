import { parseFeed } from "./rss";

export type WireSourceId = "reuters" | "marketwatch" | "wsj";

export interface WireItem {
  title: string;
  link: string;
  published: number;
  source: WireSourceId;
  publisher: string;
  key: string;
}

export interface WirePrefs {
  open: boolean;
  off: WireSourceId[];
  every: number;
  paused: boolean;
}

const DJ = "https://feeds.content.dowjones.io/public/rss/";

export function googleReuters(query: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(`site:reuters.com ${query} when:1d`)}&hl=en-US&gl=US&ceid=US:en`;
}

export const WIRE_SOURCES: { id: WireSourceId; label: string; badge: string; urls: string[] }[] = [
  { id: "reuters", label: "Reuters via Google News", badge: "Reuters", urls: ["markets", "business", "economy"].map(googleReuters) },
  { id: "marketwatch", label: "MarketWatch", badge: "MarketWatch", urls: [`${DJ}mw_topstories`, `${DJ}mw_bulletins`] },
  { id: "wsj", label: "WSJ", badge: "WSJ", urls: ["RSSMarketsMain", "WSJcomUSBusiness", "socialeconomyfeed", "RSSWorldNews"].map((f) => DJ + f) },
];

export const WIRE_EVERY = [30, 60, 120, 300];
const KEY = "tickr.newswire";

export function cleanWirePrefs(raw: unknown): WirePrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<WirePrefs>;
  const ids = WIRE_SOURCES.map((s) => s.id);
  return {
    open: r.open === true,
    off: Array.isArray(r.off) ? ids.filter((id) => r.off!.includes(id)) : [],
    every: WIRE_EVERY.includes(r.every as number) ? (r.every as number) : 60,
    paused: r.paused === true,
  };
}

export function loadWirePrefs(): WirePrefs {
  try { return cleanWirePrefs(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return cleanWirePrefs(null); }
}

export function saveWirePrefs(p: WirePrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
}

export function normTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function wireItems(source: WireSourceId, xml: string): WireItem[] {
  const badge = WIRE_SOURCES.find((s) => s.id === source)?.badge ?? source;
  return parseFeed(xml).map((f) => {
    const publisher = f.source || badge;
    const title = source === "reuters" ? f.title.replace(new RegExp(`\\s+-\\s+${esc(publisher)}$`), "") : f.title;
    return { title, link: f.link, published: f.published, source, publisher, key: normTitle(title) };
  });
}

export function mergeWire(lists: WireItem[][], cap = 300): WireItem[] {
  const all = lists.flat().sort((a, b) => b.published - a.published);
  const seen = new Set<string>();
  const out: WireItem[] = [];
  for (const it of all) {
    if (seen.has(it.key) || seen.has(it.link)) continue;
    seen.add(it.key);
    seen.add(it.link);
    out.push(it);
    if (out.length >= cap) break;
  }
  return out;
}

const SUFFIX = /[,.]?\s+(inc|corp|corporation|co|company|ltd|limited|plc|holdings?|group|n\.?v|s\.?a|ag|se|class [a-c]|common stock)\.?$/i;

export function companyName(name: string): string {
  let n = name.replace(/\s*\(.*?\)/g, "").trim();
  while (SUFFIX.test(n)) n = n.replace(SUFFIX, "").trim();
  return n;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (s: string, flags = "") => new RegExp(`(^|[^A-Za-z0-9])${esc(s)}(?![A-Za-z0-9])`, flags);

export function mentions(title: string, symbols: string[], names: Record<string, string>): string[] {
  return symbols.filter((sym) => {
    const n = names[sym] ? companyName(names[sym]) : "";
    return (sym.length > 1 ? word(sym) : new RegExp(`\\$${esc(sym)}(?![A-Za-z0-9])`)).test(title) || (n.length > 2 && word(n, "i").test(title));
  });
}

export function filterWire(items: WireItem[], off: WireSourceId[], text: string, mine: string[] | null, names: Record<string, string>): (WireItem & { symbols: string[] })[] {
  const q = text.trim().toLowerCase();
  return items.flatMap((it) => {
    if (off.includes(it.source) || (q && !it.title.toLowerCase().includes(q))) return [];
    const symbols = mine ? mentions(it.title, mine, names) : [];
    return mine && !symbols.length ? [] : [{ ...it, symbols }];
  });
}
