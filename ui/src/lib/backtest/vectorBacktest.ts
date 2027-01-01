import { backtest, DEFAULT_SIZING, summarize, type CurvePoint, type ExitReason, type Report, type Rules, type Trade } from "./backtest";
import { roundToTick } from "../futures";
import { commissionFor, DEFAULT_COSTS, DEFAULT_STARTING_CASH, slipped } from "../paper/paper";
import { DEFAULT_CLOCK, OPS, parse, values, type Expr, type SessionClock } from "../options/strategy";
import type { Candle } from "../types";

export type Engine = "vector" | "bar";
export const ENGINES: { id: Engine; label: string }[] = [
  { id: "vector", label: "Vectorized" },
  { id: "bar", label: "Bar by bar" },
];

type Column = Float64Array | Uint8Array;
type Columns = Map<string, Column>;

const MAX_COLUMNS = 512;
const store = new WeakMap<readonly Candle[], { sig: string; cols: Columns }>();

// shortcut: the signature only sees length, the last bar and the clock, so an in-place edit of an earlier bar would reuse stale columns.
function columnsFor(candles: readonly Candle[], clock: SessionClock): Columns {
  const last = candles[candles.length - 1];
  const sig = `${candles.length}|${last?.t}|${last?.o}|${last?.h}|${last?.l}|${last?.c}|${last?.v}|${clock.gmtoffset}|${clock.timezone}|${clock.open}|${clock.close}`;
  let s = store.get(candles);
  if (!s || s.sig !== sig || s.cols.size > MAX_COLUMNS) store.set(candles, (s = { sig, cols: new Map() }));
  return s.cols;
}

function column(e: Expr, candles: readonly Candle[], clock: SessionClock, cols: Columns): Float64Array {
  const n = candles.length;
  const leaf = (id: string) => {
    let s = cols.get(id) as Float64Array | undefined;
    if (!s) cols.set(id, (s = Float64Array.from(values(e, candles, clock))));
    return s;
  };
  switch (e.k) {
    case "num":
      return new Float64Array(n).fill(e.v);
    case "field":
      return leaf(`field:${e.name}`);
    case "ind":
      return leaf(`ind:${e.fn}:${e.n}`);
    case "fn":
      return leaf(`fn:${e.fn}:${e.args.join(",")}`);
    case "derived":
      return leaf(`derived:${e.name}`);
  }
  const out = new Float64Array(n);
  const a = column(e.a, candles, clock, cols);
  if (e.k === "neg") for (let i = 0; i < n; i++) out[i] = -a[i];
  else if (e.k === "not") for (let i = 0; i < n; i++) out[i] = a[i] ? 0 : 1;
  else {
    const b = column(e.b, candles, clock, cols);
    if (e.k === "cross") {
      const up = e.dir === "above";
      for (let i = 1; i < n; i++) out[i] = (up ? a[i - 1] <= b[i - 1] && a[i] > b[i] : a[i - 1] >= b[i - 1] && a[i] < b[i]) ? 1 : 0;
    } else {
      const f = OPS[e.op];
      for (let i = 0; i < n; i++) out[i] = f(a[i], b[i]);
    }
  }
  return out;
}

function signal(text: string | undefined, candles: readonly Candle[], clock: SessionClock, cols: Columns): Uint8Array | null {
  if (!text?.trim()) return null;
  const id = `signal:${text}`;
  let s = cols.get(id) as Uint8Array | undefined;
  if (!s) {
    const v = column(parse(text), candles, clock, cols);
    s = new Uint8Array(v.length);
    for (let i = 0; i < v.length; i++) s[i] = v[i] === 1 ? 1 : 0;
    cols.set(id, s);
  }
  return s;
}

function level(text: string, candles: readonly Candle[], clock: SessionClock, cols: Columns): Float64Array {
  const id = `level:${text}`;
  let s = cols.get(id) as Float64Array | undefined;
  if (!s) cols.set(id, (s = column(parse(text, "num"), candles, clock, cols)));
  return s;
}

export function vectorBacktest(candles: readonly Candle[], rules: Rules, clock: SessionClock = DEFAULT_CLOCK): Report {
  const cols = columnsFor(candles, clock);
  const n = candles.length;
  const both = rules.side === "both";
  const short = rules.side === "short";
  const entry = signal(rules.entry, candles, clock, cols);
  const exit = signal(rules.exit, candles, clock, cols);
  const longIn = short ? null : entry;
  const longOut = short ? null : exit;
  const shortIn = short ? entry : both ? signal(rules.short_entry, candles, clock, cols) : null;
  const shortOut = short ? exit : both ? signal(rules.short_exit, candles, clock, cols) : null;
  const lv = rules.entry_stop?.trim() ? level(rules.entry_stop, candles, clock, cols) : null;
  const leveled = short ? -1 : 1;
  const field = (name: "open" | "high" | "low" | "close") => column({ k: "field", name }, candles, clock, cols);
  const [o, h, l, c] = [field("open"), field("high"), field("low"), field("close")];
  const costs = rules.costs ?? DEFAULT_COSTS;
  const slip = costs.slippage_bps;
  const sizing = rules.sizing ?? DEFAULT_SIZING;
  const capital = rules.capital ?? DEFAULT_STARTING_CASH;
  const fut = rules.contract;
  const counted = sizing.mode === "contracts" || sizing.mode === "risk";
  const m = fut && counted ? fut.point : 1;
  const fee = (qty: number, price: number) => (fut && counted ? costs.commission * qty + (qty * price * m * costs.commission_bps) / 10_000 : commissionFor(costs, qty, price));
  const stopTicks = fut ? (rules.stop_ticks ?? null) : null;
  const targetTicks = fut ? (rules.target_ticks ?? null) : null;
  const trades: Trade[] = [];
  const curve: CurvePoint[] = [];
  let equity = 1;
  let peak = 1;
  let dir: -1 | 0 | 1 = 0;
  let [pt, pp, pq, pf, pc, stop, target] = [0, 0, 0, 0, 0, NaN, NaN];
  let pend = false;
  let pClose = false;
  let pOpen: -1 | 0 | 1 = 0;

  const hold = (d: 1 | -1, t: number, price: number, qty: number, frac: number, comm: number) => {
    [dir, pt, pp, pq, pf, pc] = [d, t, price, qty, frac, comm];
    stop = fut && stopTicks != null ? roundToTick(fut, price - d * stopTicks * fut.tick) : rules.stop_pct != null ? price * (1 - (d * rules.stop_pct) / 100) : NaN;
    target = fut && targetTicks != null ? roundToTick(fut, price + d * targetTicks * fut.tick) : rules.target_pct != null ? price * (1 + (d * rules.target_pct) / 100) : NaN;
  };
  const open = (t: number, raw: number, d: 1 | -1) => {
    const price = slipped(d > 0 ? "buy" : "sell", raw, slip);
    const cash = equity * capital;
    if (counted) {
      const risk = fut && stopTicks != null ? stopTicks * fut.tick : rules.stop_pct != null ? (price * rules.stop_pct) / 100 : 0;
      const q = Math.floor(sizing.mode === "contracts" ? sizing.value : (cash * sizing.value) / 100 / (risk * m));
      if (q > 0 && Number.isFinite(q)) hold(d, t, price, q, (q * price * m) / cash, fee(q, price));
      return;
    }
    const frac = sizing.mode === "percent" ? sizing.value / 100 : sizing.mode === "cash" ? sizing.value / cash : (sizing.value * price) / cash;
    const qty = sizing.mode === "qty" ? sizing.value : sizing.mode === "cash" ? sizing.value / price : (frac * cash) / price;
    if (!(qty > 0) || !Number.isFinite(qty) || !(frac > 0) || !Number.isFinite(frac)) return;
    hold(d, t, price, qty, frac, fee(qty, price));
  };
  const close = (t: number, price: number, reason: ExitReason) => {
    const comm = pc + fee(pq, price);
    const base = dir > 0 ? price / pp - 1 : 1 - price / pp;
    const r = pf * base - comm / capital / equity;
    const pnl = r * equity * capital;
    equity *= 1 + r;
    trades.push({ entry_time: pt, entry_price: pp, exit_time: t, exit_price: price, return_pct: (base - comm / (pq * pp * m)) * 100, reason, qty: pq, pnl, ...(both ? { side: dir > 0 ? ("long" as const) : ("short" as const) } : {}) });
    dir = 0;
  };

  for (let i = 0; i < n; i++) {
    const t = candles[i].t;
    let first = o[i];
    if (pend) {
      if (pClose && dir) close(t, slipped(dir > 0 ? "sell" : "buy", o[i], slip), "signal");
      const d = pOpen;
      if (d && !dir) {
        if (!lv || d !== leveled) open(t, o[i], d);
        else if (d < 0 ? l[i] <= lv[i - 1] : h[i] >= lv[i - 1]) open(t, (first = d < 0 ? Math.min(o[i], lv[i - 1]) : Math.max(o[i], lv[i - 1])), d);
      }
      pend = false;
    }
    if (dir) {
      if (dir < 0 ? h[i] >= stop : l[i] <= stop) close(t, slipped(dir > 0 ? "sell" : "buy", dir < 0 ? Math.max(first, stop) : Math.min(first, stop), slip), "stop");
      else if (dir < 0 ? l[i] <= target : h[i] >= target) close(t, dir < 0 ? Math.min(first, target) : Math.max(first, target), "target");
    }
    if (i < n - 1) {
      if (dir && (dir > 0 ? shortIn : longIn)?.[i]) [pend, pClose, pOpen] = [true, true, dir > 0 ? -1 : 1];
      else if (dir) [pend, pClose, pOpen] = [!!(dir > 0 ? longOut : shortOut)?.[i], true, 0];
      else if (longIn?.[i]) [pend, pClose, pOpen] = [true, false, 1];
      else if (shortIn?.[i]) [pend, pClose, pOpen] = [true, false, -1];
    }
    let marked = equity;
    if (dir) {
      const g = dir > 0 ? c[i] / pp : 2 - c[i] / pp;
      marked = equity * (pf === 1 ? g : 1 + pf * (g - 1)) - pc / capital;
    }
    peak = Math.max(peak, marked);
    curve.push({ t, equity: marked, drawdown: 1 - marked / peak });
  }

  if (dir) close(candles[n - 1].t, slipped(dir > 0 ? "sell" : "buy", c[n - 1], slip), "end");
  return summarize(short ? "short" : "long", trades, curve, candles, equity);
}

export function runRules(candles: readonly Candle[], rules: Rules & { engine?: Engine }, clock: SessionClock = DEFAULT_CLOCK, intrabar?: readonly Candle[]): Report {
  const engine: Engine = rules.engine !== "bar" && !intrabar ? "vector" : "bar";
  return { ...(engine === "vector" ? vectorBacktest(candles, rules, clock) : backtest(candles, rules, clock, intrabar)), engine };
}
