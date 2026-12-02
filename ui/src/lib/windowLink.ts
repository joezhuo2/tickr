export const LINK_EVENT = "chart-link";

export type LinkMsg = { from: string; kind: "hover"; t: number | null } | { from: string; kind: "symbol"; symbol: string };

export function readLink(payload: unknown, self: string): LinkMsg | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.from !== "string" || !p.from || p.from === self) return null;
  if (p.kind === "hover" && (p.t === null || (typeof p.t === "number" && Number.isFinite(p.t)))) return { from: p.from, kind: "hover", t: p.t };
  if (p.kind === "symbol" && typeof p.symbol === "string") {
    const symbol = p.symbol.trim().toUpperCase();
    if (symbol && symbol.length <= 40) return { from: p.from, kind: "symbol", symbol };
  }
  return null;
}

export function frameThrottle<T>(send: (v: T) => void, schedule: (run: () => void) => unknown = requestAnimationFrame): (v: T) => void {
  let pending = false;
  let latest: T;
  return (v: T) => {
    latest = v;
    if (pending) return;
    pending = true;
    schedule(() => {
      pending = false;
      send(latest);
    });
  };
}
