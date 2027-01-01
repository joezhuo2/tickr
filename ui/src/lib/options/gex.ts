import { MIN_IV, expiryClose, greeks, yearsTo } from "./greeks";
import type { Options } from "../types";

export interface StrikeGex { strike: number; gex: number }

export interface Gex {
  spot: number;
  strikes: StrikeGex[];
  total: number;
  flip: number | null;
  callWall: number | null;
  putWall: number | null;
  regime: "positive" | "negative";
  pcOi: number | null;
  pcVolume: number | null;
}

interface Leg { sign: 1 | -1; kind: "call" | "put"; strike: number; oi: number; iv: number; years: number }

function legGex(l: Leg, spot: number): number {
  const g = greeks(l.kind, spot, l.strike, l.years, l.iv)?.gamma ?? 0;
  return l.sign * g * l.oi * 100 * spot * spot * 0.01;
}

function totalGexAt(legs: readonly Leg[], spot: number): number {
  return legs.reduce((s, l) => s + legGex(l, spot), 0);
}

export function gex(chains: readonly Options[], now = Date.now() / 1000): Gex | null {
  const live = chains.filter((o) => o.expiry != null && expiryClose(o.expiry) > now);
  const spot = live.find((o) => o.price != null && o.price > 0)?.price;
  if (spot == null) return null;
  const legs: Leg[] = [];
  const sums = { callOi: 0, putOi: 0, callVol: 0, putVol: 0 };
  for (const o of live) {
    const years = yearsTo(o.expiry, now);
    for (const [kind, list] of [["call", o.calls], ["put", o.puts]] as const) {
      for (const c of list) {
        if (kind === "call") { sums.callOi += c.open_interest ?? 0; sums.callVol += c.volume ?? 0; }
        else { sums.putOi += c.open_interest ?? 0; sums.putVol += c.volume ?? 0; }
        if (c.iv == null || !(c.iv >= MIN_IV) || !(c.open_interest != null && c.open_interest > 0) || !(c.strike > 0)) continue;
        legs.push({ sign: kind === "call" ? 1 : -1, kind, strike: c.strike, oi: c.open_interest, iv: c.iv, years });
      }
    }
  }
  if (!legs.length) return null;
  const byStrike = new Map<number, number>();
  for (const l of legs) byStrike.set(l.strike, (byStrike.get(l.strike) ?? 0) + legGex(l, spot));
  const strikes = [...byStrike].map(([strike, g]) => ({ strike, gex: g })).sort((a, b) => a.strike - b.strike);
  const total = strikes.reduce((s, x) => s + x.gex, 0);
  const top = strikes.reduce<StrikeGex | null>((m, x) => (x.gex > 0 && (!m || x.gex > m.gex) ? x : m), null);
  const bottom = strikes.reduce<StrikeGex | null>((m, x) => (x.gex < 0 && (!m || x.gex < m.gex) ? x : m), null);
  return {
    spot,
    strikes,
    total,
    flip: gammaFlip(legs, spot),
    callWall: top?.strike ?? null,
    putWall: bottom?.strike ?? null,
    regime: total >= 0 ? "positive" : "negative",
    pcOi: sums.callOi > 0 ? sums.putOi / sums.callOi : null,
    pcVolume: sums.callVol > 0 ? sums.putVol / sums.callVol : null,
  };
}

function gammaFlip(legs: readonly Leg[], spot: number): number | null {
  const steps = 160;
  const xs = Array.from({ length: steps + 1 }, (_, i) => spot * (0.8 + (0.4 * i) / steps));
  const ys = xs.map((x) => totalGexAt(legs, x));
  let best: number | null = null;
  for (let i = 1; i < xs.length; i++) {
    const [a, b] = [ys[i - 1], ys[i]];
    if (!((a < 0 && b > 0) || (a > 0 && b < 0))) continue;
    const x = xs[i - 1] + ((xs[i] - xs[i - 1]) * a) / (a - b);
    if (best == null || Math.abs(x - spot) < Math.abs(best - spot)) best = x;
  }
  return best;
}
