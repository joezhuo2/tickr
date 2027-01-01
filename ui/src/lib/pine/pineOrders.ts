import { fail, num, text, type Run } from "./pineBase";
import { Broker } from "./pineBroker";
import { ignored } from "./pineCalls";
import { bindArgs, strip, type C, type Ctx, type Ev } from "./pineContext";
import { expr } from "./pineExpr";
import type { Call } from "./pineParse";

const STRATEGY: Record<string, string> = {
  "strategy.entry": "id direction ?qty ?limit ?stop ?oca_name ?oca_type ?comment ?alert_message ?disable_alert",
  "strategy.order": "id direction ?qty ?limit ?stop ?oca_name ?oca_type ?comment ?alert_message ?disable_alert",
  "strategy.close": "id ?comment ?qty ?qty_percent ?alert_message ?immediately ?disable_alert",
  "strategy.close_all": "?comment ?alert_message ?immediately ?disable_alert",
  "strategy.exit":
    "id ?from_entry ?qty ?qty_percent ?profit ?limit ?loss ?stop ?trail_price ?trail_points ?trail_offset ?oca_name ?comment ?comment_profit ?comment_loss ?comment_trailing ?alert_message ?alert_profit ?alert_loss ?alert_trailing ?disable_alert",
  "strategy.cancel": "id",
  "strategy.cancel_all": "",
};

const TRADE_FIELDS = new Set(["entry_price", "exit_price", "entry_bar_index", "exit_bar_index", "entry_time", "exit_time", "profit", "size", "commission", "entry_id", "exit_id", "entry_comment", "exit_comment"]);

export function strategyCall(cx: Ctx, e: Call): C {
  const name = e.name;
  if (!cx.isStrategy) fail(e.line, `${name}() can only be used in a strategy() script`);
  if (name.startsWith("strategy.risk.")) return ignored(cx, e);
  const line = e.line;
  const acc = /^strategy\.(closedtrades|opentrades)\.(\w+)$/.exec(name);
  if (acc) {
    if (!TRADE_FIELDS.has(acc[2]) || (acc[1] === "opentrades" && /^exit_/.test(acc[2]))) fail(line, `${name}() is not supported`);
    const N = expr(cx, bindArgs(e, ["trade_num"])[0]!).ev;
    const closed = acc[1] === "closedtrades";
    const field = acc[2];
    return { ev: (x) => (x.broker ? (closed ? x.broker.closedField(field, num(N(x), line)) : x.broker.openField(field, num(N(x), line), x.bar)) : NaN), int: /bar_index|time/.test(field), n: 1 };
  }
  const spec = STRATEGY[name];
  if (spec === undefined) return fail(line, `${name}() is not supported`);
  const params = spec ? spec.split(" ") : [];
  const names = params.map(strip);
  const nodes = bindArgs(e, params);
  const has = (k: string) => !!nodes[names.indexOf(k)];
  const ev = (k: string) => {
    const nd = nodes[names.indexOf(k)];
    return nd ? expr(cx, nd).ev : null;
  };
  const s = (f: Ev | null, x: Run) => (f ? (text(f(x), line) ?? "") : "");
  const n = (f: Ev | null, x: Run) => (f ? num(f(x), line) : NaN);
  const mk = (f: (x: Run, b: Broker) => void): C => ({
    ev: (x) => {
      if (x.broker) f(x, x.broker);
      return NaN;
    },
    int: false,
    n: 1,
  });
  switch (name) {
    case "strategy.entry":
    case "strategy.order": {
      const [ID, D, Q, L, S, ON, OT, CM] = ["id", "direction", "qty", "limit", "stop", "oca_name", "oca_type", "comment"].map(ev);
      return mk((x, b) => {
        const dir = D!(x);
        if (dir !== "long" && dir !== "short") fail(line, `the direction of ${name} must be strategy.long or strategy.short`);
        b.entry({ kind: name === "strategy.entry" ? "entry" : "order", id: s(ID, x), dir: dir === "long" ? 1 : -1, qty: n(Q, x), limit: n(L, x), stop: n(S, x), oca: s(ON, x), ocaType: OT ? String(OT(x)) : "none", comment: s(CM, x) });
      });
    }
    case "strategy.close": {
      const [ID, CM, Q, QP, IM] = ["id", "comment", "qty", "qty_percent", "immediately"].map(ev);
      return mk((x, b) => b.close(s(ID, x), n(Q, x), n(QP, x), IM ? IM(x) === true : false, s(CM, x), x.bar));
    }
    case "strategy.close_all": {
      const [CM, IM] = ["comment", "immediately"].map(ev);
      return mk((x, b) => b.close(null, NaN, NaN, IM ? IM(x) === true : false, s(CM, x), x.bar));
    }
    case "strategy.exit": {
      if (!["stop", "limit", "profit", "loss", "trail_price", "trail_points"].some(has)) fail(line, "strategy.exit needs a stop, limit, profit, loss or trailing stop argument");
      const [ID, FE, Q, QP, PR, L, LO, S, TP, TPT, TO, CM] = ["id", "from_entry", "qty", "qty_percent", "profit", "limit", "loss", "stop", "trail_price", "trail_points", "trail_offset", "comment"].map(ev);
      return mk((x, b) => b.exit({ id: s(ID, x), from: s(FE, x), qty: n(Q, x), pct: n(QP, x), profit: n(PR, x), limit: n(L, x), loss: n(LO, x), stop: n(S, x), tprice: n(TP, x), tpoints: n(TPT, x), toff: n(TO, x), comment: s(CM, x) }));
    }
    case "strategy.cancel": {
      const ID = ev("id");
      return mk((x, b) => b.cancel(s(ID, x)));
    }
    default:
      return mk((_, b) => b.cancel(null));
  }
}
