export interface View {
  start: number;
  count: number;
}

export const MIN_BARS = 10;
export const RIGHT_MARGIN = 3;
export const MAX_FUTURE = 200;
export const MIN_SHOWN = 3;

export function full(n: number): View {
  return { start: 0, count: n && n + RIGHT_MARGIN };
}

export function isFull(v: View, n: number): boolean {
  return v.start <= 0 && v.count >= n;
}

function fitCount(count: number, n: number): number {
  return Math.min(n && n + RIGHT_MARGIN, Math.max(Math.min(MIN_BARS, n), count));
}

export function clamp(v: View, n: number): View {
  const count = fitCount(v.count, n);
  const last = Math.min(n - Math.min(MIN_SHOWN, n), n + MAX_FUTURE - count);
  return { start: Math.max(0, Math.min(last, v.start)), count };
}

export function zoom(v: View, n: number, factor: number, anchor: number): View {
  const count = fitCount(v.count * factor, n);
  const a = Math.min(1, Math.max(0, anchor));
  return clamp({ start: v.start + (v.count - count) * a, count }, n);
}

export function pan(v: View, n: number, bars: number): View {
  return clamp({ start: v.start + bars, count: v.count }, n);
}

export function reveal(v: View, n: number, i: number): View {
  if (i < v.start) return clamp({ start: i, count: v.count }, n);
  if (i + 1 > v.start + v.count) return clamp({ start: i + 1 - v.count, count: v.count }, n);
  return v;
}

export function follow(v: View, prevN: number, n: number): View {
  if (isFull(v, prevN)) return full(n);
  const atEnd = v.start + v.count >= prevN - 1e-9;
  return clamp(atEnd ? { start: v.start + n - prevN, count: v.count } : v, n);
}

export function visible(v: View, n: number): [number, number] {
  return [Math.max(0, Math.min(n - 1, Math.floor(v.start))), Math.min(n - 1, Math.ceil(v.start + v.count) - 1)];
}

export function center(v: View, n: number, i: number, bars = 80): View {
  const count = isFull(v, n) ? Math.min(n, bars) : v.count;
  return clamp({ start: i + 0.5 - count / 2, count }, n);
}

export function firstAtOrAfter(times: number[], t: number): number {
  const i = times.findIndex((x) => x >= t);
  return i < 0 ? times.length - 1 : i;
}

export function atLatest(v: View, n: number): boolean {
  return n === 0 || v.start + v.count >= n - 0.5;
}

export function latest(v: View, n: number): View {
  return clamp({ start: n + RIGHT_MARGIN - v.count, count: v.count }, n);
}

export function lerpView(a: View, b: View, t: number): View {
  if (t >= 1) return b;
  return { start: a.start + (b.start - a.start) * t, count: a.count + (b.count - a.count) * t };
}
