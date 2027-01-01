export interface FeedItem {
  title: string;
  link: string;
  published: number;
  source: string;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

function text(raw: string): string {
  const parts = raw.split(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  const joined = parts.map((p, i) => (i % 2 ? p.replace(/<[^>]*>/g, "") : decode(p.replace(/<[^>]*>/g, "")))).join("");
  return joined.replace(/\s+/g, " ").trim();
}

function tag(block: string, name: string): { attrs: string; body: string } | null {
  const m = new RegExp(`<${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${name}\\s*>)`, "i").exec(block);
  return m ? { attrs: m[1], body: m[2] ?? "" } : null;
}

function attr(attrs: string, name: string): string {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(attrs);
  return m ? decode(m[2] ?? m[3] ?? "") : "";
}

function linkOf(block: string): string {
  const atom = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => m[1]).filter((a) => attr(a, "href"));
  const alt = atom.find((a) => !attr(a, "rel") || attr(a, "rel") === "alternate");
  if (alt) return attr(alt, "href");
  const rss = tag(block, "link");
  if (rss?.body) return text(rss.body);
  const guid = tag(block, "guid");
  return guid ? text(guid.body) : "";
}

function dateOf(block: string): number {
  for (const name of ["pubDate", "published", "updated", "dc:date"]) {
    const t = tag(block, name);
    const ms = t ? Date.parse(text(t.body)) : NaN;
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return NaN;
}

export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1\s*>/gi) ?? [];
  return blocks.flatMap((block) => {
    const title = text(tag(block, "title")?.body ?? "");
    const link = linkOf(block);
    const published = dateOf(block);
    const source = text(tag(block, "source")?.body ?? "");
    return title && /^https?:\/\//i.test(link) && Number.isFinite(published) ? [{ title, link, published, source }] : [];
  });
}
