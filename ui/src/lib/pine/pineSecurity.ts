import type { Candle } from "../types";
import { fail, frame, PArr, PineError, type Group, type Run, type SecRt, type Value } from "./pineBase";
import { bindArgs, commit, enter, type C, type Ctx, type Ev, type Prog, type SecSpec } from "./pineContext";
import { expr } from "./pineExpr";
import type { Call } from "./pineParse";
import { bucketKey, closesBucket, isIntradayTf, parseTf, period, sameTf, type Market, type Tf } from "./pineTime";
import type { PineContext } from "./pineTypes";

export function security(cx: Ctx, e: Call): C {
  const lower = e.name === "request.security_lower_tf";
  const params = (lower ? "symbol timeframe expression ?ignore_invalid_symbol ?currency ?ignore_invalid_timeframe ?calc_bars_count" : "symbol timeframe expression ?gaps ?lookahead ?ignore_invalid_symbol ?currency ?calc_bars_count").split(" ");
  const nodes = bindArgs(e, params);
  const sym = expr(cx, nodes[0]!).ev;
  const tf = expr(cx, nodes[1]!).ev;
  const gaps = !lower && nodes[3] ? expr(cx, nodes[3]).ev : null;
  const la = !lower && nodes[4] ? expr(cx, nodes[4]).ev : null;
  const ex = expr(cx, nodes[2]!);
  const id = cx.secs.length;
  cx.secs.push({ line: e.line, sym, tf, gaps, la, lower });
  if (cx.track) cx.track.secs.add(id);
  const E = ex.ev;
  const line = e.line;
  const n = ex.n;
  const nan = (): Value => (n > 1 ? Array.from({ length: n }, () => NaN) : NaN);
  return {
    ev: (x) => {
      const r = x.secs[id];
      if (!r) return nan();
      if (r.inline) {
        const v = E(x);
        return lower ? new PArr([v], "float") : v;
      }
      if (x.htf) {
        if (x.htf !== r.key) fail(line, "request.security cannot use the result of another request.security on a different timeframe");
        const v = E(x);
        x.cap!.set(`${x.f.key}#${id}`, v);
        return v;
      }
      const vals = r.vals!.get(`${x.f.key}#${id}`);
      if (r.at) {
        const j = r.at[x.bar];
        return j < 0 || !vals ? nan() : (vals[j] ?? nan());
      }
      const grp = r.grp!;
      const h = grp.idx[x.bar];
      const fresh = r.la ? grp.first[x.bar] : grp.last[x.bar];
      if (!vals || (r.gaps && !fresh)) return nan();
      if (r.la) return vals[grp.lastOf[h]] ?? nan();
      return vals[fresh || x.bar === x.last ? x.bar : grp.lastOf[h - 1]] ?? nan();
    },
    int: ex.int,
    n,
  };
}

export function grouping(c: readonly Candle[], tf: Tf, chart: Tf, market: Market): Group {
  const n = c.length;
  const g: Group = { idx: new Int32Array(n), first: new Uint8Array(n), last: new Uint8Array(n), lastOf: [], firstOf: [] };
  let prev = NaN;
  let h = -1;
  for (let i = 0; i < n; i++) {
    const b = bucketKey(tf, c[i].t * 1000, market);
    if (b !== prev) {
      h++;
      prev = b;
      g.first[i] = 1;
      g.firstOf.push(i);
      if (i > 0) g.last[i - 1] = 1;
    }
    g.idx[i] = h;
    g.lastOf[h] = i;
  }
  if (n && closesBucket(tf, chart, c[n - 1].t * 1000, market)) g.last[n - 1] = 1;
  return g;
}

function prune(prog: Prog, ids: Set<number>): Ev[] {
  const need = prog.tops.map((t) => [...t.secs].some((s) => ids.has(s)));
  const reads = new Set<number>();
  for (let changed = true; changed; ) {
    changed = false;
    prog.tops.forEach((t, i) => need[i] && t.reads.forEach((r) => reads.add(r)));
    prog.tops.forEach((t, i) => {
      if (!need[i] && [...t.writes].some((w) => reads.has(w))) need[i] = changed = true;
    });
  }
  return prog.tops.filter((_, i) => need[i]).map((t) => t.ev);
}

export const short = (v: string) => v.slice(v.indexOf(":") + 1).toUpperCase();

export function secTarget(s: SecSpec, x: Run, chart: Tf): { sym: string; tf: Tf; tfv: string; other: boolean } {
  let sym: Value | undefined;
  let tfv: Value | undefined;
  try {
    sym = s.sym(x);
    tfv = s.tf(x);
  } catch (err) {
    if (err instanceof PineError) throw err;
  }
  if (typeof sym !== "string") fail(s.line, "the symbol of request.security must be a string such as \"AAPL\", syminfo.tickerid or an input.symbol() value");
  if (typeof tfv !== "string") fail(s.line, "the timeframe of request.security must be a constant string such as \"D\"");
  const tf = (tfv as string) ? parseTf(tfv as string) : chart;
  if (!tf) return fail(s.line, `'${tfv}' is not a valid timeframe`);
  return { sym: sym as string, tf, tfv: tfv as string, other: short(sym as string) !== short(x.symbol) };
}

export function resolveSec(s: SecSpec, x: Run, chart: Tf, ctx: PineContext): SecRt {
  const { sym, tf, tfv, other } = secTarget(s, x, chart);
  const base: SecRt = { inline: true, key: "", la: false, gaps: false, lower: s.lower, n: 1, vals: null, grp: null, sym: short(sym), data: null, at: null };
  const opts = { la: s.la ? s.la(x) === true : false, gaps: s.gaps ? s.gaps(x) === true : false };
  if (other) {
    if (s.lower) return fail(s.line, "request.security_lower_tf only supports the chart's own symbol");
    if (tf.secs < chart.secs) return fail(s.line, `request.security on a lower timeframe ('${tfv}') than the chart is not supported`);
    const key = `${short(sym)}|${period(tf, true)}`;
    const data = ctx.security?.[key];
    if (!data?.length) return fail(s.line, `request.security has no candles for '${sym}' on the ${period(tf, true)} timeframe; tickr could not load that symbol`);
    return { ...base, ...opts, inline: false, key, data };
  }
  if (sameTf(tf, chart)) return base;
  if (s.lower) return fail(s.line, "request.security_lower_tf only supports the chart's own timeframe");
  if (tf.secs < chart.secs) return fail(s.line, `request.security on a lower timeframe ('${tfv}') than the chart is not supported`);
  return { ...base, ...opts, inline: false, key: period(tf, true) };
}

export function align({ c, tf: chart, market: own }: Run, data: readonly Candle[], tf: Tf, market: Market, la: boolean, gaps: boolean): Int32Array {
  const n = c.length;
  const at = new Int32Array(n);
  const m = isIntradayTf(chart) ? market : own;
  const sameHours = m.tz === own.tz && m.shift === own.shift;
  const b = (t: number) => bucketKey(tf, t * 1000, m);
  const db = data.map((d) => bucketKey(tf, d.t * 1000, market));
  let j = -1;
  let prev = -2;
  for (let i = 0; i < n; i++) {
    const cb = b(c[i].t);
    while (j + 1 < db.length && db[j + 1] <= cb) j++;
    const last = i + 1 === n;
    const open = !la && j >= 0 && db[j] === cb && (sameHours && !last ? b(c[i + 1].t) === cb : !closesBucket(tf, chart, c[i].t * 1000, m));
    const k = open && !last ? j - 1 : j;
    at[i] = gaps && (k === prev || (open && last)) ? -1 : k;
    prev = k;
  }
  return at;
}

export function prepass(candles: readonly Candle[], prog: Prog, main: Run, key: string, tf: Tf, grp: Group, ids: Set<number>): Map<string, Value[]> {
  const n = candles.length;
  const vals = new Map<string, Value[]>();
  const tops = prune(prog, ids);
  const hc: Candle[] = [];
  const g = frame(prog.g, "");
  for (const [slot, k] of prog.inputSlots) g.v[slot] = prog.inputs[k].type === "source" ? NaN : main.inp[k];
  const cap = new Map<string, Value>();
  const x: Run = { ...main, c: hc, bar: 0, pass: 0, re: true, htf: key, g, f: g, tf, last: grp.lastOf.length - 1, broker: null, out: null, cap, lt: null, ltBar: -1 };
  for (let i = 0; i < n; i++) {
    const k = candles[i];
    const h = grp.idx[i];
    if (grp.first[i]) hc.push({ t: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v });
    else {
      const p = hc[h];
      p.h = Math.max(p.h, k.h);
      p.l = Math.min(p.l, k.l);
      p.c = k.c;
      p.v += k.v;
    }
    x.bar = h;
    x.pass++;
    x.conf = grp.last[i] === 1;
    x.jump = 0;
    x.f = g;
    cap.clear();
    enter(x, g);
    for (const t of tops) t(x);
    commit(x, g);
    for (const [kk, v] of cap) {
      let a = vals.get(kk);
      if (!a) vals.set(kk, (a = new Array(n)));
      a[i] = v;
    }
  }
  return vals;
}
