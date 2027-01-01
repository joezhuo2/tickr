import type { Rules } from "./backtest";
import { isZone } from "../session";
import { DEFAULT_CLOCK, parse, type Derived, type Expr, type Field, type FnName, type Indicator, type SessionClock } from "../options/strategy";

const HELPERS: Record<string, { deps: string[]; src: string }> = {
  _arr: { deps: [], src: `def _arr(x, n):
    return np.broadcast_to(np.asarray(x, dtype=float), (n,))` },
  _roll: { deps: [], src: `def _roll(x, w):
    out = np.full(len(x), np.nan)
    if len(x) >= len(w):
        out[len(w) - 1:] = np.convolve(x, w, "valid")
    return out` },
  _sma: { deps: ["_roll"], src: `def _sma(x, n):
    return _roll(x, np.ones(n)) / n` },
  _highest: { deps: [], src: `def _highest(x, n):
    return pd.Series(x).rolling(n).max().to_numpy()` },
  _lowest: { deps: [], src: `def _lowest(x, n):
    return pd.Series(x).rolling(n).min().to_numpy()` },
  _smoothed: { deps: [], src: `def _smoothed(x, n, alpha):
    out = np.full(len(x), np.nan)
    prev = np.nan
    for i in range(len(x)):
        if i < n:
            if i == n - 1:
                prev = x[:n].mean()
        else:
            prev = alpha * x[i] + (1 - alpha) * prev
        out[i] = prev
    return out` },
  _ema: { deps: ["_smoothed"], src: `def _ema(x, n):
    return _smoothed(x, n, 2 / (n + 1))` },
  _rsi: { deps: ["_smoothed"], src: `def _rsi(c, n):
    out = np.full(len(c), np.nan)
    d = np.diff(c)
    up = _smoothed(np.maximum(d, 0), n, 1 / n)
    dn = _smoothed(np.maximum(-d, 0), n, 1 / n)
    for i in range(len(d)):
        if not np.isnan(up[i]):
            out[i + 1] = (50.0 if up[i] == 0 else 100.0) if dn[i] == 0 else 100 - 100 / (1 + up[i] / dn[i])
    return out` },
  _atr: { deps: ["_smoothed"], src: `def _atr(h, l, c, n):
    pc = np.roll(c, 1)
    tr = np.maximum(h - l, np.maximum(np.abs(h - pc), np.abs(l - pc)))
    tr[:1] = (h - l)[:1]
    return _smoothed(tr, n, 1 / n)` },
  _ema_seeded: { deps: [], src: `def _ema_seeded(x, n):
    k = 2 / (n + 1)
    out = np.full(len(x), np.nan)
    prev = np.nan
    for i in range(len(x)):
        if np.isnan(x[i]) or i < n - 1:
            continue
        prev = x[i - n + 1:i + 1].mean() if np.isnan(prev) else prev + k * (x[i] - prev)
        out[i] = prev
    return out` },
  _macd: { deps: ["_ema_seeded"], src: `def _macd(c, fast, slow, signal):
    line = _ema_seeded(c, fast) - _ema_seeded(c, slow)
    sig = _ema_seeded(line, signal)
    return line, sig, line - sig` },
  _bollinger: { deps: ["_sma"], src: `def _bollinger(c, n, k):
    mid = _sma(c, n)
    dev = pd.Series(c).rolling(n).std(ddof=0).to_numpy()
    return mid + k * dev, mid, mid - k * dev` },
  _stoch: { deps: ["_sma", "_highest", "_lowest"], src: `def _stoch(h, l, c, n, smooth, signal):
    hh = _highest(h, n)
    ll = _lowest(l, n)
    k = _sma(np.where(hh == ll, 50.0, (c - ll) / (hh - ll) * 100), smooth)
    return k, _sma(k, signal)` },
  _wma: { deps: ["_roll"], src: `def _wma(x, n):
    return _roll(x, np.arange(n, 0, -1)) / (n * (n + 1) / 2)` },
  _hma: { deps: ["_wma"], src: `def _hma(c, n):
    return _wma(2 * _wma(c, max(1, n // 2)) - _wma(c, n), max(1, int(np.sqrt(n))))` },
  _vwma: { deps: ["_roll"], src: `def _vwma(c, v, n):
    vol = _roll(v, np.ones(n))
    return np.where(vol != 0, _roll(c * v, np.ones(n)) / vol, np.nan)` },
  _stochrsi: { deps: ["_rsi", "_sma", "_highest", "_lowest"], src: `def _stochrsi(c, rsi_n, stoch_n, smooth):
    r = _rsi(c, rsi_n)
    hi = _highest(r, stoch_n)
    lo = _lowest(r, stoch_n)
    return _sma(np.where(hi == lo, 50.0, (r - lo) / (hi - lo) * 100), smooth)` },
  _aroon: { deps: [], src: `def _aroon(h, l, n):
    up = np.full(len(h), np.nan)
    down = np.full(len(h), np.nan)
    for i in range(n, len(h)):
        hi = lo = i - n
        for k in range(i - n, i + 1):
            if h[k] >= h[hi]:
                hi = k
            if l[k] <= l[lo]:
                lo = k
        up[i] = 100 * (n - (i - hi)) / n
        down[i] = 100 * (n - (i - lo)) / n
    return up, down` },
  _cmf: { deps: ["_roll"], src: `def _cmf(h, l, c, v, n):
    rng = h - l
    flow = np.where(rng == 0, 0.0, (c - l - (h - c)) / rng * v)
    vol = _roll(v, np.ones(n))
    return np.where(vol != 0, _roll(flow, np.ones(n)) / vol, 0.0)` },
  _roc: { deps: [], src: `def _roc(c, n):
    prev = np.full(len(c), np.nan)
    prev[n:] = c[:max(len(c) - n, 0)]
    return np.where((prev != 0) & ~np.isnan(prev), (c - prev) / prev * 100, np.nan)` },
  _cci: { deps: ["_sma"], src: `def _cci(h, l, c, n):
    tp = (h + l + c) / 3
    dev = pd.Series(tp).rolling(n).apply(lambda a: np.abs(a - a.mean()).mean(), raw=True).to_numpy()
    return np.where(dev == 0, 0.0, (tp - _sma(tp, n)) / (0.015 * dev))` },
  _mfi: { deps: ["_roll"], src: `def _mfi(h, l, c, v, n):
    tp = (h + l + c) / 3
    prev = np.roll(tp, 1)
    flow = tp * v
    pos = _roll(np.where(tp > prev, flow, 0.0), np.ones(n))
    neg = _roll(np.where(tp < prev, flow, 0.0), np.ones(n))
    out = np.where((pos == 0) & (neg == 0), 50.0, np.where(neg == 0, 100.0, 100 - 100 / (1 + pos / neg)))
    out[:n] = np.nan
    return out` },
  _willr: { deps: ["_highest", "_lowest"], src: `def _willr(h, l, c, n):
    hh = _highest(h, n)
    ll = _lowest(l, n)
    return np.where(hh == ll, -50.0, (hh - c) / (hh - ll) * -100)` },
  _adx: { deps: [], src: `def _adx(h, l, c, n):
    out = np.full(len(c), np.nan)
    tr = plus = minus = dx_sum = 0.0
    avg = None
    for i in range(1, len(c)):
        up = h[i] - h[i - 1]
        down = l[i - 1] - l[i]
        t = max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1]))
        pdm = up if up > down and up > 0 else 0.0
        mdm = down if down > up and down > 0 else 0.0
        if i <= n:
            tr += t
            plus += pdm
            minus += mdm
        else:
            tr += t - tr / n
            plus += pdm - plus / n
            minus += mdm - minus / n
        if i < n:
            continue
        total = plus + minus
        dx = 100 * abs(plus - minus) / total if tr and total else 0.0
        if i < 2 * n - 1:
            dx_sum += dx
            continue
        avg = (dx_sum + dx) / n if avg is None else (avg * (n - 1) + dx) / n
        out[i] = avg
    return out` },
  _supertrend: { deps: [], src: `def _supertrend(h, l, c, n, mult):
    out = np.full(len(c), np.nan)
    atr = upper = lower = 0.0
    up = True
    for i in range(len(c)):
        pc = c[i - 1] if i else c[i]
        tr = max(h[i] - l[i], abs(h[i] - pc), abs(l[i] - pc))
        atr = (atr * i + tr) / (i + 1) if i < n else (atr * (n - 1) + tr) / n
        if i < n - 1:
            continue
        mid = (h[i] + l[i]) / 2
        ub = mid + mult * atr
        lb = mid - mult * atr
        first = i == n - 1
        upper = ub if first or ub < upper or pc > upper else upper
        lower = lb if first or lb > lower or pc < lower else lower
        up = c[i] >= mid if first else (c[i] >= lower if up else c[i] > upper)
        out[i] = lower if up else upper
    return out` },
  _cross: { deps: [], src: `def _cross(a, b, up):
    out = np.zeros(len(a))
    if up:
        out[1:] = (a[:-1] <= b[:-1]) & (a[1:] > b[1:])
    else:
        out[1:] = (a[:-1] >= b[:-1]) & (a[1:] < b[1:])
    return out` },
  _seconds: { deps: [], src: `def _seconds(df):
    if "time" in df.columns and pd.api.types.is_numeric_dtype(df["time"]):
        return df["time"].to_numpy(dtype=float)
    if "time" not in df.columns and not isinstance(df.index, pd.DatetimeIndex):
        raise ValueError("Session terms need a 'time' column (Unix seconds or dates) or a DatetimeIndex")
    stamps = pd.DatetimeIndex(pd.to_datetime(df["time"] if "time" in df.columns else df.index, utc=True))
    return ((stamps - pd.Timestamp(0, tz="UTC")) // pd.Timedelta(seconds=1)).to_numpy(dtype=float)` },
  _local: { deps: [], src: `def _local(t):
    if TIME_ZONE is None:
        return t + GMT_OFFSET
    stamps = pd.DatetimeIndex(pd.to_datetime(t, unit="s", utc=True)).tz_convert(TIME_ZONE).tz_localize(None)
    return ((stamps - pd.Timestamp(0)) // pd.Timedelta(seconds=1)).to_numpy(dtype=float)` },
  _session: { deps: ["_local"], src: `def _session(t, h, l, c, v, name, minutes=0):
    out = np.full(len(c), np.nan)
    day = hi = lo = last = np.nan
    prev = (np.nan, np.nan, np.nan)
    pv = vol = 0.0
    start = SESSION_OPEN + minutes * 60
    ranged = name in ("or_high", "or_low")
    clock = _local(t)
    for i in range(len(c)):
        local = clock[i]
        d = local // 86400
        tod = local - d * 86400
        session = (local + VWAP_SHIFT) // 86400 if name == "vwap" else d
        if session != day:
            if not np.isnan(hi):
                prev = (hi, lo, last)
            day = session
            hi = lo = last = np.nan
            pv = vol = 0.0
        regular = SESSION_OPEN <= tod < SESSION_CLOSE
        before = (hi, lo)
        pv += (h[i] + l[i] + c[i]) / 3 * v[i]
        vol += v[i]
        if (regular and tod < start) if ranged else regular:
            hi = h[i] if np.isnan(hi) else max(hi, h[i])
            lo = l[i] if np.isnan(lo) else min(lo, l[i])
            last = c[i]
        if name == "time":
            out[i] = tod // 3600 * 100 + (tod % 3600) // 60
        elif name == "vwap":
            out[i] = pv / vol if vol > 0 else np.nan
        elif name == "day_high":
            out[i] = before[0]
        elif name == "day_low":
            out[i] = before[1]
        elif name == "prev_high":
            out[i] = prev[0]
        elif name == "prev_low":
            out[i] = prev[1]
        elif name == "prev_close":
            out[i] = prev[2]
        elif regular and tod >= start:
            out[i] = hi if name == "or_high" else lo
    return out` },
};

type Call = { helper: string; call: (a: number[]) => string };

const FIELD_VAR: Record<Field, string> = { close: "c", open: "o", high: "h", low: "l", volume: "v" };

const SESSION = (name: string, minutes?: number): string => `_session(t, h, l, c, v, "${name}"${minutes == null ? "" : `, ${minutes}`})`;

const INDICATOR_CALLS: Record<Indicator, Call> = {
  sma: { helper: "_sma", call: ([n]) => `_sma(c, ${n})` },
  ema: { helper: "_ema", call: ([n]) => `_ema(c, ${n})` },
  rsi: { helper: "_rsi", call: ([n]) => `_rsi(c, ${n})` },
  atr: { helper: "_atr", call: ([n]) => `_atr(h, l, c, ${n})` },
  or_high: { helper: "_session", call: ([n]) => SESSION("or_high", n) },
  or_low: { helper: "_session", call: ([n]) => SESSION("or_low", n) },
};

const FN_CALLS: Record<FnName, Call> = {
  macd: { helper: "_macd", call: (a) => `_macd(c, ${a.join(", ")})[0]` },
  macd_signal: { helper: "_macd", call: (a) => `_macd(c, ${a.join(", ")})[1]` },
  macd_hist: { helper: "_macd", call: (a) => `_macd(c, ${a.join(", ")})[2]` },
  bb_upper: { helper: "_bollinger", call: (a) => `_bollinger(c, ${a.join(", ")})[0]` },
  bb_mid: { helper: "_bollinger", call: (a) => `_bollinger(c, ${a.join(", ")})[1]` },
  bb_lower: { helper: "_bollinger", call: (a) => `_bollinger(c, ${a.join(", ")})[2]` },
  stoch_k: { helper: "_stoch", call: (a) => `_stoch(h, l, c, ${a.join(", ")})[0]` },
  stoch_d: { helper: "_stoch", call: (a) => `_stoch(h, l, c, ${a.join(", ")})[1]` },
  wma: { helper: "_wma", call: ([n]) => `_wma(c, ${n})` },
  hma: { helper: "_hma", call: ([n]) => `_hma(c, ${n})` },
  vwma: { helper: "_vwma", call: ([n]) => `_vwma(c, v, ${n})` },
  stochrsi: { helper: "_stochrsi", call: (a) => `_stochrsi(c, ${a.slice(0, 3).join(", ")})` },
  aroon_up: { helper: "_aroon", call: ([n]) => `_aroon(h, l, ${n})[0]` },
  aroon_down: { helper: "_aroon", call: ([n]) => `_aroon(h, l, ${n})[1]` },
  cmf: { helper: "_cmf", call: ([n]) => `_cmf(h, l, c, v, ${n})` },
  roc: { helper: "_roc", call: ([n]) => `_roc(c, ${n})` },
  cci: { helper: "_cci", call: ([n]) => `_cci(h, l, c, ${n})` },
  mfi: { helper: "_mfi", call: ([n]) => `_mfi(h, l, c, v, ${n})` },
  willr: { helper: "_willr", call: ([n]) => `_willr(h, l, c, ${n})` },
  adx: { helper: "_adx", call: ([n]) => `_adx(h, l, c, ${n})` },
  supertrend: { helper: "_supertrend", call: (a) => `_supertrend(h, l, c, ${a.join(", ")})` },
  donchian_high: { helper: "_highest", call: ([n]) => `_highest(h, ${n})` },
  donchian_low: { helper: "_lowest", call: ([n]) => `_lowest(l, ${n})` },
  volume_sma: { helper: "_sma", call: ([n]) => `_sma(v, ${n})` },
};

const DERIVED_CALLS: Record<Derived, Call> = Object.fromEntries(
  (["time", "vwap", "day_high", "day_low", "prev_high", "prev_low", "prev_close"] as const).map((d) => [d, { helper: "_session", call: () => SESSION(d) }]),
) as unknown as Record<Derived, Call>;

const varName = (base: string, args: number[]) => [base, ...args.map((a) => String(a).replace(/[^0-9a-z]/gi, "_"))].join("_");

export function rulesToPython(rules: Rules, clock: SessionClock = DEFAULT_CLOCK): string {
  if (!rules.entry.trim()) throw new Error("Write an entry rule first");
  if (rules.entry_stop?.trim()) throw new Error("Python export does not support an entry stop price; clear Entry stop price to export");
  if (rules.contract && (rules.stop_ticks != null || rules.target_ticks != null)) throw new Error("Python export does not support tick-based stops and targets; use percent stops instead");

  const helpers = new Set<string>(["_arr"]);
  const vars = new Map<string, string>();

  const use = (name: string, c: Call, args: number[]) => {
    helpers.add(c.helper);
    if (!vars.has(name)) vars.set(name, c.call(args));
    return name;
  };

  function emit(e: Expr): string {
    switch (e.k) {
      case "num":
        return String(e.v);
      case "field":
        return FIELD_VAR[e.name];
      case "ind": {
        const c = INDICATOR_CALLS[e.fn];
        if (!c) throw new Error(`Python export does not support ${e.fn}()`);
        return use(varName(e.fn, [e.n]), c, [e.n]);
      }
      case "fn": {
        const c = FN_CALLS[e.fn];
        if (!c) throw new Error(`Python export does not support ${e.fn}()`);
        return use(varName(e.fn, e.args), c, e.args);
      }
      case "derived": {
        const c = DERIVED_CALLS[e.name];
        if (!c) throw new Error(`Python export does not support ${e.name}`);
        return use(e.name, c, []);
      }
      case "neg":
        return `(-${emit(e.a)})`;
      case "not": {
        const a = emit(e.a);
        return `(1.0 * ((${a} == 0) | (${a} != ${a})))`;
      }
      case "cross":
        helpers.add("_cross");
        return `_cross(_arr(${emit(e.a)}, n), _arr(${emit(e.b)}, n), ${e.dir === "above" ? "True" : "False"})`;
      case "cmp":
        return `(1.0 * (${emit(e.a)} ${e.op} ${emit(e.b)}))`;
      case "math":
        return e.op === "/" ? `np.divide(${emit(e.a)}, ${emit(e.b)})` : `(${emit(e.a)} ${e.op} ${emit(e.b)})`;
      case "logic":
        return `(1.0 * ((${emit(e.a)} == 1) ${e.op === "and" ? "&" : "|"} (${emit(e.b)} == 1)))`;
    }
  }

  const rule = (label: string, text: string | undefined): string | null => {
    if (!text?.trim()) return null;
    try {
      return `_arr(${emit(parse(text))}, n) == 1`;
    } catch (err) {
      throw new Error(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const side = rules.side ?? "long";
  const entry = rule("Entry", rules.entry);
  const exit = rule("Exit", rules.exit);
  const shortEntry = side === "both" ? rule("Short entry", rules.short_entry) : null;
  const shortExit = side === "both" ? rule("Short exit", rules.short_exit) : null;
  const [longIn, longOut, shortIn, shortOut] = side === "short" ? [null, null, entry, exit] : [entry, exit, shortEntry, shortExit];

  const session = helpers.has("_session");
  if (session) helpers.add("_seconds");
  const needed = new Set<string>();
  const add = (h: string) => {
    if (needed.has(h)) return;
    needed.add(h);
    HELPERS[h].deps.forEach(add);
  };
  helpers.forEach(add);

  const described = [
    `Side: ${side}`,
    `Entry: ${rules.entry.trim()}`,
    rules.exit.trim() ? `Exit: ${rules.exit.trim()}` : "",
    shortEntry ? `Short entry: ${rules.short_entry!.trim()}` : "",
    shortExit ? `Short exit: ${rules.short_exit!.trim()}` : "",
    rules.stop_pct != null ? `Stop: ${rules.stop_pct}%` : "",
    rules.target_pct != null ? `Target: ${rules.target_pct}%` : "",
  ].filter(Boolean);
  const stops = rules.stop_pct != null || rules.target_pct != null;
  const lines = [
    `"""Signal module generated by tickr from a rule strategy.`,
    "",
    ...described,
    "",
    "signals(df) returns 1 (long), -1 (short) or 0 (flat) per bar: the position to hold after",
    "that bar closes. Orders fill at the next bar's open, as in tickr's backtest.",
    `"""`,
    "import sys",
    "",
    "import numpy as np",
    "import pandas as pd",
    "",
    ...(session ? [`TIME_ZONE = ${clock.timezone && isZone(clock.timezone) ? JSON.stringify(clock.timezone) : "None"}`, `GMT_OFFSET = ${clock.gmtoffset}`, `SESSION_OPEN = ${clock.open}`, `SESSION_CLOSE = ${clock.close}`, `VWAP_SHIFT = ${clock.futures ? 21_600 : 0}`, ""] : []),
    ...(rules.stop_pct != null ? [`STOP_PCT = ${rules.stop_pct}`] : []),
    ...(rules.target_pct != null ? [`TARGET_PCT = ${rules.target_pct}`] : []),
    ...(stops ? [""] : []),
    ...Object.keys(HELPERS).filter((h) => needed.has(h)).flatMap((h) => ["", HELPERS[h].src, ""]),
    "",
    "def signals(df: pd.DataFrame) -> pd.Series:",
    `    o, h, l, c, v = (df[k].to_numpy(dtype=float) for k in ("open", "high", "low", "close", "volume"))`,
    "    n = len(c)",
    ...(session ? ["    t = _seconds(df)"] : []),
    `    with np.errstate(all="ignore"):`,
    ...[...vars].map(([name, call]) => `        ${name} = ${call}`),
    "        none = np.zeros(n, dtype=bool)",
    `        enter = {1: ${longIn ?? "none"}, -1: ${shortIn ?? "none"}}`,
    `        leave = {1: ${longOut ?? "none"}, -1: ${shortOut ?? "none"}}`,
    "    out = np.zeros(n, dtype=int)",
    "    pos = 0",
    "    price = 0.0",
    "    pending = None",
    "    for i in range(n):",
    "        if pending is not None:",
    "            close_now, opening = pending",
    "            if close_now and pos:",
    "                pos = 0",
    "            if opening and not pos:",
    "                pos, price = opening, o[i]",
    "            pending = None",
    ...(rules.stop_pct != null
      ? ["        if pos:", "            stop = price * (1 - pos * STOP_PCT / 100)", "            if (h[i] >= stop) if pos < 0 else (l[i] <= stop):", "                pos = 0"]
      : []),
    ...(rules.target_pct != null
      ? ["        if pos:", "            target = price * (1 + pos * TARGET_PCT / 100)", "            if (l[i] <= target) if pos < 0 else (h[i] >= target):", "                pos = 0"]
      : []),
    "        if i < n - 1:",
    "            if pos and enter[-pos][i]:",
    "                pending = (True, -pos)",
    "            elif pos:",
    "                pending = (True, 0) if leave[pos][i] else None",
    "            elif enter[1][i]:",
    "                pending = (False, 1)",
    "            elif enter[-1][i]:",
    "                pending = (False, -1)",
    "        out[i] = pos if pending is None else pending[1]",
    `    return pd.Series(out, index=df.index, name="signal")`,
    "",
    "",
    `if __name__ == "__main__":`,
    "    if len(sys.argv) != 2:",
    `        sys.exit("usage: python strategy.py candles.csv")`,
    "    frame = pd.read_csv(sys.argv[1])",
    "    frame.columns = [str(col).strip().lower() for col in frame.columns]",
    "    print(signals(frame).value_counts().reindex([1, -1, 0], fill_value=0).to_string())",
    "",
  ];
  return lines.join("\n").replace(/\n{4,}/g, "\n\n\n");
}

export const PYTHON_SYSTEM = `You write trading strategies as Python. Turn the user's plain-English strategy into ONE self-contained Python module.
Rules:
- Import only pandas (as pd), numpy (as np), math, typing and sys. No other libraries.
- Define every indicator yourself as a small function.
- Define def signals(df: pd.DataFrame) -> pd.Series. df has float columns open, high, low, close, volume, oldest bar first. Return a Series on df.index of 1 (long), -1 (short) or 0 (flat): the position to hold after each bar closes.
- No lookahead: the value for bar t may use data up to bar t only. Never use shift with a negative number, future rows, or centered windows.
- No network access, no file writes, no open(), os, subprocess, eval or exec.
- End with an if __name__ == "__main__": block that reads a CSV path from sys.argv[1] with pd.read_csv, lowercases the column names and prints signals(df).value_counts().
- Reply with the code only: no prose and no markdown fences.
If the request is not a trading strategy, write the closest simple strategy and say so in a comment at the top.`;

export function pythonUser(english: string): string {
  return `Strategy: ${english.trim()}`;
}

export function stripFences(reply: string): string {
  const m = /```[\w-]*[^\S\n]*\n([\s\S]*?)(?:\n```|$)/.exec(reply);
  return (m ? m[1] : reply).trim();
}

const ALLOWED = new Set(["pandas", "numpy", "math", "typing", "sys", "__future__"]);

const BANNED: [RegExp, string][] = [
  [/shift\(\s*-/, "Uses shift(-n), which looks ahead at future bars"],
  [/(?<![\w.])open\(/, "Calls open(), which reads or writes files"],
  [/\brequests\b/, "Uses requests, which goes online"],
  [/(?<![\w.])os\./, "Uses os, which can touch files and processes"],
  [/\bsubprocess\b/, "Uses subprocess, which runs programs"],
  [/(?<![\w.])eval\(/, "Calls eval()"],
  [/(?<![\w.])exec\(/, "Calls exec()"],
  [/__import__/, "Calls __import__"],
];

export function checkPython(code: string): string[] {
  const out: string[] = [];
  if (!/^def signals\s*\(/m.test(code)) out.push("Does not define signals(df) at the top level");
  const bad = new Set<string>();
  for (const line of code.split("\n")) {
    const from = /^\s*from\s+([\w.]+)\s+import\b/.exec(line);
    const imp = /^\s*import\s+(.+)$/.exec(line);
    const mods = from ? [from[1]] : imp ? imp[1].split(",").map((p) => p.trim().split(/\s+/)[0]) : [];
    for (const m of mods) if (m && !ALLOWED.has(m.split(".")[0])) bad.add(m);
  }
  if (bad.size) out.push(`Imports ${[...bad].join(", ")}; only pandas, numpy, math, typing and sys are allowed`);
  for (const [re, msg] of BANNED) if (re.test(code)) out.push(msg);
  return out;
}
