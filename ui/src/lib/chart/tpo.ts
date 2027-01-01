import { pivotPeriod } from "../studies/studies";
import { exchangeOffset, isIntraday, type Clock } from "../session";
import { intervalSpec, type Candle } from "../types";

export interface TpoProfile {
  from: number;
  to: number;
  low: number;
  tick: number;
  rows: number[][];
  poc: number;
  vaLow: number;
  vaHigh: number;
}

export const TPO_PERIOD_SECS = 1800;

export function tpoTick(lo: number, hi: number, target = 40): number {
  const range = hi - lo;
  if (!(range > 0)) return Math.abs(hi) > 0 ? Math.abs(hi) * 0.001 : 1;
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

export function valueArea(counts: readonly number[], poc: number, share = 0.7): [number, number] {
  const total = counts.reduce((a, b) => a + b, 0);
  let lo = poc;
  let hi = poc;
  let sum = counts[poc] ?? 0;
  while (sum < total * share && (lo > 0 || hi < counts.length - 1)) {
    const up = hi < counts.length - 1 ? (counts[hi + 1] ?? 0) + (counts[hi + 2] ?? 0) : -1;
    const down = lo > 0 ? (counts[lo - 1] ?? 0) + (counts[lo - 2] ?? 0) : -1;
    if (up >= down) {
      hi = Math.min(hi + 2, counts.length - 1);
      sum += up;
    } else {
      lo = Math.max(lo - 2, 0);
      sum += down;
    }
  }
  return [lo, hi];
}

export function tpoProfiles(candles: readonly Candle[], from: number, to: number, interval: string, clock: Clock, tick: number): TpoProfile[] {
  if (!candles.length || !(tick > 0) || from > to) return [];
  const key = pivotPeriod(interval, clock);
  const intraday = isIntraday(interval);
  const secs = Math.max(TPO_PERIOD_SECS, intervalSpec(interval)?.seconds ?? 0);
  const slot = (i: number) => (intraday ? Math.floor((candles[i].t + exchangeOffset(candles[i].t, clock)) / secs) : i);
  let a = Math.max(0, from);
  let b = Math.min(candles.length - 1, to);
  while (a > 0 && key(candles[a - 1].t) === key(candles[a].t)) a--;
  while (b < candles.length - 1 && key(candles[b + 1].t) === key(candles[b].t)) b++;
  const out: TpoProfile[] = [];
  let i = a;
  while (i <= b) {
    const k = key(candles[i].t);
    let j = i;
    while (j < b && key(candles[j + 1].t) === k) j++;
    let low = Infinity;
    let high = -Infinity;
    for (let n = i; n <= j; n++) {
      low = Math.min(low, Math.floor(candles[n].l / tick + 1e-9));
      high = Math.max(high, Math.floor(candles[n].h / tick + 1e-9));
    }
    const rows: number[][] = Array.from({ length: high - low + 1 }, () => []);
    let period = -1;
    let id = NaN;
    for (let n = i; n <= j; n++) {
      if (slot(n) !== id) {
        id = slot(n);
        period++;
      }
      const r0 = Math.floor(candles[n].l / tick + 1e-9) - low;
      const r1 = Math.floor(candles[n].h / tick + 1e-9) - low;
      for (let r = r0; r <= r1; r++) if (rows[r][rows[r].length - 1] !== period) rows[r].push(period);
    }
    const counts = rows.map((r) => r.length);
    const mid = (rows.length - 1) / 2;
    let poc = 0;
    for (let r = 1; r < counts.length; r++) if (counts[r] > counts[poc] || (counts[r] === counts[poc] && Math.abs(r - mid) < Math.abs(poc - mid))) poc = r;
    const [vaLow, vaHigh] = valueArea(counts, poc);
    out.push({ from: i, to: j, low, tick, rows, poc, vaLow, vaHigh });
    i = j + 1;
  }
  return out;
}

export function singlePrints(p: TpoProfile): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let r = 0; r <= p.rows.length; r++) {
    if (p.rows[r]?.length === 1) {
      if (start < 0) start = r;
      continue;
    }
    if (start > 0 && r < p.rows.length) out.push([start, r - 1]);
    start = -1;
  }
  return out;
}

export function nakedPocs(profiles: readonly TpoProfile[], candles: readonly Candle[]): { i: number; price: number }[] {
  return profiles.slice(0, -1).flatMap((p) => {
    const price = (p.low + p.poc + 0.5) * p.tick;
    for (let n = p.to + 1; n < candles.length; n++) if (candles[n].l <= price && candles[n].h >= price) return [];
    return [{ i: p.to, price }];
  });
}

export interface Balance { from: number; to: number; high: number; low: number }

export function initialBalance(candles: readonly Candle[], regular: readonly boolean[], key: (t: number) => number, secs: number): Balance[] {
  const out: Balance[] = [];
  let day = NaN;
  let open = 0;
  candles.forEach((c, i) => {
    if (!regular[i]) return;
    const k = key(c.t);
    const cur = out[out.length - 1];
    if (k !== day || !cur) {
      day = k;
      open = c.t;
      out.push({ from: i, to: i, high: c.h, low: c.l });
      return;
    }
    cur.to = i;
    if (c.t < open + secs) {
      cur.high = Math.max(cur.high, c.h);
      cur.low = Math.min(cur.low, c.l);
    }
  });
  return out;
}
