export interface Highlight {
  title: string;
  text: string;
}

export interface Release {
  version: string;
  date: string;
  groups: { heading: string; items: string[] }[];
}

export interface Part {
  kind: "text" | "bold" | "code";
  text: string;
}

export function parseChangelog(text: string): Release[] {
  const out: Release[] = [];
  let groups: Release["groups"] | null = null;
  let open = false;
  for (const line of text.split(/\r?\n/)) {
    const head = /^## \[(\d[^\]]*)\](?: - (\S+))?/.exec(line);
    if (head) {
      groups = [];
      out.push({ version: head[1], date: head[2] ?? "", groups });
    } else if (line.startsWith("## ")) groups = null;
    else if (!groups || /^\[[^\]]+\]: /.test(line)) continue;
    else if (line.startsWith("### ")) groups.push({ heading: line.slice(4).trim(), items: [] });
    else if (line.trim()) {
      const last = groups[groups.length - 1] ?? groups[groups.push({ heading: "", items: [] }) - 1];
      if (open && !line.startsWith("- ") && last.items.length) last.items[last.items.length - 1] += ` ${line.trim()}`;
      else last.items.push(line.replace(/^- /, "").trim());
      open = true;
      continue;
    }
    open = false;
  }
  return out;
}

export function inline(text: string): Part[] {
  const flat = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  return flat.split(/(\*\*.+?\*\*|`[^`]+`)/).flatMap((m): Part[] => {
    if (!m) return [];
    if (m.startsWith("**")) return [{ kind: "bold", text: m.slice(2, -2).replace(/`/g, "") }];
    if (m.startsWith("`")) return [{ kind: "code", text: m.slice(1, -1) }];
    return [{ kind: "text", text: m }];
  });
}

export function searchReleases(releases: Release[], query: string): Release[] {
  const q = query.trim().toLowerCase();
  if (!q) return releases;
  return releases.flatMap((r) => {
    if (/^v?\d/.test(q) && r.version.startsWith(q.replace(/^v/, ""))) return [r];
    const groups = r.groups.map((g) => ({ ...g, items: g.items.filter((i) => plain(i).toLowerCase().includes(q)) })).filter((g) => g.items.length);
    return groups.length ? [{ ...r, groups }] : [];
  });
}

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
