import { describe, expect, it } from "vitest";
import { backtest, markers, toRow } from "./backtest";
import { checkPine, pineParameters, pineValues, runIndicator, runPine, withInput } from "./pine";
import { atr, bollinger, ema, rsi, sma } from "./strategy";
import { macd } from "./studies";
import type { Candle } from "./types";

const bar = (t: number, o: number, h: number, l: number, c: number, v = 1): Candle => ({ t, o, h, l, c, v });
const flat = (t: number, p: number) => bar(t, p, p, p, p);
const script = (body: string) => `//@version=5\nstrategy("t", overlay=true)\n${body}\n`;
const closes = (...p: number[]) => p.map((x, i) => flat(i, x));
const value = (candles: Candle[], body: string, name = "x") => pineValues(candles, script(body), name);
const error = (body: string) => checkPine(script(body));

function wave(n: number, seed = 7): Candle[] {
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  let last = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = last;
    const c = Math.round((o + Math.sin(i / 6) * 2.5 + (rand() - 0.5) * 3) * 100) / 100;
    last = c;
    return bar(i * 86_400, o, Math.max(o, c) + 0.5, Math.min(o, c) - 0.5, c, 1000 + i);
  });
}

const BARS = wave(160);
const same = (a: readonly (number | boolean | string)[], b: readonly number[]) => expect(a.map((x) => (Number.isNaN(x) ? null : x))).toEqual(b.map((x) => (Number.isNaN(x) ? null : x)));

describe("script header", () => {
  it("needs a supported version and a strategy declaration", () => {
    expect(checkPine('strategy("t")')).toBe("Line 1: add a //@version=5 or //@version=6 line");
    expect(checkPine('//@version=4\nstrategy("t")')).toBe("Line 1: Pine version 4 is not supported; use //@version=5 or //@version=6");
    expect(checkPine("//@version=6\nx = close")).toBe("Line 1: the script needs a strategy(...) declaration");
    expect(checkPine('//@version=5\nindicator("t")')).toBe("Line 2: indicator() scripts cannot be backtested; declare the script with strategy()");
    expect(checkPine('//@version=6\nstrategy("t", overlay=true, default_qty_type=strategy.percent_of_equity, default_qty_value=100)')).toBeNull();
  });

  it("rejects declaration options that would change fills", () => {
    expect(checkPine('//@version=5\nstrategy("t", pyramiding=3)')).toBe("Line 2: argument 'pyramiding' of strategy is not supported");
    expect(checkPine('//@version=5\nstrategy("t", process_orders_on_close=true)')).toBe("Line 2: argument 'process_orders_on_close' of strategy is not supported");
    expect(checkPine('//@version=5\nstrategy("t")\nif close > 1\n    strategy("u")')).toBe("Line 4: strategy() must be declared once, at the top level");
  });
});

describe("unsupported constructs name the line and the construct", () => {
  it.each([
    ["for i = 0 to 3\n    x = i", "Line 3: 'for' is not supported here"],
    ["x = 1\nwhile x < 3\n    x := x + 1", "Line 4: 'while' is not supported here"],
    ["x = switch\n    close > 1 => 1", "Line 3: 'switch' is not supported here"],
    ["x = if close > 1\n    1", "Line 3: 'if' is not supported here"],
    ["f(a) => a + 1", "Line 3: user-defined functions are not supported"],
    ["x = [1, 2]", "Line 3: array and tuple literals are not supported"],
    ["varip x = 1", "Line 3: 'varip' is not supported"],
    ["x = close\ny = ta.vwma(close, 5)", "Line 4: ta.vwma() is not supported"],
    ["x = request.security(syminfo.tickerid, \"D\", close)", "Line 3: request.security() is not supported"],
    ["x = syminfo.mintick", "Line 3: 'syminfo.mintick' is not defined or not supported"],
    ["x = array.new_float(0)", "Line 3: array.new_float() is not supported"],
    ["x = volum", "Line 3: 'volum' is not defined or not supported"],
    ["x = close @ 2", "Line 3: unexpected character '@'"],
    ["x = (close", "Line 3: expected ')' but found the end of the line"],
    ["x = close +", "Line 3: unexpected the end of the line"],
    ["x = 1\n    y = 2", "Line 4: unexpected indentation"],
    ["if close > 1\n        x = 1\n    y = 2", "Line 5: inconsistent indentation"],
    ["x = 1\n  y = 2", "Line 4: unexpected 'y'"],
    ["if close > 1\nx = 1", "Line 3: expected an indented block but found the end of the line"],
    ["x = 1\nx = 2", "Line 4: 'x' is already declared; declaring a name twice is not supported"],
    ["x := 2", "Line 3: 'x' is not declared; declare it with = before using :="],
    ["close = 2", "Line 3: cannot redefine the built-in 'close'"],
    ["strategy.position_size := 2", "Line 3: cannot assign to 'strategy.position_size'"],
    ["x = ta.macd(close, 12, 26, 9)", "Line 3: ta.macd returns 3 values; write [a, b, c] = ta.macd(...)"],
    ["[a, b] = ta.macd(close, 12, 26, 9)", "Line 3: ta.macd returns 3 values, not 2"],
    ["[a, b] = ta.sma(close, 3)", "Line 3: only ta.macd and ta.bb can be assigned to a tuple"],
    ["x = ta.sma(close, bar_index)", "Line 3: the length of ta.sma must be a constant (a number or an input)"],
    ["x = ta.sma(close)", "Line 3: ta.sma needs the 'length' argument"],
    ["x = ta.sma(close, 3, 4)", "Line 3: ta.sma takes at most 2 arguments"],
    ["x = math.pow(2)", "Line 3: math.pow takes 2 arguments"],
    ["x = math.abs(x=2)", "Line 3: named arguments of math.abs are not supported"],
    ["x = ta.sma(length=3, close)", "Line 3: a positional argument cannot follow a named one"],
    ['strategy.entry("L", strategy.long, stop=close)', "Line 3: argument 'stop' of strategy.entry is not supported"],
    ['strategy.entry("L", strategy.long, when=close > 1)', "Line 3: argument 'when' of strategy.entry is not supported"],
    ['strategy.close("L", qty_percent=50)', "Line 3: argument 'qty_percent' of strategy.close is not supported"],
    ['strategy.exit("x", "L", trail_points=5)', "Line 3: argument 'trail_points' of strategy.exit is not supported"],
    ['strategy.exit("x", "L")', "Line 3: strategy.exit needs a stop or a limit price"],
    ['strategy.order("L", strategy.long)', "Line 3: strategy.order() is not supported"],
    ["var c = 0\nc := c + 1\nx = (c * 2)[1]", "Line 5: the history operator [] on an expression that depends on a reassigned variable or the position is not supported; assign it to a variable first"],
  ])("%s", (body, message) => {
    expect(error(body)).toBe(message);
  });

  it("reports run-time errors with the line too", () => {
    const run = (body: string) => () => value(closes(1, 2, 3), body);
    expect(run("x = close[-1]")).toThrow("Line 3: a history offset cannot be negative");
    expect(run('x = close + "a"')).toThrow("Line 3: expected a number but found a string");
    expect(run("n = input.float(2.5)\nx = ta.sma(close, n)")).toThrow("Line 4: the length of ta.sma must be a whole number of at least 1");
    expect(run("x = ta.sma(close > 2 ? na : close, 2)")).toThrow("Line 3: ta.sma: the source has na values after its first value, which is not supported");
    expect(run('strategy.entry("L", "up")')).toThrow("Line 3: the direction of strategy.entry must be strategy.long or strategy.short");
  });
});

describe("expressions", () => {
  const one = (body: string) => value(closes(10), body)[0];

  it("follows arithmetic precedence and integer division", () => {
    expect(one("x = 2 + 3 * 4 - 6 / 3")).toBe(12);
    expect(one("x = (2 + 3) * -4")).toBe(-20);
    expect(one("x = 7 / 2")).toBe(3);
    expect(one("x = -7 / 2")).toBe(-3);
    expect(one("x = 7 / 2.0")).toBe(3.5);
    expect(one("x = 7 % 4")).toBe(3);
    expect(one("n = input.int(7)\nx = n / 2")).toBe(3);
    expect(one("x = close / 4")).toBe(2.5);
    expect(one("x = 1e2 + .5")).toBe(100.5);
  });

  it("compares and combines conditions", () => {
    expect(one("x = 1 < 2 and 2 <= 2 and 3 > 2 and 3 >= 3 and 1 == 1 and 1 != 2")).toBe(true);
    expect(one("x = 1 > 2 or not (1 > 2)")).toBe(true);
    expect(one("x = not true or false")).toBe(false);
    expect(one("x = 1 + 1 == 2 and 2 * 2 > 3")).toBe(true);
    expect(one('x = "a" + "b" == "ab"')).toBe(true);
  });

  it("evaluates the ternary operator, right-associative", () => {
    expect(one("x = close > 5 ? 1 : 2")).toBe(1);
    expect(one("x = close > 50 ? 1 : close > 20 ? 2 : 3")).toBe(3);
  });

  it("propagates na and tests it with na() and nz()", () => {
    expect(one("x = na + 1")).toBeNaN();
    expect(one("x = na > 1 or na == na or na != 1")).toBe(false);
    expect(one("x = na(close[1])")).toBe(true);
    expect(one("x = na(close)")).toBe(false);
    expect(one("x = nz(close[1]) + nz(close[1], 5)")).toBe(5);
  });

  it("supports math functions", () => {
    expect(one("x = math.abs(-3) + math.max(1, 5, 2) + math.min(4, 2) + math.floor(2.7) + math.ceil(2.1)")).toBe(15);
    expect(one("x = math.sqrt(16) + math.pow(2, 3) + math.sign(-9) + math.avg(2, 4)")).toBe(14);
    expect(one("x = math.round(2.5) + math.round(-2.5) + math.round(2.345, 2)")).toBeCloseTo(2.35);
    expect(one("x = math.exp(math.log(3))")).toBeCloseTo(3);
    expect(one("x = math.round(7.2) / 2")).toBe(3);
    expect(one("x = int(7.9) / 2 + float(1) / 2")).toBe(3.5);
  });

  it("joins wrapped lines and ignores comments", () => {
    expect(one("x = math.max(1, // first\n     2,\n     3)")).toBe(3);
    expect(one("x = 1 +\n  2 // wrapped\n// a comment line\n")).toBe(3);
  });
});

describe("built-in series", () => {
  const candles = [bar(60, 1, 4, 0.5, 2, 10), bar(120, 2, 6, 1, 5, 20)];

  it("reads the bar's fields", () => {
    expect(value(candles, "x = open + high * 10 + low * 100 + close * 1000")).toEqual([2091, 5162]);
    expect(value(candles, "x = volume")).toEqual([10, 20]);
    expect(value(candles, "x = time")).toEqual([60_000, 120_000]);
    expect(value(candles, "x = bar_index")).toEqual([0, 1]);
    expect(value(candles, "x = hl2 + hlc3 + ohlc4")).toEqual([2.25 + 6.5 / 3 + 7.5 / 4, 3.5 + 4 + 3.5]);
  });
});

describe("variables", () => {
  const candles = closes(1, 2, 3, 4);

  it("recomputes plain variables on every bar and keeps var across bars", () => {
    expect(value(candles, "x = close * 2")).toEqual([2, 4, 6, 8]);
    expect(value(candles, "var x = 0\nx := x + 1")).toEqual([1, 2, 3, 4]);
    expect(value(candles, "x = 0\nx := x + 1")).toEqual([1, 1, 1, 1]);
    expect(value(candles, "var float x = na\nx := nz(x) + close")).toEqual([1, 3, 6, 10]);
  });

  it("supports compound assignment and typed declarations", () => {
    expect(value(candles, "var x = 10\nx += 2\nx -= 1\nx *= 2\nx /= 2\nx %= 7")).toEqual([4, 5, 6, 0]);
    expect(value(candles, "float y = 7\nx = y / 2")).toEqual([3.5, 3.5, 3.5, 3.5]);
    expect(value(candles, "int y = 7\nx = y / 2")).toEqual([3, 3, 3, 3]);
  });
});

describe("if blocks", () => {
  const candles = closes(1, 5, 9, 5);

  it("runs then, else if and else branches", () => {
    const body = "var x = 0\nif close > 8\n    x := 3\nelse if close > 4\n    x := 2\nelse\n    x := 1";
    expect(value(candles, body)).toEqual([1, 2, 3, 2]);
  });

  it("nests blocks and leaves variables alone when no branch runs", () => {
    const body = "var x = 0\nif close > 4\n    if close > 8\n        x := x + 10\n    x := x + 1\nx := x + 100";
    expect(value(candles, body)).toEqual([100, 201, 312, 413]);
  });

  it("accepts tab indentation", () => {
    expect(value(candles, "var x = 0\nif close > 4\n\tx := x + 1")).toEqual([0, 1, 2, 3]);
  });
});

describe("history operator", () => {
  const candles = closes(1, 2, 4, 8);

  it("reads earlier bars of series, expressions and variables", () => {
    same(value(candles, "x = close[1]"), [NaN, 1, 2, 4]);
    same(value(candles, "x = (close - open[1])[1]"), [NaN, NaN, 1, 2]);
    same(value(candles, "y = close * 2\nx = y[2]"), [NaN, NaN, 2, 4]);
    same(value(candles, "x = close[1][1]"), [NaN, NaN, 1, 2]);
    expect(value(candles, "x = close[0]")).toEqual([1, 2, 4, 8]);
  });

  it("reads earlier values of reassigned variables and the position", () => {
    same(value(candles, "var c = 0\nc := c + close\nx = c[1]"), [NaN, 1, 3, 7]);
    same(value(candles, 'if bar_index == 0\n    strategy.entry("L", strategy.long)\nx = strategy.position_size[1]'), [NaN, 0, 1, 1]);
  });

  it("accepts a series offset", () => {
    same(value(candles, "x = close[bar_index]"), [1, 1, 1, 1]);
    same(value(candles, "var n = 0\nn := n + 1\nx = close[n]"), [NaN, NaN, NaN, NaN]);
  });
});

describe("ta functions", () => {
  const c = BARS.map((x) => x.c);

  it("matches the app's indicator maths", () => {
    same(value(BARS, "x = ta.sma(close, 10)"), sma(c, 10));
    same(value(BARS, "x = ta.ema(close, 10)"), ema(c, 10));
    same(value(BARS, "x = ta.rsi(close, 14)"), rsi(c, 14));
    same(value(BARS, "x = ta.atr(14)"), atr(BARS, 14));
    same(value(BARS, "x = ta.sma(source=open, length=3)"), sma(BARS.map((b) => b.o), 3));
  });

  it("returns the MACD and Bollinger tuples", () => {
    const m = macd(BARS, 12, 26, 9);
    const nan = (s: (number | null)[]) => s.map((v) => v ?? NaN);
    const near = (a: readonly (number | boolean | string)[], b: number[]) => a.forEach((v, i) => (Number.isNaN(b[i]) ? expect(v).toBeNaN() : expect(v).toBeCloseTo(b[i], 9)));
    const body = "[x, s, h] = ta.macd(close, 12, 26, 9)";
    near(value(BARS, body, "x"), nan(m.line));
    near(value(BARS, body, "s"), nan(m.signal));
    near(value(BARS, body, "h"), nan(m.hist));
    const b = bollinger(c, 20, 2);
    const bands = "[mid, up, lo] = ta.bb(close, 20, 2.0)\n[_, top, _] = ta.bb(close, 20, 2.0)";
    same(value(BARS, bands, "mid"), b.mid);
    same(value(BARS, bands, "up"), b.upper);
    same(value(BARS, bands, "lo"), b.lower);
    same(value(BARS, bands, "top"), b.upper);
  });

  it("finds the highest and lowest values", () => {
    const candles = [bar(0, 1, 3, 1, 2), bar(1, 2, 5, 2, 4), bar(2, 4, 4, 0, 1), bar(3, 1, 2, 1, 2)];
    same(value(candles, "x = ta.highest(close, 2)"), [NaN, 4, 4, 2]);
    same(value(candles, "x = ta.lowest(close, 3)"), [NaN, NaN, 1, 1]);
    same(value(candles, "x = ta.highest(2)"), [NaN, 5, 5, 4]);
    same(value(candles, "x = ta.lowest(2)"), [NaN, 1, 0, 0]);
  });

  it("detects crossovers and crossunders", () => {
    const candles = closes(1, 3, 3, 1, 2, 5);
    expect(value(candles, "x = ta.crossover(close, 2)")).toEqual([false, true, false, false, false, true]);
    expect(value(candles, "x = ta.crossunder(close, 2)")).toEqual([false, false, false, true, false, false]);
    expect(value(candles, "x = ta.crossover(close, 2.0)[1]")).toEqual([NaN, false, true, false, false, false]);
  });

  it("chains through a series that starts with na", () => {
    const r = rsi(c, 5);
    same(value(BARS, "x = ta.sma(ta.rsi(close, 5), 3)"), [...r.slice(0, 5), ...sma(r.slice(5), 3)]);
  });

  it("gives the same result on a reassigned source or inside a block", () => {
    same(value(BARS, "var s = 0.0\ns := close\nx = ta.ema(s, 5)"), ema(c, 5));
    same(value(BARS, "var x = 0.0\nif true\n    x := ta.sma(close, 4)"), sma(c, 4));
    same(value(BARS, "var s = 0.0\ns := close\n[m, x, h] = ta.macd(s, 3, 6, 4)"), value(BARS, "[m, x, h] = ta.macd(close, 3, 6, 4)") as number[]);
  });
});

describe("inputs", () => {
  const src = script('len = input.int(3, "Length", minval=1)\nmult = input.float(defval=1.5, title="Mult")\non = input.bool(true)\nsrc = input.source(open, "Source")\nplain = input(2)\nneg = input.int(-4)\nx = on ? src * mult + len + plain + neg : 0');

  it("uses the default values", () => {
    expect(pineValues([bar(0, 10, 12, 9, 11)], src, "x")).toEqual([16]);
  });

  it("lists numeric inputs as sweep parameters", () => {
    expect(pineParameters(src)).toEqual([
      { id: "input:len", label: "Length", value: 3 },
      { id: "input:mult", label: "Mult", value: 1.5 },
      { id: "input:plain", label: "plain", value: 2 },
    ]);
    expect(pineParameters("not a script")).toEqual([]);
  });

  it("rewrites an input's default in the script", () => {
    const next = withInput(withInput(src, "input:len", 12), "input:mult", 2.25);
    expect(next).toContain('input.int(12, "Length", minval=1)');
    expect(next).toContain("input.float(defval=2.25,");
    expect(pineValues([bar(0, 10, 12, 9, 11)], next, "x")).toEqual([32.5]);
    expect(withInput(src, "input:missing", 1)).toBe(src);
  });
});

describe("orders", () => {
  const on = (n: number, call: string) => `if bar_index == ${n}\n    ${call}`;
  const long = 'strategy.entry("L", strategy.long)';
  const short = 'strategy.entry("S", strategy.short)';
  const trades = (candles: Candle[], body: string) => runPine(candles, script(body)).trades;

  it("fills entries and closes at the next bar's open", () => {
    const candles = [flat(0, 10), bar(1, 11, 12, 10, 12), bar(2, 13, 14, 12, 14), bar(3, 15, 15, 9, 9), bar(4, 8, 9, 7, 8)];
    expect(trades(candles, `${on(1, long)}\n${on(3, 'strategy.close("L", comment="out")')}`)).toEqual([{ entry_time: 2, entry_price: 13, exit_time: 4, exit_price: 8, return_pct: (8 / 13 - 1) * 100, reason: "signal" }]);
  });

  it("ignores an order on the last bar and closes an open position at the last close", () => {
    expect(trades([flat(0, 10), flat(1, 20)], on(1, long))).toEqual([]);
    expect(trades([flat(0, 10), flat(1, 11), flat(2, 12)], on(0, long))).toEqual([{ entry_time: 1, entry_price: 11, exit_time: 2, exit_price: 12, return_pct: (12 / 11 - 1) * 100, reason: "end" }]);
  });

  it("closes only the named entry, and close_all closes any", () => {
    const candles = closes(10, 11, 12, 13, 14, 15);
    expect(trades(candles, `${on(0, long)}\n${on(2, 'strategy.close("other")')}`)).toMatchObject([{ exit_time: 5, reason: "end" }]);
    expect(trades(candles, `${on(0, long)}\n${on(2, "strategy.close_all()")}`)).toMatchObject([{ entry_time: 1, exit_time: 3, exit_price: 13, reason: "signal" }]);
  });

  it("does not pyramid a second entry in the same direction", () => {
    const candles = closes(10, 11, 12, 13);
    expect(trades(candles, `${on(0, long)}\n${on(1, 'strategy.entry("L2", strategy.long, qty=5)')}`)).toMatchObject([{ entry_time: 1, entry_price: 11, exit_time: 3, reason: "end" }]);
  });

  it("stops out and takes profit inside the bar, stop first", () => {
    const exit = 'strategy.exit("x", "L", stop=95, limit=110)';
    const open = [flat(0, 100), flat(1, 100)];
    expect(trades([...open, bar(2, 100, 103, 94, 100), flat(3, 100)], `${on(0, long)}\n${exit}`)).toMatchObject([{ exit_time: 2, exit_price: 95, reason: "stop" }]);
    expect(trades([...open, bar(2, 100, 111, 99, 100)], `${on(0, long)}\n${exit}`)).toMatchObject([{ exit_time: 2, exit_price: 110, reason: "target" }]);
    expect(trades([...open, bar(2, 100, 120, 80, 100)], `${on(0, long)}\n${exit}`)).toMatchObject([{ exit_price: 95, reason: "stop" }]);
    expect(trades([...open, bar(2, 90, 91, 88, 90)], `${on(0, long)}\n${exit}`)).toMatchObject([{ exit_price: 90, reason: "stop" }]);
    expect(trades([...open, bar(2, 120, 121, 119, 120)], `${on(0, long)}\n${exit}`)).toMatchObject([{ exit_price: 120, reason: "target" }]);
  });

  it("arms an exit placed with the entry on the entry bar itself", () => {
    const candles = [flat(0, 100), bar(1, 100, 101, 90, 100), flat(2, 100)];
    expect(trades(candles, `if bar_index == 0\n    ${long}\n    strategy.exit("x", "L", stop=95)`)).toMatchObject([{ entry_time: 1, exit_time: 1, exit_price: 95, reason: "stop" }]);
  });

  it("ignores an exit with no matching position or pending entry", () => {
    const candles = [flat(0, 100), flat(1, 100), bar(2, 100, 100, 50, 100), flat(3, 100)];
    expect(trades(candles, `${on(0, 'strategy.exit("x", "L", stop=95)')}\n${on(1, long)}`)).toMatchObject([{ entry_time: 2, exit_time: 3, reason: "end" }]);
    expect(trades(candles, `${on(0, long)}\n${on(1, 'strategy.exit("x", "other", stop=95)')}`)).toMatchObject([{ entry_time: 1, exit_time: 3, reason: "end" }]);
  });

  it("mirrors stops and limits for shorts", () => {
    const exit = 'strategy.exit("x", from_entry="S", stop=105, limit=90)';
    const open = [flat(0, 100), flat(1, 100)];
    const stop = runPine([...open, bar(2, 100, 106, 99, 100)], script(`${on(0, short)}\n${exit}`));
    expect(stop.side).toBe("short");
    expect(stop.trades).toEqual([{ entry_time: 1, entry_price: 100, exit_time: 2, exit_price: 105, return_pct: (1 - 105 / 100) * 100, reason: "stop" }]);
    expect(trades([...open, bar(2, 100, 101, 89, 100)], `${on(0, short)}\n${exit}`)).toMatchObject([{ exit_price: 90, reason: "target" }]);
    expect(markers(stop)).toEqual([{ t: 1, side: "sell", price: 100 }, { t: 2, side: "buy", price: 105 }]);
  });

  it("reverses on an opposite entry and labels each trade's side", () => {
    const r = runPine(closes(10, 11, 12, 13, 14), script(`${on(0, long)}\n${on(2, short)}`));
    expect(r.side).toBe("long");
    expect(r.trades).toEqual([
      { entry_time: 1, entry_price: 11, exit_time: 3, exit_price: 13, return_pct: (13 / 11 - 1) * 100, reason: "signal", side: "long" },
      { entry_time: 3, entry_price: 13, exit_time: 4, exit_price: 14, return_pct: (1 - 14 / 13) * 100, reason: "end", side: "short" },
    ]);
    expect(markers(r).map((m) => m.side)).toEqual(["buy", "sell", "sell", "buy"]);
    expect(r.total_return).toBeCloseTo(((13 / 11) * (2 - 14 / 13) - 1) * 100);
  });

  it("exposes the position size and average price", () => {
    const candles = closes(10, 11, 12, 13, 14);
    const body = `${on(0, short)}\n${on(2, "strategy.close_all()")}\nx = strategy.position_size\np = strategy.position_avg_price`;
    expect(value(candles, body)).toEqual([0, -1, -1, 0, 0]);
    same(value(candles, body, "p"), [NaN, 11, 11, NaN, NaN]);
  });

  it("parses and ignores drawing and alert calls", () => {
    const body = `p = plot(ta.sma(close, 2), "avg", color=color.new(color.red, 50), linewidth=2)\nplotshape(close > open, style=shape.triangleup, location=location.belowbar)\nbgcolor(close > open ? color.green : na)\nfill(p, p)\nhline(50)\nalertcondition(close > open, "up")\nif close > 11\n    alert("hi", alert.freq_once_per_bar)\n    label.new(bar_index, high, "x")\n${on(0, long)}`;
    expect(trades(closes(10, 11, 12), body)).toMatchObject([{ entry_time: 1, entry_price: 11, reason: "end" }]);
  });
});

describe("end to end", () => {
  const cross = `//@version=5
strategy("SMA cross", overlay=true, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
fastLen = input.int(5, "Fast length", minval=1)
slowLen = input.int(15, "Slow length", minval=1)
fast = ta.sma(close, fastLen)
slow = ta.sma(close, slowLen)
plot(fast, color=color.orange)
plot(slow, color=color.blue)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("Long")
`;
  const dip = `//@version=6
strategy("RSI dip")
length = input.int(5, "RSI length")
stopPct = input.float(5.0, "Stop %")
r = ta.rsi(close, length)
if r < 30
    strategy.entry("L", strategy.long)
if r > 60
    strategy.close("L")
strategy.exit("stop", "L", stop=strategy.position_avg_price * (1 - stopPct / 100))
`;

  it("runs an SMA crossover and matches the rule-based backtest", () => {
    const r = runPine(BARS, cross);
    expect(r).toEqual(backtest(BARS, { entry: "crosses_above(sma(5), sma(15))", exit: "crosses_below(sma(5), sma(15))", stop_pct: null, target_pct: null }));
    expect(r.trades.map((t) => [t.entry_time / 86_400, t.entry_price, t.exit_time / 86_400, t.exit_price, t.reason])).toEqual([
      [45, 111.43, 63, 124.43, "signal"],
      [83, 106.59, 101, 118.98, "signal"],
      [120, 105.12, 139, 123.03, "signal"],
      [158, 108.42, 159, 113.46, "end"],
    ]);
    expect(r.side).toBe("long");
    expect(r.count).toBe(4);
    expect(r.total_return).toBeCloseTo(52.665014, 6);
    expect(r.win_rate).toBe(100);
    expect(r.avg_trade).toBeCloseTo(11.244189, 6);
    expect(r.max_drawdown).toBeCloseTo(8.39166, 6);
    expect(r.buy_hold).toBeCloseTo(13.131917, 6);
    expect(r.profit_factor).toBe(Infinity);
    expect(r.sharpe).toBeCloseTo(5.090897, 6);
    expect(r.curve).toHaveLength(BARS.length);
  });

  it("runs an RSI strategy with a stop and matches the rule-based backtest", () => {
    const r = runPine(BARS, dip);
    expect(r.trades.some((t) => t.reason === "stop")).toBe(true);
    expect(r.trades.every((t) => t.entry_time !== t.exit_time)).toBe(true);
    expect(r).toEqual(backtest(BARS, { entry: "rsi(5) < 30", exit: "rsi(5) > 60", stop_pct: 5, target_pct: null }));
    expect(r.trades.slice(0, 4).map((t) => [t.entry_time / 86_400, t.entry_price, t.exit_time / 86_400, +t.exit_price.toFixed(4), t.reason])).toEqual([
      [25, 125.15, 27, 118.8925, "stop"],
      [28, 119.03, 29, 113.0785, "stop"],
      [30, 111.57, 34, 105.9915, "stop"],
      [35, 106.1, 43, 106.77, "signal"],
    ]);
    expect(r.trades.map((t) => t.reason).join()).toBe("stop,stop,stop,signal,stop,stop,stop,signal,stop,stop,stop,signal,stop,stop,stop,signal");
    expect(r.count).toBe(16);
    expect(r.total_return).toBeCloseTo(-41.460506, 6);
    expect(r.win_rate).toBe(18.75);
    expect(r.avg_trade).toBeCloseTo(-3.240129, 6);
    expect(r.max_drawdown).toBeCloseTo(43.897108, 6);
    expect(r.profit_factor).toBeCloseTo(0.140165, 6);
    expect(r.sharpe).toBeCloseTo(-6.294543, 6);
  });

  it("sweeps inputs like the rule-based sweep", () => {
    expect(pineParameters(cross).map((p) => p.id)).toEqual(["input:fastLen", "input:slowLen"]);
    const swept = withInput(withInput(cross, "input:fastLen", 3), "input:slowLen", 10);
    const rules = { entry: "crosses_above(sma(3), sma(10))", exit: "crosses_below(sma(3), sma(10))", stop_pct: null, target_pct: null };
    expect(toRow(runPine(BARS, swept), [3, 10])).toEqual(toRow(backtest(BARS, rules), [3, 10]));
  });
});

describe("indicator scripts", () => {
  const ind = (body: string, head = 'indicator("Osc")') => `//@version=6\n${head}\n${body}\n`;

  it("collects plots and hlines, with titles, colors and style", () => {
    const out = runIndicator(closes(1, 2, 4, 7), ind('plot(ta.sma(close, 2), "Avg", color=color.new(color.red, 50))\nplot(ta.change(close), style=plot.style_histogram)\nhline(3, "Mid", color=#112233)'));
    expect(out.title).toBe("Osc");
    expect(out.overlay).toBe(false);
    expect(out.plots).toEqual([
      { title: "Avg", color: "#F236457f", bars: false, values: [null, 1.5, 3, 5.5] },
      { title: "", color: null, bars: true, values: [null, 1, 2, 3] },
    ]);
    expect(out.lines).toEqual([{ price: 3, color: "#112233" }]);
  });

  it("reads overlay and runs a plot assigned to a variable", () => {
    const out = runIndicator(closes(5, 6), ind("p = plot(close)\nfill(p, p)", 'indicator("Over", overlay=true)'));
    expect(out.overlay).toBe(true);
    expect(out.plots[0].values).toEqual([5, 6]);
  });

  it("matches the study math for rma, wma, stdev, roc and stoch", () => {
    const x = BARS.map((c) => c.c);
    const out = runIndicator(BARS, ind("plot(ta.wma(close, 3))\nplot(ta.stdev(close, 3))\nplot(ta.roc(close, 2))\nplot(ta.stoch(close, high, low, 5))\nplot(ta.rma(close, 3))"));
    const [w, sd, roc, st, r] = out.plots.map((p) => p.values[20]!);
    expect(w).toBeCloseTo((x[18] + 2 * x[19] + 3 * x[20]) / 6);
    const m = (x[18] + x[19] + x[20]) / 3;
    expect(sd).toBeCloseTo(Math.sqrt(((x[18] - m) ** 2 + (x[19] - m) ** 2 + (x[20] - m) ** 2) / 3));
    expect(roc).toBeCloseTo((100 * (x[20] - x[18])) / x[18]);
    const win = BARS.slice(16, 21);
    const lo = Math.min(...win.map((c) => c.l));
    expect(st).toBeCloseTo((100 * (x[20] - lo)) / (Math.max(...win.map((c) => c.h)) - lo));
    let want = m;
    for (let i = 3; i <= 20; i++) want = i === 3 ? ((x[0] + x[1] + x[2]) / 3 * 2 + x[3]) / 3 : (want * 2 + x[i]) / 3;
    expect(r).toBeCloseTo(want);
  });

  it("keeps strategies and indicators apart", () => {
    expect(checkPine(ind("plot(close)"), "indicator")).toBeNull();
    expect(checkPine(ind("plot(close)"))).toMatch(/cannot be backtested/);
    expect(checkPine(script("plot(close)"), "indicator")).toMatch(/Backtest panel/);
    expect(checkPine(ind("plot(nope)"), "indicator")).toMatch(/'nope' is not defined/);
    expect(error("plot(nope)")).toBeNull();
  });
});
