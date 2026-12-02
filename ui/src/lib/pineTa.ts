import { Buf, fail, truthy, type Args, type Run, type Value } from "./pineBase";
import type { Call } from "./pineParse";
import { DAY, offset } from "./pineTime";

export type Builtin = { p: string; n?: number | ((e: Call) => number); int?: boolean; st?: () => any; f: (a: Args, x: Run, s: any, e: Call) => Value; src?: [number, string] };

export function nv(v: Value | undefined, e: Call): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === undefined) return NaN;
  return fail(e.line, `${e.name} needs a number but found a ${typeof v === "string" ? "string" : "value of another type"}`);
}

export function len(v: Value | undefined, e: Call, name = "length"): number {
  const n = nv(v, e);
  if (n !== n) return NaN;
  if (!Number.isInteger(n) || n < 1) fail(e.line, `the ${name} of ${e.name} must be a whole number of at least 1`);
  return n;
}

const dayKey = (x: Run, i: number) => {
  const ms = x.c[i].t * 1000;
  return Math.floor((ms + offset(x.tz, ms)) / DAY);
};
export const newDay = (x: Run, i = x.bar) => i === 0 || dayKey(x, i) !== dayKey(x, i - 1);

export function trueRange(x: Run, i: number, handle: boolean): number {
  const k = x.c[i];
  if (i === 0) return handle ? k.h - k.l : NaN;
  const pc = x.c[i - 1].c;
  return Math.max(k.h - k.l, Math.abs(k.h - pc), Math.abs(k.l - pc));
}

export class Sum {
  b = new Buf<number>();
  s = 0;
  t = 0;
  bad = 0;
  tb = 0;
  len = 0;
  dyn = false;
  step(bar: number, x: number, n: number): number {
    if (bar !== this.b.bar) {
      this.s = this.t;
      this.bad = this.tb;
    }
    this.b.set(bar, x);
    if (!this.len) this.len = n;
    else if (n !== this.len) this.dyn = true;
    if (this.dyn) {
      if (this.b.n < n) return NaN;
      let t = 0;
      for (let k = n - 1; k >= 0; k--) t += this.b.get(k);
      return t;
    }
    let t = this.s;
    let bad = this.bad;
    if (x !== x) bad++;
    else t += x;
    if (this.b.n > n) {
      const o = this.b.get(n);
      if (o !== o) bad--;
      else t -= o;
    }
    this.t = t;
    this.tb = bad;
    return this.b.n >= n && bad === 0 ? t : NaN;
  }
}

export class Ema {
  bar = -1;
  p = NaN;
  c = NaN;
  k = 0;
  tk = 0;
  s = 0;
  ts = 0;
  step(bar: number, x: number, alpha: number, n: number): number {
    if (bar !== this.bar) {
      this.bar = bar;
      this.p = this.c;
      this.k = this.tk;
      this.s = this.ts;
    }
    this.c = this.p;
    this.tk = this.k;
    this.ts = this.s;
    if (x !== x) return NaN;
    if (this.p !== this.p) {
      this.ts = this.s + x;
      this.tk = this.k + 1;
      if (this.tk >= n) this.c = this.ts / this.tk;
      return this.c;
    }
    return (this.c = alpha * x + (1 - alpha) * this.p);
  }
}

export class Ext {
  bar = -1;
  k = -1;
  x = NaN;
  iv: number[] = [];
  vv: number[] = [];
  h = 0;
  len = 0;
  dyn = false;
  b = new Buf<number>();
  off = 0;
  step(bar: number, x: number, n: number, hi: boolean): number {
    if (bar !== this.bar) {
      const v = this.x;
      if (this.bar >= 0 && v === v) {
        while (this.vv.length > this.h && (hi ? this.vv[this.vv.length - 1] <= v : this.vv[this.vv.length - 1] >= v)) {
          this.vv.pop();
          this.iv.pop();
        }
        this.vv.push(v);
        this.iv.push(this.k);
      }
      this.bar = bar;
      this.k++;
      if (this.h > 1024 && this.h * 2 > this.vv.length) {
        this.vv = this.vv.slice(this.h);
        this.iv = this.iv.slice(this.h);
        this.h = 0;
      }
    }
    this.x = x;
    this.b.set(bar, x);
    if (!this.len) this.len = n;
    else if (n !== this.len) this.dyn = true;
    if (this.k + 1 < n) return NaN;
    let best = NaN;
    let off = 0;
    if (this.dyn) {
      for (let j = 0; j < n; j++) {
        const v = this.b.get(j);
        if (v === v && (best !== best || (hi ? v > best : v < best))) {
          best = v;
          off = j;
        }
      }
    } else {
      while (this.h < this.vv.length && this.iv[this.h] <= this.k - n) this.h++;
      if (this.h < this.vv.length) {
        best = this.vv[this.h];
        off = this.k - this.iv[this.h];
      }
      if (x === x && (best !== best || (hi ? x >= best : x <= best))) {
        best = x;
        off = 0;
      }
    }
    this.off = off;
    return best;
  }
}

export class Mom {
  b = new Buf<number>();
  K = NaN;
  s = 0;
  q = 0;
  t = 0;
  tq = 0;
  bad = 0;
  tb = 0;
  len = 0;
  dyn = false;
  mean = NaN;
  commits = 0;
  step(bar: number, x: number, n: number): number {
    if (bar !== this.b.bar) {
      this.s = this.t;
      this.q = this.tq;
      this.bad = this.tb;
      if (++this.commits % 2048 === 0 && this.b.n >= n) this.rebase(n);
    }
    this.b.set(bar, x);
    if (this.K !== this.K && x === x) this.K = x;
    if (!this.len) this.len = n;
    else if (n !== this.len) this.dyn = true;
    if (this.b.n < n) {
      this.add(x, n);
      return (this.mean = NaN);
    }
    if (this.dyn) {
      let s = 0;
      for (let k = 0; k < n; k++) s += this.b.get(k);
      const m = s / n;
      let q = 0;
      for (let k = 0; k < n; k++) q += (this.b.get(k) - m) ** 2;
      this.mean = m;
      return q / n;
    }
    this.add(x, n);
    if (this.tb) return (this.mean = NaN);
    const m = this.t / n;
    this.mean = this.K + m;
    return Math.max(0, this.tq / n - m * m);
  }
  add(x: number, n: number) {
    let t = this.s;
    let q = this.q;
    let bad = this.bad;
    if (x !== x) bad++;
    else {
      t += x - this.K;
      q += (x - this.K) ** 2;
    }
    if (this.b.n > n) {
      const o = this.b.get(n);
      if (o !== o) bad--;
      else {
        t -= o - this.K;
        q -= (o - this.K) ** 2;
      }
    }
    this.t = t;
    this.tq = q;
    this.tb = bad;
  }
  rebase(n: number) {
    const k = this.b.get(0);
    if (k !== k) return;
    let s = 0;
    let q = 0;
    let bad = 0;
    for (let j = 0; j < n; j++) {
      const v = this.b.get(j);
      if (v !== v) bad++;
      else {
        s += v - k;
        q += (v - k) ** 2;
      }
    }
    this.K = k;
    this.s = s;
    this.q = q;
    this.bad = bad;
  }
}

export class Snap<T> {
  bar = -1;
  c: T;
  t: T;
  constructor(v: T) {
    this.c = v;
    this.t = v;
  }
  at(bar: number): T {
    if (bar !== this.bar) {
      this.bar = bar;
      this.c = this.t;
    }
    return this.c;
  }
}

class Catch<S> {
  k = -1;
  constructor(
    public s: S,
    public step: (s: S, x: Run, i: number) => S,
    public out: (s: S, x: Run, i: number) => Value,
  ) {}
  value(x: Run): Value {
    while (this.k < x.bar - 1) this.s = this.step(this.s, x, ++this.k);
    return this.out(this.step(this.s, x, x.bar), x, x.bar);
  }
}

function wmaOf(b: Buf<number>, n: number): number {
  if (n < 1 || b.n < n) return NaN;
  let s = 0;
  for (let k = n - 1; k >= 0; k--) s += b.get(k) * (n - k);
  return s / ((n * (n + 1)) / 2);
}

function win(b: Buf<number>, n: number): number[] | null {
  if (b.n < n) return null;
  const w = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    const v = b.get(n - 1 - k);
    if (v !== v) return null;
    w[k] = v;
  }
  return w;
}

const nz = (v: number) => (v === v ? v : 0);
const NA3 = () => [NaN, NaN, NaN];
const sorted = (w: number[]) => w.slice().sort((a, b) => a - b);

export function percentile(w: number[], p: number, linear: boolean): number {
  const s = sorted(w);
  if (linear) {
    const r = Math.min(Math.max((p / 100) * (s.length - 1), 0), s.length - 1);
    const lo = Math.floor(r);
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (r - lo);
  }
  return s[Math.min(Math.max(Math.ceil((p / 100) * s.length), 1), s.length) - 1];
}

export function modeOf(w: number[]): number {
  const counts = new Map<number, number>();
  let best = NaN;
  let most = 0;
  for (const v of w) counts.set(v, (counts.get(v) ?? 0) + 1);
  for (const [v, c] of counts) if (c > most || (c === most && v < best)) [best, most] = [v, c];
  return best;
}

function bands(s: Sum, x: Run, v: number, n: number, mult: number): number[] {
  const mid = s.step(x.bar, v, n) / n;
  if (mid !== mid) return NA3();
  let acc = 0;
  for (let k = n - 1; k >= 0; k--) acc += (s.b.get(k) - mid) ** 2;
  const dev = Math.sqrt(acc / n);
  return [mid, mid + mult * dev, mid - mult * dev];
}

function crossing(a: Args, x: Run, s: { a: Buf<number>; b: Buf<number> }, e: Call): [boolean, boolean] {
  const p = nv(a[0], e);
  const q = nv(a[1], e);
  s.a.set(x.bar, p);
  s.b.set(x.bar, q);
  const pp = s.a.get(1);
  const pq = s.b.get(1);
  return [p > q && pp <= pq, p < q && pp >= pq];
}

type Vw = { pv: number; v: number; pv2: number };
function vwapStep(c: Vw, src: number, vol: number, reset: boolean): Vw {
  return reset || c.v !== c.v ? { pv: src * vol, v: vol, pv2: vol * src * src } : { pv: c.pv + src * vol, v: c.v + vol, pv2: c.pv2 + vol * src * src };
}

type Sar = { r: number; mm: number; acc: number; below: boolean | null; k: number };

export const TA: Record<string, Builtin> = {
  "ta.sma": { p: "source length", st: () => new Sum(), f: (a, x, s, e) => ((n) => (n !== n ? NaN : s.step(x.bar, nv(a[0], e), n) / n))(len(a[1], e)) },
  "ta.ema": { p: "source length", st: () => new Ema(), f: (a, x, s, e) => ((n) => (n !== n ? NaN : s.step(x.bar, nv(a[0], e), 2 / (n + 1), n)))(len(a[1], e)) },
  "ta.rma": { p: "source length", st: () => new Ema(), f: (a, x, s, e) => ((n) => (n !== n ? NaN : s.step(x.bar, nv(a[0], e), 1 / n, n)))(len(a[1], e)) },
  "math.sum": { p: "source length", st: () => new Sum(), f: (a, x, s, e) => ((n) => (n !== n ? NaN : s.step(x.bar, nv(a[0], e), n)))(len(a[1], e)) },
  "ta.wma": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      return wmaOf(b, len(a[1], e));
    },
  },
  "ta.vwma": {
    p: "source length",
    st: () => ({ a: new Sum(), b: new Sum() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = x.c[x.bar].v;
      return s.a.step(x.bar, nv(a[0], e) * v, n) / s.b.step(x.bar, v, n);
    },
  },
  "ta.hma": {
    p: "source length",
    st: () => ({ a: new Buf<number>(), b: new Buf<number>() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      s.a.set(x.bar, nv(a[0], e));
      s.b.set(x.bar, 2 * wmaOf(s.a, Math.floor(n / 2)) - wmaOf(s.a, n));
      return wmaOf(s.b, Math.floor(Math.sqrt(n)));
    },
  },
  "ta.swma": {
    p: "source",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      return b.n < 4 ? NaN : (b.get(3) * 1) / 6 + (b.get(2) * 2) / 6 + (b.get(1) * 2) / 6 + (b.get(0) * 1) / 6;
    },
  },
  "ta.alma": {
    p: "series length offset sigma ?floor",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      const n = len(a[1], e);
      const w = win(b, n);
      if (!w) return NaN;
      const m = a[4] === true ? Math.floor(nv(a[2], e) * (n - 1)) : nv(a[2], e) * (n - 1);
      const sd = n / nv(a[3], e);
      let norm = 0;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const wt = Math.exp(-((i - m) ** 2) / (2 * sd * sd));
        norm += wt;
        sum += w[i] * wt;
      }
      return sum / norm;
    },
  },
  "ta.linreg": {
    p: "source length offset",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      const n = len(a[1], e);
      const w = win(b, n);
      if (!w) return NaN;
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      for (let i = 0; i < n; i++) {
        sx += i;
        sy += w[i];
        sxx += i * i;
        sxy += i * w[i];
      }
      const slope = n > 1 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 0;
      return (sy - slope * sx) / n + slope * (n - 1 - nv(a[2], e));
    },
  },
  "ta.stdev": {
    p: "source length ?biased",
    st: () => new Mom(),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = s.step(x.bar, nv(a[0], e), n);
      return Math.sqrt(a[2] === false && n > 1 ? (v * n) / (n - 1) : v);
    },
  },
  "ta.variance": {
    p: "source length ?biased",
    st: () => new Mom(),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = s.step(x.bar, nv(a[0], e), n);
      return a[2] === false && n > 1 ? (v * n) / (n - 1) : v;
    },
  },
  "ta.dev": {
    p: "source length",
    st: () => new Sum(),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const m = s.step(x.bar, nv(a[0], e), n) / n;
      if (m !== m) return NaN;
      let d = 0;
      for (let k = 0; k < n; k++) d += Math.abs(s.b.get(k) - m);
      return d / n;
    },
  },
  "ta.median": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      const w = win(b, len(a[1], e));
      if (!w) return NaN;
      const s = sorted(w);
      const h = s.length >> 1;
      return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
    },
  },
  "ta.mode": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      const w = win(b, len(a[1], e));
      return w ? modeOf(w) : NaN;
    },
  },
  "ta.range": {
    p: "source length",
    st: () => ({ hi: new Ext(), lo: new Ext() }),
    f: (a, x, s, e) => {
      const v = nv(a[0], e);
      const n = len(a[1], e);
      return s.hi.step(x.bar, v, n, true) - s.lo.step(x.bar, v, n, false);
    },
  },
  "ta.percentrank": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      const v = nv(a[0], e);
      b.set(x.bar, v);
      const n = len(a[1], e);
      if (b.n <= n || v !== v) return NaN;
      let c = 0;
      for (let k = 1; k <= n; k++) if (b.get(k) <= v) c++;
      return (c / n) * 100;
    },
  },
  "ta.percentile_linear_interpolation": {
    p: "source length percentage",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      const w = win(b, len(a[1], e));
      return w ? percentile(w, nv(a[2], e), true) : NaN;
    },
  },
  "ta.percentile_nearest_rank": {
    p: "source length percentage",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      b.set(x.bar, nv(a[0], e));
      const w = win(b, len(a[1], e));
      return w ? percentile(w, nv(a[2], e), false) : NaN;
    },
  },
  "ta.correlation": {
    p: "source1 source2 length",
    st: () => ({ a: new Buf<number>(), b: new Buf<number>() }),
    f: (a, x, s, e) => {
      s.a.set(x.bar, nv(a[0], e));
      s.b.set(x.bar, nv(a[1], e));
      const n = len(a[2], e);
      const p = win(s.a, n);
      const q = win(s.b, n);
      if (!p || !q) return NaN;
      const mp = p.reduce((t, v) => t + v, 0) / n;
      const mq = q.reduce((t, v) => t + v, 0) / n;
      let c = 0;
      let vp = 0;
      let vq = 0;
      for (let i = 0; i < n; i++) {
        c += (p[i] - mp) * (q[i] - mq);
        vp += (p[i] - mp) ** 2;
        vq += (q[i] - mq) ** 2;
      }
      return c / Math.sqrt(vp * vq);
    },
  },
  "ta.change": {
    p: "source ?length",
    st: () => new Buf(),
    f: (a, x, b, e) => {
      const v = a[0] ?? NaN;
      const n = a[1] === undefined ? 1 : len(a[1], e);
      b.set(x.bar, v);
      const o = b.get(n);
      if (typeof v === "boolean") return typeof o === "boolean" && v !== o;
      return nv(v, e) - nv(o, e);
    },
  },
  "ta.mom": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      const v = nv(a[0], e);
      b.set(x.bar, v);
      return v - b.get(len(a[1], e));
    },
  },
  "ta.roc": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      const v = nv(a[0], e);
      b.set(x.bar, v);
      const o = b.get(len(a[1], e));
      return (100 * (v - o)) / o;
    },
  },
  "ta.rsi": {
    p: "source length",
    st: () => ({ b: new Buf<number>(), u: new Ema(), d: new Ema() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = nv(a[0], e);
      s.b.set(x.bar, v);
      const d = v - s.b.get(1);
      const up = s.u.step(x.bar, d !== d ? NaN : Math.max(d, 0), 1 / n, n);
      const dn = s.d.step(x.bar, d !== d ? NaN : Math.max(-d, 0), 1 / n, n);
      if (up !== up || dn !== dn) return NaN;
      if (dn === 0) return up === 0 ? 50 : 100;
      return 100 - 100 / (1 + up / dn);
    },
  },
  "ta.stoch": {
    p: "source high low length",
    st: () => ({ hi: new Ext(), lo: new Ext() }),
    f: (a, x, s, e) => {
      const n = len(a[3], e);
      const hi = s.hi.step(x.bar, nv(a[1], e), n, true);
      const lo = s.lo.step(x.bar, nv(a[2], e), n, false);
      return (100 * (nv(a[0], e) - lo)) / (hi - lo);
    },
  },
  "ta.cci": {
    p: "source length",
    st: () => new Sum(),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = nv(a[0], e);
      const m = s.step(x.bar, v, n) / n;
      if (m !== m) return NaN;
      let d = 0;
      for (let k = 0; k < n; k++) d += Math.abs(s.b.get(k) - m);
      return (v - m) / (0.015 * (d / n));
    },
  },
  "ta.mfi": {
    p: "series length",
    st: () => ({ b: new Buf<number>(), u: new Sum(), d: new Sum() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = nv(a[0], e);
      s.b.set(x.bar, v);
      const ch = v - s.b.get(1);
      const vol = x.c[x.bar].v;
      const up = s.u.step(x.bar, vol * (ch <= 0 ? 0 : v), n);
      const lo = s.d.step(x.bar, vol * (ch >= 0 ? 0 : v), n);
      return 100 - 100 / (1 + up / lo);
    },
  },
  "ta.wpr": {
    p: "length",
    st: () => ({ hi: new Ext(), lo: new Ext() }),
    f: (a, x, s, e) => {
      const n = len(a[0], e);
      const k = x.c[x.bar];
      const hi = s.hi.step(x.bar, k.h, n, true);
      const lo = s.lo.step(x.bar, k.l, n, false);
      return (100 * (k.c - hi)) / (hi - lo);
    },
  },
  "ta.cmo": {
    p: "series length",
    st: () => ({ b: new Buf<number>(), u: new Sum(), d: new Sum() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const v = nv(a[0], e);
      s.b.set(x.bar, v);
      const m = v - s.b.get(1);
      const s1 = s.u.step(x.bar, m >= 0 ? m : 0, n);
      const s2 = s.d.step(x.bar, m >= 0 ? 0 : -m, n);
      return (100 * (s1 - s2)) / (s1 + s2);
    },
  },
  "ta.tsi": {
    p: "source short_length long_length",
    st: () => ({ b: new Buf<number>(), e1: new Ema(), e2: new Ema(), a1: new Ema(), a2: new Ema() }),
    f: (a, x, s, e) => {
      const sh = len(a[1], e, "short_length");
      const lg = len(a[2], e, "long_length");
      const v = nv(a[0], e);
      s.b.set(x.bar, v);
      const pc = v - s.b.get(1);
      const d = s.e2.step(x.bar, s.e1.step(x.bar, pc, 2 / (lg + 1), lg), 2 / (sh + 1), sh);
      const ab = s.a2.step(x.bar, s.a1.step(x.bar, Math.abs(pc), 2 / (lg + 1), lg), 2 / (sh + 1), sh);
      return d / ab;
    },
  },
  "ta.atr": {
    p: "length",
    st: () => new Ema(),
    f: (a, x, s, e) => ((n) => (n !== n ? NaN : s.step(x.bar, trueRange(x, x.bar, true), 1 / n, n)))(len(a[0], e)),
  },
  "ta.tr": { p: "?handle_na", f: (a, x) => trueRange(x, x.bar, a[0] === true) },
  "ta.macd": {
    p: "source fastlen slowlen siglen",
    n: 3,
    st: () => ({ f: new Ema(), s: new Ema(), g: new Ema() }),
    f: (a, x, s, e) => {
      const v = nv(a[0], e);
      const fl = len(a[1], e, "fastlen");
      const sl = len(a[2], e, "slowlen");
      const gl = len(a[3], e, "siglen");
      const line = s.f.step(x.bar, v, 2 / (fl + 1), fl) - s.s.step(x.bar, v, 2 / (sl + 1), sl);
      const sig = s.g.step(x.bar, line, 2 / (gl + 1), gl);
      return [line, sig, line - sig];
    },
  },
  "ta.bb": { p: "series length mult", n: 3, st: () => new Sum(), f: (a, x, s, e) => bands(s, x, nv(a[0], e), len(a[1], e), nv(a[2], e)) },
  "ta.bbw": {
    p: "series length mult",
    st: () => new Sum(),
    f: (a, x, s, e) => {
      const [m, u, l] = bands(s, x, nv(a[0], e), len(a[1], e), nv(a[2], e));
      return (u - l) / m;
    },
  },
  "ta.kc": {
    p: "series length mult ?useTrueRange",
    n: 3,
    st: () => ({ b: new Ema(), r: new Ema() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const k = x.c[x.bar];
      const basis = s.b.step(x.bar, nv(a[0], e), 2 / (n + 1), n);
      const r = s.r.step(x.bar, a[3] === false ? k.h - k.l : trueRange(x, x.bar, true), 2 / (n + 1), n) * nv(a[2], e);
      return [basis, basis + r, basis - r];
    },
  },
  "ta.kcw": {
    p: "series length mult ?useTrueRange",
    st: () => ({ b: new Ema(), r: new Ema() }),
    f: (a, x, s, e) => {
      const n = len(a[1], e);
      const k = x.c[x.bar];
      const basis = s.b.step(x.bar, nv(a[0], e), 2 / (n + 1), n);
      const r = s.r.step(x.bar, a[3] === false ? k.h - k.l : trueRange(x, x.bar, true), 2 / (n + 1), n) * nv(a[2], e);
      return (2 * r) / basis;
    },
  },
  "ta.dmi": {
    p: "diLength adxSmoothing",
    n: 3,
    st: () => ({ tr: new Ema(), p: new Ema(), m: new Ema(), a: new Ema(), fp: new Snap(NaN), fm: new Snap(NaN) }),
    f: (a, x, s, e) => {
      const n = len(a[0], e, "diLength");
      const sm = len(a[1], e, "adxSmoothing");
      const k = x.c[x.bar];
      const pk = x.bar > 0 ? x.c[x.bar - 1] : null;
      const up = pk ? k.h - pk.h : NaN;
      const down = pk ? pk.l - k.l : NaN;
      const pdm = up !== up ? NaN : up > down && up > 0 ? up : 0;
      const mdm = down !== down ? NaN : down > up && down > 0 ? down : 0;
      const trur = s.tr.step(x.bar, trueRange(x, x.bar, false), 1 / n, n);
      const fix = (f: Snap<number>, v: number) => {
        const c = f.at(x.bar);
        f.t = v === v ? v : c;
        return f.t;
      };
      const plus = fix(s.fp, (100 * s.p.step(x.bar, pdm, 1 / n, n)) / trur);
      const minus = fix(s.fm, (100 * s.m.step(x.bar, mdm, 1 / n, n)) / trur);
      const sum = plus + minus;
      return [plus, minus, 100 * s.a.step(x.bar, Math.abs(plus - minus) / (sum === 0 ? 1 : sum), 1 / sm, sm)];
    },
  },
  "ta.supertrend": {
    p: "factor atrPeriod",
    n: 2,
    st: () => ({ atr: new Ema(), s: new Snap({ lo: NaN, up: NaN, st: NaN, atr: NaN }) }),
    f: (a, x, s, e) => {
      const p = len(a[1], e, "atrPeriod");
      const f = nv(a[0], e);
      const c = s.s.at(x.bar);
      const k = x.c[x.bar];
      const atr = s.atr.step(x.bar, trueRange(x, x.bar, true), 1 / p, p);
      const src = (k.h + k.l) / 2;
      let up = src + f * atr;
      let lo = src - f * atr;
      const pl = nz(c.lo);
      const pu = nz(c.up);
      const pc = x.bar > 0 ? x.c[x.bar - 1].c : NaN;
      lo = lo > pl || pc < pl ? lo : pl;
      up = up < pu || pc > pu ? up : pu;
      const dir = c.atr !== c.atr ? 1 : c.st === pu ? (k.c > up ? -1 : 1) : k.c < lo ? 1 : -1;
      const st = dir === -1 ? lo : up;
      s.s.t = { lo, up, st, atr };
      return [st, dir];
    },
  },
  "ta.sar": {
    p: "start inc max",
    st: () => new Snap<Sar>({ r: NaN, mm: NaN, acc: NaN, below: null, k: -1 }),
    f: (a, x, s: Snap<Sar>, e) => {
      const start = nv(a[0], e);
      const inc = nv(a[1], e);
      const max = nv(a[2], e);
      const st = { ...s.at(x.bar) };
      st.k++;
      const k = x.c[x.bar];
      const p1 = x.bar > 0 ? x.c[x.bar - 1] : k;
      const p2 = x.bar > 1 ? x.c[x.bar - 2] : p1;
      let first = false;
      if (st.k === 1) {
        st.below = k.c > p1.c;
        st.mm = st.below ? k.h : k.l;
        st.r = st.below ? p1.l : p1.h;
        first = true;
        st.acc = start;
      }
      st.r = st.r + st.acc * (st.mm - st.r);
      if (st.below) {
        if (st.r > k.l) {
          first = true;
          st.below = false;
          st.r = Math.max(k.h, st.mm);
          st.mm = k.l;
          st.acc = start;
        }
      } else if (st.r < k.h) {
        first = true;
        st.below = true;
        st.r = Math.min(k.l, st.mm);
        st.mm = k.h;
        st.acc = start;
      }
      if (!first) {
        if (st.below) {
          if (k.h > st.mm) {
            st.mm = k.h;
            st.acc = Math.min(st.acc + inc, max);
          }
        } else if (k.l < st.mm) {
          st.mm = k.l;
          st.acc = Math.min(st.acc + inc, max);
        }
      }
      if (st.below) {
        st.r = Math.min(st.r, p1.l);
        if (st.k > 1) st.r = Math.min(st.r, p2.l);
      } else {
        st.r = Math.max(st.r, p1.h);
        if (st.k > 1) st.r = Math.max(st.r, p2.h);
      }
      s.t = st;
      return st.r;
    },
  },
  "ta.highest": { p: "source length", src: [1, "high"], st: () => new Ext(), f: (a, x, s, e) => s.step(x.bar, nv(a[0], e), len(a[1], e), true) },
  "ta.lowest": { p: "source length", src: [1, "low"], st: () => new Ext(), f: (a, x, s, e) => s.step(x.bar, nv(a[0], e), len(a[1], e), false) },
  "ta.highestbars": {
    p: "source length",
    src: [1, "high"],
    int: true,
    st: () => new Ext(),
    f: (a, x, s, e) => ((v) => (v === v ? 0 - s.off : NaN))(s.step(x.bar, nv(a[0], e), len(a[1], e), true)),
  },
  "ta.lowestbars": {
    p: "source length",
    src: [1, "low"],
    int: true,
    st: () => new Ext(),
    f: (a, x, s, e) => ((v) => (v === v ? 0 - s.off : NaN))(s.step(x.bar, nv(a[0], e), len(a[1], e), false)),
  },
  "ta.crossover": { p: "source1 source2", st: () => ({ a: new Buf<number>(), b: new Buf<number>() }), f: (a, x, s, e) => crossing(a, x, s, e)[0] },
  "ta.crossunder": { p: "source1 source2", st: () => ({ a: new Buf<number>(), b: new Buf<number>() }), f: (a, x, s, e) => crossing(a, x, s, e)[1] },
  "ta.cross": {
    p: "source1 source2",
    st: () => ({ a: new Buf<number>(), b: new Buf<number>() }),
    f: (a, x, s, e) => {
      const [o, u] = crossing(a, x, s, e);
      return o || u;
    },
  },
  "ta.rising": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      const v = nv(a[0], e);
      b.set(x.bar, v);
      const n = len(a[1], e);
      if (b.n <= n) return false;
      for (let k = 1; k <= n; k++) if (!(v > b.get(k))) return false;
      return true;
    },
  },
  "ta.falling": {
    p: "source length",
    st: () => new Buf<number>(),
    f: (a, x, b, e) => {
      const v = nv(a[0], e);
      b.set(x.bar, v);
      const n = len(a[1], e);
      if (b.n <= n) return false;
      for (let k = 1; k <= n; k++) if (!(v < b.get(k))) return false;
      return true;
    },
  },
  "ta.cum": {
    p: "source",
    st: () => new Snap(0),
    f: (a, x, s, e) => (s.t = s.at(x.bar) + nz(nv(a[0], e))),
  },
  "ta.max": {
    p: "source",
    st: () => new Snap(NaN),
    f: (a, x, s, e) => {
      const c = s.at(x.bar);
      const v = nv(a[0], e);
      return (s.t = c !== c || v > c ? v : c);
    },
  },
  "ta.min": {
    p: "source",
    st: () => new Snap(NaN),
    f: (a, x, s, e) => {
      const c = s.at(x.bar);
      const v = nv(a[0], e);
      return (s.t = c !== c || v < c ? v : c);
    },
  },
  "ta.barssince": {
    p: "condition",
    int: true,
    st: () => new Snap({ k: -1, last: -1 }),
    f: (a, x, s) => {
      const c = s.at(x.bar);
      const k = c.k + 1;
      const last = truthy(a[0]) ? k : c.last;
      s.t = { k, last };
      return last >= 0 ? k - last : NaN;
    },
  },
  "ta.valuewhen": {
    p: "condition source occurrence",
    st: () => ({ vals: [] as Value[], bar: -1, on: false, cur: NaN as Value }),
    f: (a, x, s, e) => {
      if (s.bar !== x.bar) {
        if (s.bar >= 0 && s.on) {
          s.vals.push(s.cur);
          if (s.vals.length > 20_000) s.vals = s.vals.slice(10_000);
        }
        s.bar = x.bar;
      }
      s.on = truthy(a[0]);
      s.cur = a[1] ?? NaN;
      const n = nv(a[2], e);
      if (s.on && n === 0) return s.cur;
      const j = s.vals.length - (s.on ? n : n + 1);
      return j >= 0 && j < s.vals.length ? s.vals[j] : NaN;
    },
  },
  "ta.pivothigh": {
    p: "source leftbars rightbars",
    src: [2, "high"],
    st: () => new Buf<number>(),
    f: (a, x, b, e) => pivot(a, x, b, e, true),
  },
  "ta.pivotlow": {
    p: "source leftbars rightbars",
    src: [2, "low"],
    st: () => new Buf<number>(),
    f: (a, x, b, e) => pivot(a, x, b, e, false),
  },
  "ta.vwap": {
    p: "source ?anchor ?stdev_mult",
    n: (e) => (e.args.length >= 3 || e.named.stdev_mult ? 3 : 1),
    st: () => new Snap<Vw>({ pv: NaN, v: NaN, pv2: NaN }),
    f: (a, x, s: Snap<Vw>, e) => {
      const src = nv(a[0], e);
      const reset = a[1] === undefined ? newDay(x) : truthy(a[1]);
      const t = (s.t = vwapStep(s.at(x.bar), src, x.c[x.bar].v, reset));
      const vw = t.pv / t.v;
      if (a[2] === undefined && !(e.args.length >= 3 || e.named.stdev_mult)) return vw;
      const sd = Math.sqrt(Math.max(t.pv2 / t.v - vw * vw, 0)) * nv(a[2], e);
      return [vw, vw + sd, vw - sd];
    },
  },
  fixnan: {
    p: "source",
    st: () => new Snap<Value>(NaN),
    f: (a, x, s) => {
      const c = s.at(x.bar);
      const v = a[0] ?? NaN;
      return (s.t = typeof v === "number" && v !== v ? c : v);
    },
  },
};

function pivot(a: Args, x: Run, b: Buf<number>, e: Call, hi: boolean): number {
  b.set(x.bar, nv(a[0], e));
  const l = len(a[1], e, "leftbars");
  const r = len(a[2], e, "rightbars");
  if (b.n < l + r + 1) return NaN;
  const c = b.get(r);
  if (c !== c) return NaN;
  for (let k = 0; k <= l + r; k++) if (k !== r && !(hi ? b.get(k) < c : b.get(k) > c)) return NaN;
  return c;
}

const cum = (f: (x: Run, i: number) => number) => () => new Catch<number>(0, (s, x, i) => s + nz(f(x, i)), (s) => s);
const prevClose = (x: Run, i: number) => (i > 0 ? x.c[i - 1].c : NaN);
const volIndex = (pos: boolean) => () =>
  new Catch<number>(
    1,
    (s, x, i) => {
      const k = x.c[i];
      const pc = prevClose(x, i);
      const prev = s === 0 ? 1 : s;
      if (!k.c || !(pc === pc && pc)) return prev;
      const pv = i > 0 ? x.c[i - 1].v : 0;
      return (pos ? k.v > pv : k.v < pv) ? prev + ((k.c - pc) / pc) * prev : prev;
    },
    (s) => s,
  );

export const TA_VARS: Record<string, Builtin> = {
  "ta.tr": { p: "", f: (_, x) => trueRange(x, x.bar, false) },
  "ta.vwap": {
    p: "",
    st: () =>
      new Catch<Vw>(
        { pv: NaN, v: NaN, pv2: NaN },
        (s, x, i) => {
          const k = x.c[i];
          return vwapStep(s, (k.h + k.l + k.c) / 3, k.v, newDay(x, i));
        },
        (s) => s.pv / s.v,
      ),
    f: (_, x, s) => s.value(x),
  },
  "ta.obv": { p: "", st: cum((x, i) => (i > 0 ? Math.sign(x.c[i].c - x.c[i - 1].c) * x.c[i].v : NaN)), f: (_, x, s) => s.value(x) },
  "ta.accdist": {
    p: "",
    st: cum((x, i) => {
      const k = x.c[i];
      return (k.c === k.h && k.c === k.l) || k.h === k.l ? 0 : ((2 * k.c - k.l - k.h) / (k.h - k.l)) * k.v;
    }),
    f: (_, x, s) => s.value(x),
  },
  "ta.pvt": { p: "", st: cum((x, i) => ((x.c[i].c - prevClose(x, i)) / prevClose(x, i)) * x.c[i].v), f: (_, x, s) => s.value(x) },
  "ta.nvi": { p: "", st: volIndex(false), f: (_, x, s) => s.value(x) },
  "ta.pvi": { p: "", st: volIndex(true), f: (_, x, s) => s.value(x) },
  "ta.wad": {
    p: "",
    st: cum((x, i) => {
      const k = x.c[i];
      const pc = prevClose(x, i);
      const mom = k.c - pc;
      return mom > 0 ? k.c - Math.min(k.l, pc) : mom < 0 ? k.c - Math.max(k.h, pc) : 0;
    }),
    f: (_, x, s) => s.value(x),
  },
  "ta.wvad": {
    p: "",
    f: (_, x) => {
      const k = x.c[x.bar];
      return ((k.c - k.o) / (k.h - k.l)) * k.v;
    },
  },
  "ta.iii": {
    p: "",
    f: (_, x) => {
      const k = x.c[x.bar];
      return (2 * k.c - k.h - k.l) / ((k.h - k.l) * k.v);
    },
  },
};
