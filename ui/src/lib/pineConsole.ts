import type { PineLog, PineProfileLine } from "./pine";

export type Level = PineLog["level"];
export interface ProfileRow { line: number; ms: number; calls: number; share: number; text: string }

export function filterLogs(logs: readonly PineLog[], levels: ReadonlySet<Level>, query: string): PineLog[] {
  const q = query.trim().toLowerCase();
  return logs.filter((l) => levels.has(l.level) && (!q || l.message.toLowerCase().includes(q)));
}

export function errorLine(message: string): number | null {
  const m = /^Line (\d+):/.exec(message);
  return m ? Number(m[1]) : null;
}

export function profileRows(profile: readonly PineProfileLine[], source: string, limit = 30): { total: number; rows: ProfileRow[] } {
  const lines = source.split("\n");
  const total = profile.reduce((s, p) => s + p.ms, 0);
  const rows = [...profile]
    .sort((a, b) => b.ms - a.ms || a.line - b.line)
    .slice(0, limit)
    .map((p) => ({ line: p.line, ms: p.ms, calls: p.calls, share: total > 0 ? p.ms / total : 0, text: (lines[p.line - 1] ?? "").trim() }));
  return { total, rows };
}

export function lineStart(source: string, line: number): number {
  let at = 0;
  for (let i = 1; i < line; i++) {
    const n = source.indexOf("\n", at);
    if (n < 0) return source.length;
    at = n + 1;
  }
  return at;
}
