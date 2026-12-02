export interface Highlight {
  title: string;
  text: string;
}

export const RELEASES_URL = "https://github.com/joezhuo2/tickr/releases/tag/";

export function releaseSection(changelog: string, version: string): string | null {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

const plain = (s: string) => s.replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).replace(/[\s,;:.]+$/, "")}…`;
}

export function highlights(section: string, max = 6): { items: Highlight[]; more: number } {
  const bullets: string[] = [];
  for (const line of section.split("\n")) {
    if (line.startsWith("- ")) bullets.push(line.slice(2));
    else if (/^\s+\S/.test(line) && bullets.length) bullets[bullets.length - 1] += ` ${line.trim()}`;
  }
  const items = bullets.map((b) => {
    const bold = /^\*\*(.+?):?\*\*:?\s*(.*)$/.exec(b);
    return bold ? { title: plain(bold[1]).replace(/:$/, ""), text: clip(plain(bold[2]), 110) } : { title: "", text: clip(plain(b), 110) };
  });
  return { items: items.slice(0, max), more: Math.max(0, items.length - max) };
}

export function shouldShow(lastSeen: string | null, current: string, existingUser: boolean): boolean {
  if (!current) return false;
  return lastSeen == null ? existingUser : lastSeen !== current;
}
