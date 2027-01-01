import { Buf, fail, type Args, type Run, type Value } from "./pineBase";
import type { Call } from "./pineParse";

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

export class Catch<S> {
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

export function wmaOf(b: Buf<number>, n: number): number {
  if (n < 1 || b.n < n) return NaN;
  let s = 0;
  for (let k = n - 1; k >= 0; k--) s += b.get(k) * (n - k);
  return s / ((n * (n + 1)) / 2);
}

export function win(b: Buf<number>, n: number): number[] | null {
  if (b.n < n) return null;
  const w = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    const v = b.get(n - 1 - k);
    if (v !== v) return null;
    w[k] = v;
  }
  return w;
}

export const nz = (v: number) => (v === v ? v : 0);
export const NA3 = () => [NaN, NaN, NaN];
export const sorted = (w: number[]) => w.slice().sort((a, b) => a - b);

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

export function bands(s: Sum, x: Run, v: number, n: number, mult: number): number[] {
  const mid = s.step(x.bar, v, n) / n;
  if (mid !== mid) return NA3();
  let acc = 0;
  for (let k = n - 1; k >= 0; k--) acc += (s.b.get(k) - mid) ** 2;
  const dev = Math.sqrt(acc / n);
  return [mid, mid + mult * dev, mid - mult * dev];
}

export function crossing(a: Args, x: Run, s: { a: Buf<number>; b: Buf<number> }, e: Call): [boolean, boolean] {
  const p = nv(a[0], e);
  const q = nv(a[1], e);
  s.a.set(x.bar, p);
  s.b.set(x.bar, q);
  const pp = s.a.get(1);
  const pq = s.b.get(1);
  return [p > q && pp <= pq, p < q && pp >= pq];
}

export type Vw = { pv: number; v: number; pv2: number };
export function vwapStep(c: Vw, src: number, vol: number, reset: boolean): Vw {
  return reset || c.v !== c.v ? { pv: src * vol, v: vol, pv2: vol * src * src } : { pv: c.pv + src * vol, v: c.v + vol, pv2: c.pv2 + vol * src * src };
}

export type Sar = { r: number; mm: number; acc: number; below: boolean | null; k: number };
