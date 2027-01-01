import { barStep, intrabarCover, subBars, summarize, type CurvePoint, type ExitReason, type Report, type Side, type Trade } from "../backtest/backtest";
import type { Candle } from "../types";

export interface BrokerOpts {
  capital: number;
  qtyType: "units" | "fixed" | "cash" | "percent";
  qtyValue: number;
  pyramiding: number;
  commType: string;
  commValue: number;
  slippage: number;
  mintick: number;
  onClose: boolean;
}

type Lot = { id: string; dir: 1 | -1; qty: number; units: number; price: number; t: number; bar: number; frac: number; e0: number; comm: number; comment: string; trail: Map<string, { on: boolean; best: number }> | null; used: Set<string> | null };
type Entry = { kind: "entry" | "order"; id: string; dir: 1 | -1; qty: number; limit: number; stop: number; oca: string; ocaType: string; comment: string };
type Close = { kind: "close"; id: string | null; qty: number; pct: number; comment: string };
export type Exit = { id: string; from: string; qty: number; pct: number; stop: number; limit: number; profit: number; loss: number; tprice: number; tpoints: number; toff: number; comment: string };
type Closed = { id: string; dir: 1 | -1; size: number; entryPrice: number; exitPrice: number; entryBar: number; exitBar: number; entryTime: number; exitTime: number; profit: number; comm: number; entryComment: string; exitComment: string; exitId: string };

const fin = Number.isFinite;
const exitKey = (x: Exit) => `${x.id}\n${x.from}`;

export class Broker {
  lots: Lot[] = [];
  market: (Entry | Close)[] = [];
  resting: Entry[] = [];
  exits = new Map<string, Exit>();
  trades: Trade[] = [];
  sides: Side[] = [];
  closed: Closed[] = [];
  curve: CurvePoint[] = [];
  E = 1;
  peak = 1;
  maxdd = 0;
  runup = 0;
  gross = [0, 0];
  wins = [0, 0, 0];
  step = 0;
  constructor(
    public o: BrokerOpts,
    public c: readonly Candle[],
    public lower?: readonly Candle[],
  ) {
    if (lower) this.step = barStep(c);
  }

  sub(bar: number): readonly Candle[] {
    if (this.lower) {
      const s = subBars(this.lower, this.c, bar, this.step);
      if (s.length) return s;
    }
    return [this.c[bar]];
  }

  dir(): number {
    return this.lots.length ? this.lots[0].dir : 0;
  }

  entry(e: Entry): void {
    this.market = this.market.filter((m) => m.kind === "close" || m.id !== e.id);
    this.resting = this.resting.filter((m) => m.id !== e.id);
    if (fin(e.limit) || fin(e.stop)) this.resting.push(e);
    else this.market.push(e);
  }

  close(id: string | null, qty: number, pct: number, now: boolean, comment: string, bar: number): void {
    const lots = this.lots.filter((l) => id == null || l.id === id);
    if (!lots.length) return;
    const order: Close = { kind: "close", id, qty, pct, comment };
    if (now) this.fillClose(order, this.c[bar].c, bar);
    else this.market.push(order);
  }

  exit(x: Exit): void {
    const match = (id: string) => !x.from || id === x.from;
    if (this.lots.some((l) => match(l.id)) || [...this.market, ...this.resting].some((o) => o.kind !== "close" && match(o.id))) this.exits.set(exitKey(x), x);
  }

  cancel(id: string | null): void {
    this.market = this.market.filter((m) => m.kind === "close" || (id != null && m.id !== id));
    this.resting = this.resting.filter((m) => id != null && m.id !== id);
  }

  open(bar: number): void {
    const k = this.c[bar];
    if (this.market.length) this.fillMarket(k.o, bar);
    if (this.exits.size) this.brackets(this.lots.slice(), bar);
    if (this.resting.length) this.fillResting(bar);
  }

  after(bar: number, last: boolean): void {
    if (this.o.onClose && this.market.length) this.fillMarket(this.c[bar].c, bar);
    if (last) this.market = [];
    this.mark(this.c[bar]);
  }

  finish(): Report {
    const n = this.c.length;
    if (n && this.lots.length) for (const l of this.lots.slice()) this.closeLot(l, l.qty, this.c[n - 1].c, n - 1, "end", "", "");
    const mixed = new Set(this.sides).size > 1;
    if (mixed) this.trades.forEach((t, k) => (t.side = this.sides[k]));
    const report = summarize(!mixed && this.sides[0] === "short" ? "short" : "long", this.trades, this.curve, this.c, this.E);
    if (this.lower) report.intrabar = intrabarCover(this.c, this.lower, this.step);
    return report;
  }

  slip(price: number, dir: number): number {
    return this.o.slippage ? price + dir * this.o.slippage * this.o.mintick : price;
  }

  fee(units: number, price: number): number {
    const v = this.o.commValue;
    if (!v) return 0;
    return this.o.commType === "cash_per_order" ? v : this.o.commType === "cash_per_contract" ? units * v : (units * price * v) / 100;
  }

  size(e: Entry, price: number): { qty: number; units: number; frac: number } {
    const cash = this.E * this.o.capital;
    const { qtyType: type, qtyValue: value } = this.o;
    if (type === "units") {
      const q = fin(e.qty) ? e.qty : value;
      return { qty: q, units: (q * cash) / price, frac: q };
    }
    if (fin(e.qty)) return { qty: e.qty, units: e.qty, frac: (e.qty * price) / cash };
    if (type === "percent") {
      const frac = value / 100;
      const units = (frac * cash) / price;
      return { qty: units, units, frac };
    }
    const units = type === "cash" ? value / price : value;
    return { qty: units, units, frac: (units * price) / cash };
  }

  fillMarket(raw: number, bar: number): void {
    const orders = this.market;
    this.market = [];
    for (const o of orders) {
      if (o.kind === "close") this.fillClose(o, raw, bar);
      else this.fill(o, this.slip(raw, o.dir), bar);
    }
  }

  fillClose(o: Close, raw: number, bar: number): void {
    const lots = this.lots.filter((l) => o.id == null || l.id === o.id);
    if (!lots.length) return;
    const total = lots.reduce((s, l) => s + l.qty, 0);
    let left = fin(o.qty) ? Math.min(o.qty, total) : fin(o.pct) ? (total * o.pct) / 100 : total;
    for (const l of lots) {
      if (left <= 1e-12) break;
      const q = Math.min(left, l.qty);
      left -= q;
      this.closeLot(l, q, this.slip(raw, -l.dir), bar, "signal", "", o.comment);
    }
  }

  fill(o: Entry, price: number, bar: number): boolean {
    const pos = this.dir();
    if (o.kind === "entry") {
      if (pos === -o.dir) for (const l of this.lots.slice()) this.closeLot(l, l.qty, price, bar, "signal", "", "");
      else if (pos === o.dir && this.lots.length >= this.o.pyramiding) return false;
      this.openLot(o, price, bar, this.size(o, price));
    } else {
      const s = this.size(o, price);
      let left = s.qty;
      if (pos === -o.dir)
        for (const l of this.lots.slice()) {
          if (left <= 1e-12) break;
          const q = Math.min(left, l.qty);
          left -= q;
          this.closeLot(l, q, price, bar, "signal", "", o.comment);
        }
      if (left > 1e-12) this.openLot(o, price, bar, { qty: left, units: (s.units * left) / s.qty, frac: (s.frac * left) / s.qty });
    }
    if (o.oca && o.ocaType === "cancel") {
      this.resting = this.resting.filter((r) => r.oca !== o.oca);
      this.market = this.market.filter((r) => r.kind === "close" || r.oca !== o.oca);
    }
    return true;
  }

  openLot(o: Entry, price: number, bar: number, s: { qty: number; units: number; frac: number }): void {
    if (!(s.qty > 0) || !fin(price)) return;
    this.lots.push({ id: o.id, dir: o.dir, qty: s.qty, units: s.units, price, t: this.c[bar].t, bar, frac: s.frac, e0: this.E, comm: this.fee(s.units, price), comment: o.comment, trail: null, used: null });
  }

  closeLot(l: Lot, q: number, price: number, bar: number, reason: ExitReason, exitId: string, comment: string): void {
    const share = q >= l.qty ? 1 : q / l.qty;
    const units = l.units * share;
    const base = l.dir > 0 ? price / l.price - 1 : 1 - price / l.price;
    const comm = l.comm * share + this.fee(units, price);
    const r = l.frac * share * (l.e0 / this.E) * base - comm / this.o.capital / this.E;
    const profit = r * this.E * this.o.capital;
    this.E *= 1 + r;
    const t = this.c[bar].t;
    this.trades.push({ entry_time: l.t, entry_price: l.price, exit_time: t, exit_price: price, return_pct: r * 100, reason });
    this.sides.push(l.dir > 0 ? "long" : "short");
    this.closed.push({ id: l.id, dir: l.dir, size: l.qty * share * l.dir, entryPrice: l.price, exitPrice: price, entryBar: l.bar, exitBar: bar, entryTime: l.t * 1000, exitTime: t * 1000, profit, comm, entryComment: l.comment, exitComment: comment, exitId });
    if (profit > 0) {
      this.gross[0] += profit;
      this.wins[0]++;
    } else if (profit < 0) {
      this.gross[1] -= profit;
      this.wins[1]++;
    } else this.wins[2]++;
    if (share === 1) {
      this.lots.splice(this.lots.indexOf(l), 1);
      this.prune();
    } else {
      l.qty -= q;
      l.units -= units;
      l.comm -= l.comm * share;
      l.frac -= l.frac * share;
    }
  }

  prune(): void {
    for (const [id, x] of this.exits) {
      const match = (e: string) => !x.from || e === x.from;
      if (!this.lots.some((l) => match(l.id)) && !this.market.some((o) => o.kind !== "close" && match(o.id)) && !this.resting.some((o) => match(o.id))) this.exits.delete(id);
    }
  }

  brackets(held: Lot[], bar: number): void {
    if (!this.exits.size) return;
    const subs = this.sub(bar);
    const tick = this.o.mintick;
    for (const l of held) {
      for (const [key, x] of [...this.exits]) {
        if (!this.lots.includes(l)) break;
        if ((x.from && x.from !== l.id) || l.used?.has(key)) continue;
        const d = l.dir;
        const limit = fin(x.limit) ? x.limit : fin(x.profit) ? l.price + d * x.profit * tick : NaN;
        const act = fin(x.tprice) ? x.tprice : fin(x.tpoints) ? l.price + d * x.tpoints * tick : NaN;
        for (const k of subs) {
          let stop = fin(x.stop) ? x.stop : fin(x.loss) ? l.price - d * x.loss * tick : NaN;
          let tr: { on: boolean; best: number } | null = null;
          if (fin(act) && fin(x.toff)) {
            const map = (l.trail ??= new Map());
            const t = map.get(key) ?? { on: false, best: NaN };
            map.set(key, t);
            tr = t;
            if (t.on) {
              const ts = t.best - d * x.toff * tick;
              stop = fin(stop) ? (d > 0 ? Math.max(stop, ts) : Math.min(stop, ts)) : ts;
            }
          }
          let price = NaN;
          let reason: ExitReason = "stop";
          if (fin(stop) && (d > 0 ? k.l <= stop : k.h >= stop)) price = this.slip(d > 0 ? Math.min(k.o, stop) : Math.max(k.o, stop), -d);
          else if (fin(limit) && (d > 0 ? k.h >= limit : k.l <= limit)) {
            price = d > 0 ? Math.max(k.o, limit) : Math.min(k.o, limit);
            reason = "target";
          }
          if (fin(price)) {
            const q = fin(x.qty) ? Math.min(x.qty, l.qty) : fin(x.pct) ? (l.qty * x.pct) / 100 : l.qty;
            (l.used ??= new Set()).add(key);
            this.closeLot(l, q, price, bar, reason, x.id, x.comment);
            break;
          }
          if (tr) {
            if (!tr.on) {
              if (d > 0 ? k.h >= act : k.l <= act) {
                tr.on = true;
                tr.best = d > 0 ? k.h : k.l;
              }
            } else tr.best = d > 0 ? Math.max(tr.best, k.h) : Math.min(tr.best, k.l);
          }
        }
      }
    }
  }

  fillResting(bar: number): void {
    const subs = this.sub(bar);
    for (const o of this.resting.slice()) {
      const buy = o.dir > 0;
      let px = NaN;
      for (const k of subs) {
        if (fin(o.stop) && fin(o.limit)) {
          if (buy ? k.h >= o.stop : k.l <= o.stop) {
            const start = buy ? Math.max(k.o, o.stop) : Math.min(k.o, o.stop);
            if (buy ? k.l <= o.limit : k.h >= o.limit) px = buy ? Math.min(start, o.limit) : Math.max(start, o.limit);
          }
        } else if (fin(o.stop)) {
          if (buy ? k.h >= o.stop : k.l <= o.stop) px = this.slip(buy ? Math.max(k.o, o.stop) : Math.min(k.o, o.stop), o.dir);
        } else if (buy ? k.l <= o.limit : k.h >= o.limit) px = buy ? Math.min(k.o, o.limit) : Math.max(k.o, o.limit);
        if (fin(px)) break;
      }
      if (!fin(px) || !this.resting.includes(o)) continue;
      this.resting.splice(this.resting.indexOf(o), 1);
      this.fill(o, px, bar);
    }
  }

  mark(k: Candle): void {
    const C = this.o.capital;
    let m = this.E;
    const lots = this.lots;
    if (lots.length === 1 && lots[0].e0 === this.E) {
      const l = lots[0];
      let g = l.dir > 0 ? k.c / l.price : 2 - k.c / l.price;
      if (l.frac !== 1) g = 1 + l.frac * (g - 1);
      m = this.E * g;
      if (l.comm) m -= l.comm / C;
    } else for (const l of lots) m += l.frac * l.e0 * (l.dir > 0 ? k.c / l.price - 1 : 1 - k.c / l.price) - l.comm / C;
    this.peak = Math.max(this.peak, m);
    this.maxdd = Math.max(this.maxdd, (this.peak - m) * C);
    this.runup = Math.max(this.runup, (m - 1) * C);
    this.curve.push({ t: k.t, equity: m, drawdown: 1 - m / this.peak });
  }

  size_(): number {
    let s = 0;
    for (const l of this.lots) s += l.dir * l.qty;
    return s;
  }

  avg(): number {
    if (!this.lots.length) return NaN;
    if (this.lots.length === 1) return this.lots[0].price;
    let u = 0;
    let v = 0;
    for (const l of this.lots) {
      u += l.units;
      v += l.units * l.price;
    }
    return v / u;
  }

  openProfit(price: number, l?: Lot): number {
    let p = 0;
    for (const x of l ? [l] : this.lots) p += x.units * (price - x.price) * x.dir;
    return p;
  }

  state(name: string, bar: number): number {
    const C = this.o.capital;
    const price = this.c[bar].c;
    switch (name) {
      case "position_size":
        return this.size_();
      case "position_avg_price":
        return this.avg();
      case "openprofit":
        return this.openProfit(price);
      case "netprofit":
        return C * (this.E - 1);
      case "equity":
        return C * this.E + this.openProfit(price);
      case "initial_capital":
        return C;
      case "closedtrades":
        return this.closed.length;
      case "opentrades":
        return this.lots.length;
      case "wintrades":
        return this.wins[0];
      case "losstrades":
        return this.wins[1];
      case "eventrades":
        return this.wins[2];
      case "grossprofit":
        return this.gross[0];
      case "grossloss":
        return this.gross[1];
      case "max_drawdown":
        return this.maxdd;
      case "max_runup":
        return this.runup;
      default:
        return NaN;
    }
  }

  closedField(field: string, n: number): number | string {
    const t = this.closed[n];
    if (!t) return NaN;
    const map: Record<string, number | string> = { entry_price: t.entryPrice, exit_price: t.exitPrice, entry_bar_index: t.entryBar, exit_bar_index: t.exitBar, entry_time: t.entryTime, exit_time: t.exitTime, profit: t.profit, size: t.size, commission: t.comm, entry_id: t.id, exit_id: t.exitId, entry_comment: t.entryComment, exit_comment: t.exitComment };
    return map[field] ?? NaN;
  }

  openField(field: string, n: number, bar: number): number | string {
    const l = this.lots[n];
    if (!l) return NaN;
    const map: Record<string, number | string> = { entry_price: l.price, entry_bar_index: l.bar, entry_time: l.t * 1000, profit: this.openProfit(this.c[bar].c, l), size: l.qty * l.dir, commission: l.comm, entry_id: l.id, entry_comment: l.comment };
    return map[field] ?? NaN;
  }
}
