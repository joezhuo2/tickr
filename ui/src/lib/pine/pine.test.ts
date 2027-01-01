import { describe, expect, it } from "vitest";
import { backtest, markers, toRow } from "../backtest/backtest";
import { checkPine, pineInputs, pineKind, pineParameters, pineValues, runIndicator, runPine, withInput, type PineContext } from "./pine";
import { atr, bollinger, ema, rsi, sma } from "../options/strategy";
import { macd } from "../studies/studies";
import type { Candle } from "../types";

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

  it("accepts the fill options of strategy() and rejects unknown ones", () => {
    expect(checkPine('//@version=5\nstrategy("t", pyramiding=3, process_orders_on_close=true, commission_type=strategy.commission.percent, commission_value=0.1, slippage=2, initial_capital=5000, margin_long=100, calc_on_order_fills=false)')).toBeNull();
    expect(checkPine('//@version=5\nstrategy("t", fill_mode=1)')).toBe("Line 2: argument 'fill_mode' of strategy is not supported");
    expect(checkPine('//@version=5\nstrategy("t")\nif close > 1\n    strategy("u")')).toBe("Line 4: strategy() must be declared once, at the top level");
  });
});

describe("unsupported constructs name the line and the construct", () => {
  it.each([
    ["x = [1, 2]", "Line 3: a tuple can only be assigned to several names, as in [a, b] = ..."],
    ["x = close\ny = ta.nope(close, 5)", "Line 4: ta.nope() is not supported"],
    ["x = request.financial(syminfo.tickerid, \"EPS\", \"FQ\")", "Line 3: request.financial() is not supported"],
    ["x = request.dividends(syminfo.tickerid)", "Line 3: request.dividends() is not supported"],
    ["x = ticker.heikinashi(syminfo.tickerid)", "Line 3: ticker.heikinashi() is not supported"],
    ["import user/lib/1 as lib", "Line 3: the library 'lib' was not found; save a script that declares library(\"lib\") in tickr"],
    ["export 1", "Line 3: expected a declaration after 'export'"],
    ["enum Kind\n    a\n    a", "Line 5: the field 'a' is already declared in Kind"],
    ["enum Kind\n    a\nx = Kind.b", "Line 5: Kind has no field 'b'"],
    ["enum Kind\n    a = 1", "Line 4: the title of the field 'a' must be a string"],
    ["if close > 1\n    enum Kind\n        a", "Line 4: enums must be declared at the top level"],
    ["m = matrix.new<float>(2, 2, 0)\nx = matrix.eigenvalues(m)", "Line 4: matrix.eigenvalues() is not supported"],
    ["matrix<float> m = matrix.new<float>(2, 2, 0)\nx = m.eigenvectors()", "Line 4: matrix.eigenvectors() is not supported"],
    ["m = map.new<string, float>()\nx = m.nope()", "Line 4: map.nope() is not supported"],
    ["k = input.enum(1)", "Line 3: the default value of input.enum must be an enum field such as Kind.a"],
    ["enum A\n    a\nenum B\n    b\nk = input.enum(A.a, options = [B.b])", "Line 7: the options of input.enum must be fields of A"],
    ["x = close.y", "Line 3: 'close.y' is not defined or not supported"],
    ["a = array.new_float(1)\nx = a.nope()", "Line 4: the method 'nope' is not supported"],
    ["if close > 1\n    f(a) => a", "Line 4: functions must be declared at the top level"],
    ["break", "Line 3: 'break' can only be used inside a loop"],
    ["if close > 1\n    plot(close)", "Line 4: plot() cannot be called inside a function or a local block"],
    ["var t = 0\nf() =>\n    t := 1\n    t", "Line 5: cannot change the global variable 't' inside a function"],
    ["f(a) => a\nx = f(1, 2)", "Line 4: f takes at most 1 arguments"],
    ["f(a) => a\nx = f()", "Line 4: f needs the 'a' argument"],
    ["f() => [1, 2]\nx = f()", "Line 4: f returns 2 values; write [a, b] = f(...)"],
    ["x = input.int(close)", "Line 3: the default value of input.int must be a constant"],
    ["x = input.source(5)", "Line 3: the default value of input.source must be a price series such as close"],
    ["if close > 1\n    x = input.int(5)", "Line 4: input.int() must be called at the top level of the script"],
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
    ["[a, b] = ta.sma(close, 3)", "Line 3: ta.sma returns 1 value, not 2"],
    ["x = ta.sma(close)", "Line 3: ta.sma needs the 'length' argument"],
    ["x = ta.sma(close, 3, 4)", "Line 3: ta.sma takes at most 2 arguments"],
    ["x = math.pow(2)", "Line 3: math.pow takes 2 arguments"],
    ["x = math.abs(x=2)", "Line 3: named arguments of math.abs are not supported"],
    ["x = ta.sma(length=3, close)", "Line 3: a positional argument cannot follow a named one"],
    ['strategy.entry("L", strategy.long, when=close > 1)', "Line 3: argument 'when' of strategy.entry is not supported"],
    ['strategy.exit("x", "L")', "Line 3: strategy.exit needs a stop, limit, profit, loss or trailing stop argument"],
    ['x = strategy.closedtrades.nope(0)', "Line 3: strategy.closedtrades.nope() is not supported"],
  ])("%s", (body, message) => {
    expect(error(body)).toBe(message);
  });

  it("reports run-time errors with the line too", () => {
    const run = (body: string) => () => value(closes(1, 2, 3), body);
    expect(run("x = close[-1]")).toThrow("Line 3: a history offset cannot be negative");
    expect(run('x = close + "a"')).toThrow("Line 3: expected a number but found a string");
    expect(run("n = input.float(2.5)\nx = ta.sma(close, n)")).toThrow("Line 4: the length of ta.sma must be a whole number of at least 1");
    expect(run("a = array.new_float(2)\nx = array.get(a, 5)")).toThrow("Line 4: array.get: index 5 is out of bounds (size 2)");
    expect(run("a = array.new_float(0)\nx = array.pop(a)")).toThrow("Line 4: array.pop: the array is empty");
    expect(run("x = 0\nwhile true\n    x += 1")).toThrow("Line 4: the loop ran more than 1,000,000 times on one bar");
    expect(run('x = str.format_time(time, "HH:mm", "Mars/Olympus")')).toThrow("Line 3: unknown time zone 'Mars/Olympus'");
    expect(run('x = time(timeframe.period, "9:30-10")')).toThrow("Line 3: '9:30-10' is not a valid session");
    expect(run('runtime.error("stop here")')).toThrow("Line 3: stop here");
    expect(run("x = (close).y")).toThrow("Line 3: a number has no field 'y'");
    const sec = (body: string, ctx: PineContext = { symbol: "AAPL", interval: "1d" }) => () => runPine(closes(1, 2, 3), script(body), {}, ctx);
    expect(sec('x = request.security("MSFT", "D", close)')).toThrow("Line 3: request.security has no candles for 'MSFT' on the 1D timeframe; tickr could not load that symbol");
    expect(sec('x = request.security(syminfo.tickerid, "60", close)')).toThrow("Line 3: request.security on a lower timeframe ('60') than the chart is not supported");
    expect(sec('x = request.security(syminfo.tickerid, "nope", close)')).toThrow("Line 3: 'nope' is not a valid timeframe");
    expect(sec('x = request.security_lower_tf(syminfo.tickerid, "W", close)')).toThrow("Line 3: request.security_lower_tf only supports the chart's own timeframe");
    expect(run('strategy.entry("L", "up")')).toThrow("Line 3: the direction of strategy.entry must be strategy.long or strategy.short");
  });
});

describe("expressions", () => {
  const one = (body: string) => value(closes(10), body)[0];

  it("divides integers fractionally in version 6 unless cast with int()", () => {
    const v6 = (body: string) => pineValues(closes(10), `//@version=6\nstrategy("t")\n${body}\n`, "x")[0];
    expect(v6("x = 7 / 2")).toBe(3.5);
    expect(v6("x = int(7 / 2)")).toBe(3);
    expect(v6("m = 605\nx = int(m / 60) * 100 + m % 60")).toBe(1005);
  });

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

  it("takes several statements on one line, separated by commas", () => {
    expect(one("a = 1, b = 2\nx = a * 10 + b")).toBe(12);
    expect(one("int a = 1, float b = 2.5, var c = 3\na += 1, b := 4\nx = a + b + c")).toBe(9);
    expect(one("[p, q] = [1, 2], r = math.max(3, 4), x = p + q + r")).toBe(7);
    expect(one("f(v) => w = v * 2, w + 1\nx = f(3)")).toBe(7);
    expect(one("a = 0, b = 0\nif close > 0\n    a := 1, b := 2\nx = a + b")).toBe(3);
    expect(one("a = 0, b = 0\nswitch\n    close > 0 => a := 1, b := 2\n    => a := 9\nx = a + b")).toBe(3);
    expect(one("s = 0\nfor i = 1 to 5\n    if i == 3\n        s += 10, break\nx = s")).toBe(10);
    expect(one("a = array.from(1, 2, 3), x = array.sum(a) + math.max(\n     1,\n     2)")).toBe(8);
  });

  it("still rejects a stray comma", () => {
    const at = (body: string) => checkPine(`//@version=5\nstrategy("t")\n${body}`);
    expect(at("a = 1,")).toMatch(/^Line 3: /);
    expect(at("a = 1,, b = 2")).toMatch(/^Line 3: /);
    expect(at("type P\n    int a, int b")).toBe("Line 4: unexpected ','");
  });

  it("supports math functions", () => {
    expect(one("x = math.abs(-3) + math.max(1, 5, 2) + math.min(4, 2) + math.floor(2.7) + math.ceil(2.1)")).toBe(15);
    expect(one("x = math.sqrt(16) + math.pow(2, 3) + math.sign(-9) + math.avg(2, 4)")).toBe(14);
    expect(one("x = math.round(2.5) + math.round(-2.5) + math.round(2.345, 2)")).toBeCloseTo(3.35);
    expect(one("x = math.round(-2.5)")).toBe(-2);
    expect(one("x = math.round(-2.51)")).toBe(-3);
    expect(one("x = math.round(-1.25, 1)")).toBe(-1.2);
    expect(one("x = math.round(1.25, 1)")).toBe(1.3);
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
    expect(backtest(BARS, { entry: "crosses_above(sma(5), sma(15))", exit: "crosses_below(sma(5), sma(15))", stop_pct: null, target_pct: null })).toMatchObject(r);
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
    expect(backtest(BARS, { entry: "rsi(5) < 30", exit: "rsi(5) > 60", stop_pct: 5, target_pct: null })).toMatchObject(r);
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
      { title: "Avg", color: "#F236457f", bars: false, values: [null, 1.5, 3, 5.5], style: "line", linewidth: 1, histbase: 0 },
      { title: "", color: null, bars: true, values: [null, 1, 2, 3], style: "histogram", linewidth: 1, histbase: 0 },
    ]);
    expect(out.lines).toEqual([{ price: 3, color: "#112233", title: "Mid", style: "solid" }]);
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
    expect(checkPine(script("plot(close)"), "indicator")).toBeNull();
    expect(checkPine(ind('strategy.entry("L", strategy.long)'), "indicator")).toBe("Line 3: strategy.entry() can only be used in a strategy() script");
    expect(checkPine(ind("plot(nope)"), "indicator")).toMatch(/'nope' is not defined/);
    expect(error("plot(nope)")).toBe("Line 3: 'nope' is not defined or not supported");
    expect(checkPine('//@version=6\nlibrary("l")', "indicator")).toBeNull();
    expect(checkPine('//@version=6\nlibrary("l")')).toBe("Line 2: library() scripts cannot be backtested; declare the script with strategy()");
    expect(pineKind(ind("plot(close)"))).toBe("indicator");
    expect(pineKind(script("plot(close)"))).toBe("strategy");
    expect(pineKind("//@version=6\nx = (")).toBeNull();
    expect(pineKind('//@version=6\nstrategy("x")\nx = (')).toBe("strategy");
  });
});

const NY5 = (date: string, off: string, f: (k: number) => [number, number, number, number]): Candle[] =>
  Array.from({ length: 78 }, (_, k) => {
    const [o, h, l, c] = f(k);
    return bar(Date.parse(`${date}T09:30:00${off}`) / 1000 + k * 300, o, h, l, c, 1000);
  });
const ind6 = (body: string, head = 'indicator("t", overlay=true)') => `//@version=6\n${head}\n${body}\n`;
const plotted = (candles: Candle[], body: string, ctx: PineContext = { interval: "5m" }, inputs = {}) => Object.fromEntries(runIndicator(candles, ind6(body), inputs, ctx).plots.map((p) => [p.title, p.values]));
const mean = (v: number[]) => v.reduce((s, y) => s + y, 0) / v.length;

describe("loops", () => {
  const one = (body: string) => value(closes(10), body)[0];

  it("runs for loops up, down, with a step, break and continue", () => {
    expect(one("x = 0\nfor i = 1 to 4\n    x += i")).toBe(10);
    expect(one("x = 0\nfor i = 0 to 10 by 3\n    x += i")).toBe(18);
    expect(one('s = ""\nfor i = 3 to 1\n    s += str.tostring(i)\nx = s')).toBe("321");
    expect(one("x = 0\nfor i = 0 to 10\n    if i == 5\n        break\n    if i % 2 == 0\n        continue\n    x += i")).toBe(4);
    expect(one("x = for i = 1 to 3\n    i * 10")).toBe(30);
  });

  it("runs while loops and for...in over arrays", () => {
    expect(one("n = 0\nwhile n * n < 50\n    n += 1\nx = n")).toBe(8);
    expect(one("a = array.from(1, 2, 3)\nx = 0\nfor v in a\n    x += v")).toBe(6);
    expect(one("a = array.from(1, 2, 3)\nx = 0\nfor [i, v] in a\n    x += i * v")).toBe(8);
  });

  it("reads history inside a loop", () => {
    same(value(closes(1, 2, 4, 8), "x = 0.0\nfor i = 0 to 2\n    x += nz(close[i])"), [1, 3, 7, 14]);
  });
});

describe("switch and block expressions", () => {
  it("matches a subject, falls back to the default arm, and works without a subject", () => {
    const pick = (m: string) => value(closes(1), `m = "${m}"\nx = switch m\n    "a" => 1\n    "b" => 2\n    => 3`)[0];
    expect(pick("b")).toBe(2);
    expect(pick("z")).toBe(3);
    expect(value(closes(1, 3, 9), "x = switch\n    close > 5 => 1\n    close > 2 => 2\n    => 3")).toEqual([3, 2, 1]);
    same(value(closes(1, 3), "x = switch\n    close > 2 => 7"), [NaN, 7]);
    expect(value(closes(1, 3), "x = switch\n    close > 2 =>\n        y = close * 2\n        y + 1\n    => 0")).toEqual([0, 7]);
  });

  it("uses if as an expression, including tuples", () => {
    expect(value(closes(1, 2, 3), "x = if close > 2\n    10\nelse if close > 1\n    20\nelse\n    30")).toEqual([30, 20, 10]);
    same(value(closes(1, 3), "x = if close > 2\n    1"), [NaN, 1]);
    expect(value(closes(1, 3), "[a, b] = if close > 2\n    [1, 2]\nelse\n    [3, 4]\nx = a * 10 + b")).toEqual([34, 12]);
  });
});

describe("user-defined functions", () => {
  const one = (body: string) => value(closes(5), body)[0];

  it("supports single-line and multi-line functions, defaults, named and typed parameters", () => {
    expect(one("f(a, b) => a * b + 1\nx = f(close, 2)")).toBe(11);
    expect(one("f(a, b = 10) => a + b\nx = f(1) + f(1, 2)")).toBe(14);
    expect(one("f(a, b = 10) => a - b\nx = f(b = 1, a = 5)")).toBe(4);
    expect(one("f(float a, int b) => a / b\nx = f(7, 2)")).toBe(3.5);
    expect(one("f(src) =>\n    lo = src - 1\n    hi = src + 1\n    [lo, hi]\n[a, b] = f(close)\nx = b - a")).toBe(2);
    expect(one("m = 3\nf(a) => a * m\nx = f(close)")).toBe(15);
    expect(one("f(x) => x + 1\nf(x, y) => x + y\nx = f(1) * 10 + f(1, 5)")).toBe(26);
    expect(one("f(a) =>\n    [a, a * 2]\n[_, d] = f(4)\nx = d")).toBe(8);
  });

  it("keeps separate series state for each call site", () => {
    const body = "f(src) => ta.ema(src, 3)\nx = f(close)\ny = f(open)";
    same(value(BARS, body, "x"), ema(BARS.map((b) => b.c), 3));
    same(value(BARS, body, "y"), ema(BARS.map((b) => b.o), 3));
    expect(value(closes(1, 1, 1), "f() =>\n    var n = 0\n    n += 1\nx = f() + 10 * f()")).toEqual([11, 22, 33]);
    same(value(closes(1, 2, 4), "f(s) => s - s[1]\nx = f(close)"), [NaN, 1, 2]);
  });
});

describe("variables and scoping", () => {
  const one = (body: string) => value(closes(5), body)[0];

  it("scopes redeclared names to their block", () => {
    expect(value(closes(1), "var r = 0\nx = 1\nif true\n    x = 5\n    r := x\nz = x + r * 10", "z")).toEqual([51]);
  });

  it("accepts typed declarations, varip and line continuation", () => {
    expect(one('float f = na\nint i = 7\nbool b = true\nstring s = "ab"\ncolor c = color.red\narray<float> a = array.new_float(2, 1.5)\nfloat[] q = array.from(1.0, 2.0)\nx = nz(f) + str.length(s) + array.sum(a) + array.size(q) + i + (b ? 1 : 0)')).toBe(15);
    expect(value(closes(1, 1, 1), "varip n = 0\nn += 1\nx = n")).toEqual([1, 2, 3]);
    expect(one("x = 1 +\n     2 +\n      3")).toBe(6);
    expect(one("x = math.max(1,\n 5,\n     2)")).toBe(5);
  });

  it("applies the history operator to any expression and handles na and strings", () => {
    same(value(closes(1, 1, 1, 1), "var c = 0\nc := c + 1\nx = (c * 2)[1]"), [NaN, 2, 4, 6]);
    same(value(closes(1, 2, 4), "x = ta.sma(close, 1)[1]"), [NaN, 1, 2]);
    expect(value(closes(1), 's = "a" + "b"\nx = s == "ab" and true == true and s != "c"')).toEqual([true]);
    expect(value(closes(1), "x = na(na + 1) and not (na > 1) and not (na == 1)")).toEqual([true]);
    expect(pineValues(closes(7), '//@version=6\nindicator("t")\nx = 7 / 2', "x")).toEqual([3.5]);
  });
});

describe("more ta functions", () => {
  const c = BARS.map((b) => b.c);

  it("accepts series lengths", () => {
    (value(BARS, "x = ta.sma(close, bar_index + 1)") as number[]).forEach((v, i) => expect(v).toBeCloseTo(mean(c.slice(0, i + 1)), 9));
    (value(BARS, "x = ta.highest(close, bar_index % 3 + 1)") as number[]).forEach((v, i) => expect(v).toBe(Math.max(...c.slice(i - (i % 3), i + 1))));
    (value(BARS, "x = ta.lowest(close, bar_index % 3 + 1)") as number[]).forEach((v, i) => expect(v).toBe(Math.min(...c.slice(i - (i % 3), i + 1))));
    const sd = value(BARS, "x = ta.stdev(close, bar_index % 4 + 2)") as number[];
    for (let i = 5; i < 60; i++) {
      const w = c.slice(i - ((i % 4) + 2) + 1, i + 1);
      const m = mean(w);
      expect(sd[i]).toBeCloseTo(Math.sqrt(mean(w.map((y) => (y - m) ** 2))), 9);
    }
    same(value(closes(1, 2, 3, 4), "x = math.sum(close, 2)"), [NaN, 3, 5, 7]);
    same(value(closes(1, 2, 3, 4), "x = math.sum(close, bar_index + 1)"), [1, 3, 6, 10]);
    const e = value(closes(1, 2, 3, 4, 5), "x = ta.ema(close, bar_index < 3 ? 2 : 3)") as number[];
    expect(e[1]).toBe(1.5);
    expect(e[2]).toBeCloseTo((2 / 3) * 3 + (1 / 3) * 1.5);
    expect(e[3]).toBeCloseTo(0.5 * 4 + 0.5 * e[2]);
  });

  it("matches direct formulas for averages, oscillators and statistics", () => {
    const o = BARS.map((b) => b.o);
    const v = BARS.map((b) => b.v);
    const calls = ["ta.vwma(close, 4)", "ta.hma(close, 9)", "ta.cci(close, 5)", "ta.wpr(5)", "ta.cmo(close, 5)", "ta.mom(close, 3)", "ta.median(close, 4)", "ta.percentrank(close, 4)", "ta.linreg(close, 5, 0)", "ta.dev(close, 4)", "ta.correlation(close, open, 5)", "ta.swma(close)", "ta.variance(close, 4, false)", "ta.range(close, 4)", "ta.percentile_nearest_rank(close, 5, 40)", "ta.percentile_linear_interpolation(close, 5, 40)", "ta.alma(close, 5, 0.85, 6)", "ta.mfi(hlc3, 4)", "ta.tsi(close, 3, 5)"];
    const out = runIndicator(BARS, `//@version=6\nindicator("x")\n${calls.map((x) => `plot(${x})`).join("\n")}`).plots.map((p) => p.values);
    const i = 40;
    const w = (s: number[], n: number, at = i) => s.slice(at - n + 1, at + 1);
    const wma = (s: number[], n: number, at: number) => w(s, n, at).reduce((t, y, k) => t + y * (k + 1), 0) / ((n * (n + 1)) / 2);
    const sum = (a: number[]) => a.reduce((t, y) => t + y, 0);
    const got = (k: number) => out[k][i]!;
    expect(got(0)).toBeCloseTo(sum(w(c, 4).map((y, k) => y * w(v, 4)[k])) / sum(w(v, 4)), 9);
    const raw = [i - 2, i - 1, i].map((j) => 2 * wma(c, 4, j) - wma(c, 9, j));
    expect(got(1)).toBeCloseTo((raw[0] + 2 * raw[1] + 3 * raw[2]) / 6, 9);
    const m5 = mean(w(c, 5));
    expect(got(2)).toBeCloseTo((c[i] - m5) / (0.015 * mean(w(c, 5).map((y) => Math.abs(y - m5)))), 9);
    const hh = Math.max(...w(BARS.map((b) => b.h), 5));
    const ll = Math.min(...w(BARS.map((b) => b.l), 5));
    expect(got(3)).toBeCloseTo((100 * (c[i] - hh)) / (hh - ll), 9);
    const mom = [4, 3, 2, 1, 0].map((k) => c[i - k] - c[i - k - 1]);
    const s1 = sum(mom.filter((y) => y >= 0));
    const s2 = -sum(mom.filter((y) => y < 0));
    expect(got(4)).toBeCloseTo((100 * (s1 - s2)) / (s1 + s2), 9);
    expect(got(5)).toBeCloseTo(c[i] - c[i - 3], 9);
    const s4 = w(c, 4).sort((a, b) => a - b);
    expect(got(6)).toBeCloseTo((s4[1] + s4[2]) / 2, 9);
    expect(got(7)).toBe(([1, 2, 3, 4].filter((k) => c[i - k] <= c[i]).length / 4) * 100);
    const ys = w(c, 5);
    const slope = (5 * sum(ys.map((y, k) => y * k)) - 10 * sum(ys)) / (5 * 30 - 100);
    expect(got(8)).toBeCloseTo((sum(ys) - slope * 10) / 5 + slope * 4, 9);
    const m4 = mean(w(c, 4));
    expect(got(9)).toBeCloseTo(mean(w(c, 4).map((y) => Math.abs(y - m4))), 9);
    const [ca, oa] = [w(c, 5), w(o, 5)];
    const [mc, mo] = [mean(ca), mean(oa)];
    expect(got(10)).toBeCloseTo(sum(ca.map((y, k) => (y - mc) * (oa[k] - mo))) / Math.sqrt(sum(ca.map((y) => (y - mc) ** 2)) * sum(oa.map((y) => (y - mo) ** 2))), 9);
    expect(got(11)).toBeCloseTo(c[i - 3] / 6 + (c[i - 2] * 2) / 6 + (c[i - 1] * 2) / 6 + c[i] / 6, 9);
    expect(got(12)).toBeCloseTo(sum(w(c, 4).map((y) => (y - m4) ** 2)) / 3, 9);
    expect(got(13)).toBeCloseTo(Math.max(...w(c, 4)) - Math.min(...w(c, 4)), 9);
    const s5 = w(c, 5).sort((a, b) => a - b);
    expect(got(14)).toBe(s5[1]);
    expect(got(15)).toBeCloseTo(s5[1] + (s5[2] - s5[1]) * 0.6, 9);
    const mOff = 0.85 * 4;
    const wts = [0, 1, 2, 3, 4].map((k) => Math.exp(-((k - mOff) ** 2) / (2 * (5 / 6) ** 2)));
    expect(got(16)).toBeCloseTo(sum(w(c, 5).map((y, k) => y * wts[k])) / sum(wts), 9);
    const tp = BARS.map((b) => (b.h + b.l + b.c) / 3);
    const flows = [3, 2, 1, 0].map((k) => ({ ch: tp[i - k] - tp[i - k - 1], mf: BARS[i - k].v * tp[i - k] }));
    const up = sum(flows.filter((f) => f.ch > 0).map((f) => f.mf));
    const dn = sum(flows.filter((f) => f.ch < 0).map((f) => f.mf));
    expect(got(17)).toBeCloseTo(100 - 100 / (1 + up / dn), 9);
    const pc = c.map((y, k) => (k ? y - c[k - 1] : NaN));
    const dbl = (s: number[]) => ema(ema(s.slice(1), 5).slice(4), 3);
    expect(got(18)).toBeCloseTo(dbl(pc)[i - 5] / dbl(pc.map(Math.abs))[i - 5], 9);
  });

  it("computes event, cumulative and volume functions", () => {
    const cs = closes(1, 3, 2, 5, 4, 6);
    expect(value(cs, "x = ta.rising(close, 2)")).toEqual([false, false, false, true, false, true]);
    expect(value(cs, "x = ta.falling(close, 1)")).toEqual([false, false, true, false, true, false]);
    same(value(cs, "x = ta.barssince(close > 4)"), [NaN, NaN, NaN, 0, 1, 0]);
    same(value(cs, "x = ta.valuewhen(close > close[1], close, 0)"), [NaN, 3, 3, 5, 5, 6]);
    same(value(cs, "x = ta.valuewhen(close > close[1], close, 1)"), [NaN, NaN, NaN, 3, 3, 5]);
    expect(value(cs, "x = ta.cum(close)")).toEqual([1, 4, 6, 11, 15, 21]);
    expect(value(cs, "x = ta.change(close > 2)")).toEqual([false, true, true, true, false, false]);
    same(value(cs, "x = ta.pivothigh(close, 1, 1)"), [NaN, NaN, 3, NaN, 5, NaN]);
    same(value(cs, "x = ta.pivotlow(close, 1, 1)"), [NaN, NaN, NaN, 2, NaN, 4]);
    same(value(cs, "x = ta.highestbars(close, 3)"), [NaN, NaN, -1, 0, -1, 0]);
    expect(value(cs, "x = ta.obv")).toEqual([0, 1, 0, 1, 0, 1]);
    same(value(cs, "x = ta.tr"), [NaN, 2, 1, 3, 1, 2]);
    expect(value(cs, "x = ta.tr(true)")).toEqual([0, 2, 1, 3, 1, 2]);
    expect(value(cs, "x = ta.vwap")).toEqual([1, 2, 2, 2.75, 3, 3.5]);
    expect(value(cs, "x = ta.vwap(close, close < 3)")).toEqual([1, 2, 2, 3.5, 11 / 3, 4.25]);
    expect(value(cs, "x = ta.max(close) * 10 + ta.min(close)")).toEqual([11, 31, 31, 51, 51, 61]);
    same(value(closes(1, NaN, 3), "x = fixnan(close)"), [1, 1, 3]);
  });

  it("follows the documented dmi, keltner, band width and volume formulas", () => {
    const rma = (s: number[], n: number) => {
      let prev = NaN;
      let sum = 0;
      let k = 0;
      return s.map((x) => {
        if (Number.isNaN(x)) return NaN;
        if (Number.isNaN(prev)) {
          sum += x;
          if (++k === n) prev = sum / n;
          return prev;
        }
        return (prev = x / n + (1 - 1 / n) * prev);
      });
    };
    const h = BARS.map((b) => b.h);
    const l = BARS.map((b) => b.l);
    const tr = BARS.map((b, i) => (i ? Math.max(b.h - b.l, Math.abs(b.h - BARS[i - 1].c), Math.abs(b.l - BARS[i - 1].c)) : NaN));
    const up = h.map((v, i) => (i ? v - h[i - 1] : NaN));
    const dn = l.map((v, i) => (i ? l[i - 1] - v : NaN));
    const trur = rma(tr, 5);
    const plus = rma(up.map((u, i) => (Number.isNaN(u) ? NaN : u > dn[i] && u > 0 ? u : 0)), 5).map((v, i) => (100 * v) / trur[i]);
    const minus = rma(dn.map((d, i) => (Number.isNaN(d) ? NaN : d > up[i] && d > 0 ? d : 0)), 5).map((v, i) => (100 * v) / trur[i]);
    const adx = rma(plus.map((p, i) => Math.abs(p - minus[i]) / (p + minus[i] === 0 ? 1 : p + minus[i])), 4).map((v) => 100 * v);
    const body = "[p, m, a] = ta.dmi(5, 4)";
    const near = (got: (number | boolean | string)[], want: number[]) => got.forEach((v, i) => (Number.isNaN(want[i]) ? expect(v).toBeNaN() : expect(v).toBeCloseTo(want[i], 8)));
    near(value(BARS, body, "p"), plus);
    near(value(BARS, body, "m"), minus);
    near(value(BARS, body, "a"), adx);
    const basis = ema(c, 10);
    const range = ema(BARS.map((b, i) => (i ? tr[i] : b.h - b.l)), 10);
    const kc = "[mid, top, bot] = ta.kc(close, 10, 2)";
    same(value(BARS, kc, "mid"), basis);
    same(value(BARS, kc, "top"), basis.map((v, i) => v + range[i] * 2));
    const b = bollinger(c, 20, 2);
    same(value(BARS, "x = ta.bbw(close, 20, 2)"), b.mid.map((m, i) => (b.upper[i] - b.lower[i]) / m));
    let cum = 0;
    same(value(BARS, "x = ta.accdist"), BARS.map((k) => (cum += ((2 * k.c - k.l - k.h) / (k.h - k.l)) * k.v)));
    cum = 0;
    near(value(BARS, "x = ta.pvt"), BARS.map((k, i) => (cum += i ? ((k.c - BARS[i - 1].c) / BARS[i - 1].c) * k.v : 0)));
    let nvi = 1;
    near(value(BARS, "x = ta.nvi"), BARS.map((k, i) => (nvi = i && k.v < BARS[i - 1].v ? nvi + ((k.c - BARS[i - 1].c) / BARS[i - 1].c) * nvi : nvi)));
    near(value(BARS, "x = ta.wvad"), BARS.map((k) => ((k.c - k.o) / (k.h - k.l)) * k.v));
  });

  it("follows the documented supertrend and parabolic SAR formulas", () => {
    const atrv = atr(BARS, 7);
    let [pl, pu, pst] = [NaN, NaN, NaN];
    const st: number[] = [];
    const dir: number[] = [];
    BARS.forEach((b, i) => {
      const src = (b.h + b.l) / 2;
      let up = src + 3 * atrv[i];
      let lo = src - 3 * atrv[i];
      const PL = Number.isNaN(pl) ? 0 : pl;
      const PU = Number.isNaN(pu) ? 0 : pu;
      const prev = i ? BARS[i - 1].c : NaN;
      lo = lo > PL || prev < PL ? lo : PL;
      up = up < PU || prev > PU ? up : PU;
      const d = i === 0 || Number.isNaN(atrv[i - 1]) ? 1 : pst === PU ? (b.c > up ? -1 : 1) : b.c < lo ? 1 : -1;
      const s = d === -1 ? lo : up;
      st.push(s);
      dir.push(d);
      [pl, pu, pst] = [lo, up, s];
    });
    const body = "[s, d] = ta.supertrend(3, 7)";
    same(value(BARS, body, "s"), st);
    same(value(BARS, body, "d"), dir);
    let r = NaN;
    let mm = NaN;
    let acc = NaN;
    let below = false;
    const sar = BARS.map((b, i) => {
      const p1 = BARS[Math.max(i - 1, 0)];
      const p2 = BARS[Math.max(i - 2, 0)];
      let first = false;
      if (i === 1) {
        below = b.c > p1.c;
        mm = below ? b.h : b.l;
        r = below ? p1.l : p1.h;
        first = true;
        acc = 0.02;
      }
      r = r + acc * (mm - r);
      if (below && r > b.l) [first, below, r, mm, acc] = [true, false, Math.max(b.h, mm), b.l, 0.02];
      else if (!below && r < b.h) [first, below, r, mm, acc] = [true, true, Math.min(b.l, mm), b.h, 0.02];
      if (!first && below && b.h > mm) [mm, acc] = [b.h, Math.min(acc + 0.02, 0.2)];
      if (!first && !below && b.l < mm) [mm, acc] = [b.l, Math.min(acc + 0.02, 0.2)];
      r = below ? Math.min(r, p1.l, i > 1 ? p2.l : Infinity) : Math.max(r, p1.h, i > 1 ? p2.h : -Infinity);
      return r;
    });
    (value(BARS, "x = ta.sar(0.02, 0.02, 0.2)") as number[]).forEach((v, i) => (i ? expect(v).toBeCloseTo(sar[i], 9) : expect(v).toBeNaN()));
  });

  it("keeps an incremental stdev accurate over a long series", () => {
    const long = wave(30_000, 3).map((b, i) => ({ ...b, c: b.c + i * 0.01 }));
    const got = value(long, "x = ta.stdev(close, 20)") as number[];
    const lc = long.map((b) => b.c);
    for (const i of [25, 4096, 12_345, 29_999]) {
      const w = lc.slice(i - 19, i + 1);
      const m = mean(w);
      expect(got[i]).toBeCloseTo(Math.sqrt(mean(w.map((y) => (y - m) ** 2))), 8);
    }
  });
});

describe("math, strings, arrays and colors", () => {
  const one = (body: string) => value(closes(5), body)[0];

  it("formats and parses strings", () => {
    expect(one('x = str.tostring(1.5) + "|" + str.tostring(3) + "|" + str.tostring(1.23456, "#.##") + "|" + str.tostring(1.2, "0.000") + "|" + str.tostring(12.3456, format.percent) + "|" + str.tostring(1234567, format.volume) + "|" + str.tostring(2.346, format.mintick)')).toBe("1.5|3|1.23|1.200|12.35%|1.235M|2.35");
    expect(one('x = str.format("{0} is {1,number,#.#} or {2}", "a", 2.26, 1234.5678)')).toBe("a is 2.3 or 1,234.568");
    expect(one('s = "Hello, World"\nx = str.upper(s) + str.lower("AB") + str.tostring(str.length(s)) + str.substring(s, 7) + str.substring(s, 0, 5) + str.replace_all("a-b-c", "-", "+") + str.replace("a-b-c", "-", "+", 1) + str.trim("  t  ") + str.repeat("ab", 3, ".")')).toBe("HELLO, WORLDab12WorldHelloa+b+ca-b+ctab.ab.ab");
    expect(one('x = str.contains("abc", "b") and str.startswith("abc", "ab") and str.endswith("abc", "bc") and not str.contains("abc", "z")')).toBe(true);
    expect(one('x = str.pos("abc", "c") + str.tonumber("2.5") + array.size(str.split("a,b,c", ","))')).toBe(7.5);
    expect(one('x = str.tonumber("abc")')).toBeNaN();
    expect(one('x = str.match("ticker AAPL123", "[A-Z]+[0-9]+")')).toBe("AAPL123");
    expect(one('s = "abc"\nx = s.length()')).toBe(3);
    expect(one('t = timestamp("2024-03-08T15:30:00Z")\nx = str.format_time(t, "yyyy-MM-dd HH:mm", "UTC") + " " + str.format_time(t, "HH:mm", "America/New_York") + " " + str.format_time(t, "EEE MMM d", "GMT-5")')).toBe("2024-03-08 15:30 10:30 Fri Mar 8");
  });

  it("works with arrays through functions and methods", () => {
    expect(one('a = array.new_float(0)\narray.push(a, 3)\na.push(1)\na.unshift(2)\narray.insert(a, 1, 9)\nx = array.join(a, ",")')).toBe("2,9,3,1");
    expect(one('a = array.from(5, 1, 4, 2)\narray.sort(a)\nb = array.copy(a)\narray.reverse(b)\nx = array.join(a, " ") + "|" + array.join(b, " ") + "|" + str.tostring(array.binary_search(a, 4)) + "|" + array.join(array.sort_indices(array.from(3, 1, 2)), "")')).toBe("1 2 4 5|5 4 2 1|2|120");
    expect(one("a = array.from(3, 1, 2)\narray.sort(a, order.descending)\nx = array.get(a, 0) * 100 + array.get(a, 2)")).toBe(301);
    expect(one("a = array.from(1, 2, 3, 4)\nx = array.sum(a) * 1000 + array.avg(a) * 100 + array.min(a) * 10 + array.max(a)")).toBe(10264);
    expect(one("a = array.from(1, 2, 2, 7)\nx = array.median(a) * 100 + array.mode(a) * 10 + array.range(a)")).toBe(226);
    expect(one("a = array.from(2, 4, 4, 4, 5, 5, 7, 9)\nx = array.stdev(a) + array.variance(a)")).toBe(6);
    expect(one("a = array.from(1, 2, 3, 4, 5)\ns = array.slice(a, 1, 3)\nx = array.get(a, -1) * 100 + array.size(s) * 10 + array.first(s) + array.last(a) / 5 + (array.includes(a, 3) ? 1000 : 0) + array.indexof(a, 4) * 10000 + array.lastindexof(a, 9) * 100000")).toBe(31523 - 100000);
    expect(one('a = array.new<int>(3, 7)\narray.set(a, 0, 1)\narray.remove(a, 1)\narray.fill(a, 2, 1)\nx = array.join(a, "")')).toBe("12");
    expect(value(closes(1, 2, 3), "var a = array.new_float()\na.push(close)\nx = a.size() * 10 + array.sum(a)")).toEqual([11, 23, 36]);
    expect(one("a = array.from(1, 2)\nb = array.from(3)\narray.concat(a, b)\nx = array.size(a) + array.pop(a) * 10 + array.shift(a) * 100")).toBe(133);
    expect(one('a = array.from("b", "a")\na.sort()\nx = a.join("") + str.tostring(a.size())')).toBe("ab2");
  });

  it("covers math helpers and colors", () => {
    expect(one("x = math.log10(1000) + math.todegrees(math.pi) + math.toradians(180) / math.pi + math.round(2.3456, 2)")).toBeCloseTo(3 + 180 + 1 + 2.35);
    expect(one("x = math.round_to_mintick(2.3456)")).toBeCloseTo(2.35);
    expect(one("r = math.random(5, 6)\nx = r >= 5 and r < 6")).toBe(true);
    expect(one("x = math.sign(-2) + math.abs(-2) + math.ceil(0.2) + math.floor(-0.2) + math.exp(0) + math.sqrt(9) + math.pow(2, 3) + math.avg(1, 3) + math.sin(0) + math.cos(0) + math.atan(0)")).toBeCloseTo(16);
    expect(one("x = color.new(color.red, 50)")).toBe("#F236457f");
    expect(one("x = color.rgb(255, 0, 16)")).toBe("#ff0010ff");
    expect(one("x = color.r(#102030) * 1000000 + color.g(#102030) * 1000 + color.b(#102030)")).toBe(16_032_048);
    expect(one("x = color.t(color.new(#102030, 40))")).toBe(40);
    expect(one("x = color.from_gradient(5, 0, 10, #000000, #ffffff)")).toBe("#808080ff");
    expect(one("x = nz(na, 4) + nz(2) + int(2.9) + float(1) + (bool(1) ? 1 : 0)")).toBe(10);
  });
});

describe("time and sessions", () => {
  const fri = NY5("2024-03-08", "-05:00", (k) => (k < 6 ? [100, k === 2 ? 101.5 : 101, k === 4 ? 98.5 : 99, 100] : [100, 100.2, 99.8, 100]));
  const mon = NY5("2024-03-11", "-04:00", (k) => (k < 6 ? [110, k === 1 ? 111.5 : 111, k === 5 ? 108.5 : 109, 110] : [110, 110.2, 109.8, 110]));

  it("computes an opening range from time() on 5-minute bars across a DST change", () => {
    const body = 'inRange = not na(time(timeframe.period, "0930-1000"))\nvar float hi = na\nvar float lo = na\nif inRange and not inRange[1]\n    hi := high\n    lo := low\nelse if inRange\n    hi := math.max(hi, high)\n    lo := math.min(lo, low)\nplot(hi, "hi")\nplot(lo, "lo")\nplot(inRange ? 1 : 0, "in")\nplot(hour * 100 + minute, "hm")\nplot(dayofweek, "dow")\nplot(time("D"), "day")\nplot(session.ismarket ? 1 : 0, "mkt")\nplot(timeframe.change("D") ? 1 : 0, "new")\nplot(session.isfirstbar ? 1 : 0, "first")\nplot(session.islastbar ? 1 : 0, "last")\nplot(time_close - time, "len")';
    const p = plotted([...fri, ...mon], body);
    expect(fri[0].t).toBe(Date.UTC(2024, 2, 8, 14, 30) / 1000);
    expect(mon[0].t).toBe(Date.UTC(2024, 2, 11, 13, 30) / 1000);
    expect(p.in.slice(0, 8)).toEqual([1, 1, 1, 1, 1, 1, 0, 0]);
    expect(p.in.slice(78, 86)).toEqual([1, 1, 1, 1, 1, 1, 0, 0]);
    expect([p.hi[5], p.lo[5], p.hi[77], p.lo[77]]).toEqual([101.5, 98.5, 101.5, 98.5]);
    expect([p.hi[83], p.lo[83], p.hi[155], p.lo[155]]).toEqual([111.5, 108.5, 111.5, 108.5]);
    expect([p.hm[0], p.hm[77], p.hm[78], p.hm[155]]).toEqual([930, 1555, 930, 1555]);
    expect([p.dow[0], p.dow[78]]).toEqual([6, 2]);
    expect([p.day[0], p.day[78]]).toEqual([Date.UTC(2024, 2, 8, 5), Date.UTC(2024, 2, 11, 4)]);
    expect(p.mkt.every((v) => v === 1)).toBe(true);
    expect(p.new.flatMap((v, i) => (v ? [i] : []))).toEqual([0, 78]);
    expect(p.first.flatMap((v, i) => (v ? [i] : []))).toEqual([0, 78]);
    expect(p.last.flatMap((v, i) => (v ? [i] : []))).toEqual([77, 155]);
    expect(p.len[0]).toBe(300_000);
  });

  it("honours session days and time zones", () => {
    const sat = bar(Date.parse("2024-03-09T09:35:00-05:00") / 1000, 1, 1, 1, 1);
    const p = plotted([fri[1], sat], 'plot(time(timeframe.period, "0930-1000:23456"), "week")\nplot(time(timeframe.period, "0930-1000"), "all")\nplot(time(timeframe.period, "1430-1500", "UTC"), "utc")\nplot(time(timeframe.period, "1430-1500", "GMT+0"), "gmt")');
    expect(p.week).toEqual([fri[1].t * 1000, null]);
    expect(p.all).toEqual([fri[1].t * 1000, sat.t * 1000]);
    expect(p.utc).toEqual([fri[1].t * 1000, sat.t * 1000]);
    expect(p.gmt).toEqual(p.utc);
  });

  it("builds timestamps and reads calendar parts", () => {
    const one = (body: string) => value(closes(1), body)[0];
    expect(one("x = timestamp(2024, 3, 11, 9, 30)")).toBe(Date.UTC(2024, 2, 11, 13, 30));
    expect(one("x = timestamp(2024, 3, 8, 9, 30)")).toBe(Date.UTC(2024, 2, 8, 14, 30));
    expect(one('x = timestamp("GMT+2", 2020, 2, 20, 15, 30)')).toBe(Date.UTC(2020, 1, 20, 13, 30));
    expect(one('x = timestamp("UTC", 2020, 2, 20)')).toBe(Date.UTC(2020, 1, 20));
    expect(one('x = timestamp("2020-02-20T15:30:00+02:00")')).toBe(Date.UTC(2020, 1, 20, 13, 30));
    expect(one('x = timestamp("20 Feb 2020 15:30 +0200")')).toBe(Date.UTC(2020, 1, 20, 13, 30));
    expect(one('t = timestamp("2024-03-08T15:30:00Z")\nx = year(t) * 10000 + month(t) * 100 + dayofmonth(t)')).toBe(20240308);
    expect(one('t = timestamp("2024-03-08T15:30:00Z")\nx = weekofyear(t) * 10000 + hour(t) * 100 + minute(t, "UTC") + second(t)')).toBe(101030);
    expect(one('x = dayofweek(timestamp("2024-03-10T12:00:00Z")) == dayofweek.sunday')).toBe(true);
  });

  it("describes the chart timeframe, bar state and symbol", () => {
    const tf = (iv: string) => runIndicator(closes(1), '//@version=6\nindicator("t")\nplot(timeframe.multiplier, "m")\nplot(timeframe.isintraday ? 1 : 0, "i")\nplot(timeframe.in_seconds(), "s")\nplot(timeframe.in_seconds("W"), "w")', {}, { interval: iv }).plots.map((p) => p.values[0]);
    expect(tf("5m")).toEqual([5, 1, 300, 604_800]);
    expect(tf("1d")).toEqual([1, 0, 86_400, 604_800]);
    expect(tf("2h")).toEqual([120, 1, 7200, 604_800]);
    expect(value(closes(1), "x = timeframe.period")).toEqual(["D"]);
    expect(pineValues(closes(1), '//@version=6\nindicator("t")\nx = timeframe.period', "x")).toEqual(["1D"]);
    expect(value(closes(1, 2, 3), "x = barstate.isfirst ? 1 : barstate.islast ? 3 : 2")).toEqual([1, 2, 3]);
    expect(value(closes(1, 2, 3), "x = last_bar_index + (barstate.isconfirmed ? 10 : 0)")).toEqual([12, 12, 12]);
    expect(value(closes(1), "x = syminfo.mintick")).toEqual([0.01]);
  });
});

describe("request.security", () => {
  const two = [
    ...NY5("2024-03-08", "-05:00", (k) => ((o) => [o, o + 0.5 + (k % 7 === 3 ? 1 : 0), o - 0.5, o + 0.05])(100 + k * 0.1) as [number, number, number, number]),
    ...NY5("2024-03-11", "-04:00", (k) => ((o) => [o, o + 0.5 + (k % 5 === 1 ? 1 : 0), o - 0.5, o + 0.05])(110 + k * 0.1) as [number, number, number, number]),
  ];
  const ctx = { interval: "5m", symbol: "NASDAQ:AAPL" };

  it("aggregates daily bars by exchange date and returns the last closed day until the day closes", () => {
    const p = plotted(two, '[o, h] = request.security(syminfo.tickerid, "D", [open, high])\nplot(o, "o")\nplot(h, "h")\nplot(request.security("AAPL", "D", ta.sma(close, 2)), "sma")\nplot(request.security(syminfo.ticker, "D", close, lookahead = barmerge.lookahead_on), "final")\nplot(request.security(syminfo.tickerid, "D", close[1], lookahead = barmerge.lookahead_on), "prev")\nplot(request.security(syminfo.tickerid, "D", close, gaps = barmerge.gaps_on), "gaps")\nplot(request.security(syminfo.tickerid, timeframe.period, close), "same")\nplot(request.security(syminfo.tickerid, "D", bar_index), "bi")', ctx);
    for (let i = 0; i < two.length; i++) {
      const start = i < 78 ? 0 : 78;
      const day = i < 77 ? null : i < 155 ? 0 : 78;
      expect(p.o[i]).toBe(day === null ? null : two[day].o);
      expect(p.h[i]).toBe(day === null ? null : Math.max(...two.slice(day, day + 78).map((b) => b.h)));
      expect(p.final[i]).toBe(two[start + 77].c);
      expect(p.prev[i]).toBe(i < 78 ? null : two[77].c);
      if (i < 155) expect(p.sma[i]).toBeNull();
      else expect(p.sma[i]).toBeCloseTo((two[77].c + two[155].c) / 2, 9);
      expect(p.gaps[i]).toBe(i === 77 || i === 155 ? two[i].c : null);
      expect(p.same[i]).toBe(two[i].c);
      expect(p.bi[i]).toBe(day === null ? null : day / 78);
    }
  });

  it("evaluates tuples and user functions on an intraday higher timeframe", () => {
    const p = plotted(two, 'f() => [high - low, ta.highest(high, 2)]\n[rng, hh] = request.security(syminfo.tickerid, "60", f())\nplot(rng, "rng")\nplot(hh, "hh")', ctx);
    const groups: Candle[][] = [];
    two.forEach((b, i) => {
      const k = i % 78;
      if (k % 12 === 0) groups.push([]);
      groups[groups.length - 1].push(b);
    });
    let i = 0;
    groups.forEach((g, gi) => {
      g.forEach((_, j) => {
        const at = j === g.length - 1 ? gi : gi - 1;
        const high = (k: number) => Math.max(...groups[k].map((b) => b.h));
        if (at < 0) expect(p.rng[i]).toBeNull();
        else expect(p.rng[i]).toBeCloseTo(high(at) - Math.min(...groups[at].map((b) => b.l)), 9);
        if (at < 1) expect(p.hh[i]).toBeNull();
        else expect(p.hh[i]).toBe(Math.max(high(at), high(at - 1)));
        i++;
      });
    });
  });

  it("returns a one-element array from request.security_lower_tf on the chart's timeframe", () => {
    const p = plotted(two, 'a = request.security_lower_tf(syminfo.tickerid, "5", close)\nplot(array.size(a) * 1000 + array.get(a, 0), "x")', ctx);
    expect(p.x[3]).toBeCloseTo(1000 + two[3].c, 9);
  });

  it("takes its timeframe from an input that can be overridden", () => {
    const body = 'tf = input.timeframe("D", "Timeframe")\nplot(request.security(syminfo.tickerid, tf, open), "x")';
    expect(plotted(two, body, ctx).x[80]).toBe(two[0].o);
    expect(plotted(two, body, ctx, { tf: "60" }).x[25]).toBe(two[12].o);
  });
});

describe("order types", () => {
  const long = 'strategy.entry("L", strategy.long)';
  const on = (n: number, call: string) => `if bar_index == ${n}\n    ${call}`;
  const run = (candles: Candle[], body: string, head = 'strategy("t", overlay=true)') => runPine(candles, `//@version=5\n${head}\n${body}\n`);
  const trades = (candles: Candle[], body: string, head?: string) => run(candles, body, head).trades;

  it("fills stop and limit entries when a later bar touches them, at the open on a gap", () => {
    const stop = on(0, 'strategy.entry("L", strategy.long, stop=105)');
    expect(trades([flat(0, 100), bar(1, 100, 104, 99, 103), bar(2, 103, 106, 102, 105.5), flat(3, 106)], stop)).toEqual([{ entry_time: 2, entry_price: 105, exit_time: 3, exit_price: 106, return_pct: (106 / 105 - 1) * 100, reason: "end" }]);
    expect(trades([flat(0, 100), bar(1, 107, 108, 106, 107), flat(2, 108)], stop)).toMatchObject([{ entry_time: 1, entry_price: 107 }]);
    const limit = on(0, 'strategy.entry("L", strategy.long, limit=95)');
    expect(trades([flat(0, 100), bar(1, 100, 101, 96, 97), bar(2, 97, 98, 94, 96), flat(3, 96)], limit)).toMatchObject([{ entry_time: 2, entry_price: 95 }]);
    expect(trades([flat(0, 100), bar(1, 93, 94, 92, 93), flat(2, 93)], limit)).toMatchObject([{ entry_time: 1, entry_price: 93 }]);
    expect(run([flat(0, 100), bar(1, 97, 98, 94, 96), flat(2, 90)], on(0, 'strategy.entry("S", strategy.short, stop=95)'))).toMatchObject({ side: "short", trades: [{ entry_time: 1, entry_price: 95, exit_price: 90 }] });
  });

  it("cancels resting orders explicitly and through an OCA group", () => {
    expect(trades([flat(0, 100), flat(1, 100), bar(2, 100, 106, 99, 105), flat(3, 105)], `${on(0, 'strategy.entry("L", strategy.long, stop=105)')}\n${on(1, 'strategy.cancel("L")')}`)).toEqual([]);
    const oca = (type: string) => `if bar_index == 0\n    strategy.entry("L", strategy.long, stop=105, oca_name="b", oca_type=${type})\n    strategy.entry("S", strategy.short, stop=95, oca_name="b", oca_type=${type})`;
    const bars = [flat(0, 100), bar(1, 100, 106, 99, 104), bar(2, 100, 100, 90, 92), flat(3, 92)];
    expect(trades(bars, oca("strategy.oca.cancel"))).toMatchObject([{ entry_price: 105, exit_time: 3, reason: "end" }]);
    expect(trades(bars, oca("strategy.oca.none"))).toMatchObject([{ entry_price: 105, exit_price: 95, reason: "signal" }, { entry_price: 95, reason: "end" }]);
  });

  it("scales partial orders with strategy.order and fixed quantities", () => {
    const r = run(closes(10, 10, 10, 12, 12), `${on(0, 'strategy.order("B", strategy.long, qty=2)')}\n${on(2, 'strategy.order("S", strategy.short, qty=1)')}`, 'strategy("t", default_qty_type=strategy.fixed, default_qty_value=1, initial_capital=1000)');
    expect(r.trades.map((t) => [t.entry_time, t.exit_time, t.exit_price, t.reason])).toEqual([
      [1, 3, 12, "signal"],
      [1, 4, 12, "end"],
    ]);
    expect(r.trades[0].return_pct).toBeCloseTo(0.2, 10);
    expect(r.trades[1].return_pct).toBeCloseTo(0.2 / 1.002, 10);
    expect(r.total_return).toBeCloseTo(0.4, 10);
  });

  it("takes profit and stops out at tick offsets, and closes part of a position", () => {
    const exit = 'strategy.exit("x", "L", profit=300, loss=200)';
    const target = trades([flat(0, 100), flat(1, 100), bar(2, 100, 103.5, 99, 103)], `${on(0, long)}\n${exit}`);
    expect(target).toMatchObject([{ exit_time: 2, reason: "target" }]);
    expect(target[0].exit_price).toBeCloseTo(103, 9);
    const stop = trades([flat(0, 100), flat(1, 100), bar(2, 100, 101, 97.5, 99)], `${on(0, long)}\n${exit}`);
    expect(stop).toMatchObject([{ exit_time: 2, reason: "stop" }]);
    expect(stop[0].exit_price).toBeCloseTo(98, 9);
    const half = run(closes(10, 10, 10, 15, 20), `${on(0, long)}\n${on(2, 'strategy.close("L", qty_percent=50)')}`, 'strategy("t", default_qty_type=strategy.fixed, default_qty_value=2, initial_capital=100)');
    expect(half.trades.map((t) => [t.exit_time, t.exit_price])).toEqual([
      [3, 15],
      [4, 20],
    ]);
    expect(half.trades[0].return_pct).toBeCloseTo(5, 10);
    expect(half.trades[1].return_pct).toBeCloseTo(10 / 1.05, 10);
    const part = run(closes(10, 10, 10, 15, 20), `${on(0, long)}\nstrategy.exit("x", "L", qty_percent=50, limit=14)`, 'strategy("t", default_qty_type=strategy.fixed, default_qty_value=2, initial_capital=100)');
    expect(part.trades.map((t) => [t.exit_time, t.exit_price, t.reason])).toEqual([
      [3, 15, "target"],
      [4, 20, "end"],
    ]);
  });

  it("trails a stop behind the best price once it is activated", () => {
    const candles = [flat(0, 100), bar(1, 100, 100.5, 99.8, 100.2), bar(2, 100.2, 101.5, 100, 101.2), bar(3, 101.2, 102, 101.2, 101.8), bar(4, 101.8, 101.9, 101, 101.2), flat(5, 101)];
    const t = trades(candles, `${on(0, long)}\nstrategy.exit("x", "L", trail_points=100, trail_offset=50)`);
    expect(t).toMatchObject([{ entry_time: 1, entry_price: 100, exit_time: 4, reason: "stop" }]);
    expect(t[0].exit_price).toBeCloseTo(101.5, 9);
    const short = trades([flat(0, 100), bar(1, 100, 100.2, 99.5, 99.8), bar(2, 99.8, 100, 98.5, 98.8), bar(3, 98.8, 99.4, 98, 99)], `${on(0, 'strategy.entry("S", strategy.short)')}\nstrategy.exit("x", "S", trail_price=99, trail_offset=60)`);
    expect(short).toMatchObject([{ exit_time: 3, reason: "stop" }]);
    expect(short[0].exit_price).toBeCloseTo(99.1, 9);
  });

  it("fills on the bar's close with process_orders_on_close and with immediately", () => {
    expect(trades(closes(10, 11, 12), on(0, long), 'strategy("t", process_orders_on_close=true)')).toMatchObject([{ entry_time: 0, entry_price: 10, exit_time: 2, reason: "end" }]);
    expect(trades(closes(10, 11, 12, 13), `${on(0, long)}\n${on(2, 'strategy.close("L", immediately=true)')}`)).toMatchObject([{ entry_time: 1, entry_price: 11, exit_time: 2, exit_price: 12, reason: "signal" }]);
  });

  it("accepts the risk management calls without changing fills", () => {
    const body = `strategy.risk.allow_entry_in(strategy.direction.long)
strategy.risk.max_drawdown(50, strategy.percent_of_equity)
${on(0, long)}`;
    expect(trades(closes(10, 11, 12), body)).toEqual(trades(closes(10, 11, 12), on(0, long)));
  });

  it("pyramids up to the declared number of entries", () => {
    const head = 'strategy("t", pyramiding=2)';
    const body = `${on(0, 'strategy.entry("A", strategy.long)')}\n${on(1, 'strategy.entry("B", strategy.long)')}\n${on(2, 'strategy.entry("C", strategy.long)')}\nx = strategy.position_size\nn = strategy.opentrades`;
    const candles = closes(10, 10, 10, 10, 20);
    expect(run(candles, body, head).trades.map((t) => [t.entry_time, t.return_pct])).toEqual([
      [1, 100],
      [2, 50],
    ]);
    expect(pineValues(candles, `//@version=5\n${head}\n${body}\n`, "x")).toEqual([0, 1, 2, 2, 2]);
    expect(pineValues(candles, `//@version=5\n${head}\n${body}\n`, "n")).toEqual([0, 1, 2, 2, 2]);
  });

  it("charges commission and slippage and scales by the committed fraction of equity", () => {
    const candles = [flat(0, 100), flat(1, 100), flat(2, 105), flat(3, 110)];
    const body = `${on(0, long)}\n${on(2, "strategy.close_all()")}`;
    const r = run(candles, body, 'strategy("t", default_qty_type=strategy.percent_of_equity, default_qty_value=100, commission_type=strategy.commission.percent, commission_value=0.1, slippage=2)');
    const units = 1e6 / 100.02;
    const want = 109.98 / 100.02 - 1 - (units * 100.02 * 0.001 + units * 109.98 * 0.001) / 1e6;
    expect(r.trades[0].entry_price).toBeCloseTo(100.02, 9);
    expect(r.trades[0].exit_price).toBeCloseTo(109.98, 9);
    expect(r.trades[0].return_pct).toBeCloseTo(want * 100, 9);
    expect(r.total_return).toBeCloseTo(want * 100, 9);
    const perOrder = run(candles, body, 'strategy("t", default_qty_type=strategy.percent_of_equity, default_qty_value=100, initial_capital=1000, commission_type=strategy.commission.cash_per_order, commission_value=5)');
    expect(perOrder.trades[0].return_pct).toBeCloseTo((0.1 - 10 / 1000) * 100, 9);
    expect(run(candles, body, 'strategy("t", default_qty_type=strategy.percent_of_equity, default_qty_value=50)').trades[0].return_pct).toBeCloseTo(5, 9);
    expect(run(candles, body, 'strategy("t", default_qty_type=strategy.cash, default_qty_value=250000)').trades[0].return_pct).toBeCloseTo(2.5, 9);
  });

  it("reports closed and open trade details and the equity", () => {
    const head = 'strategy("t", default_qty_type=strategy.percent_of_equity, default_qty_value=100, initial_capital=1000)';
    const src = `//@version=5\n${head}\n${on(0, long)}\n${on(2, "strategy.close_all()")}\nep = strategy.closedtrades.entry_price(0)\nxp = strategy.closedtrades.exit_price(0)\npr = strategy.closedtrades.profit(0)\neb = strategy.closedtrades.entry_bar_index(0)\nxb = strategy.closedtrades.exit_bar_index(0)\nct = strategy.closedtrades\nwt = strategy.wintrades\neq = strategy.equity\nnp = strategy.netprofit\nop = strategy.openprofit\not = strategy.opentrades.entry_price(0)\nic = strategy.initial_capital\n`;
    const candles = closes(10, 10, 11, 12, 12);
    const at = (name: string) => pineValues(candles, src, name);
    same(at("op"), [0, 0, 100, 0, 0]);
    same(at("ot"), [NaN, 10, 10, NaN, NaN]);
    same(at("eq"), [1000, 1000, 1100, 1200, 1200]);
    expect(at("ep")[4]).toBe(10);
    expect(at("xp")[4]).toBe(12);
    expect(at("pr")[4]).toBeCloseTo(200, 9);
    expect([at("eb")[4], at("xb")[4], at("ct")[4], at("wt")[4], at("ic")[4]]).toEqual([1, 3, 1, 1, 1000]);
    expect(at("np")[4]).toBeCloseTo(200, 9);
  });
});

describe("indicator output", () => {
  const out = (candles: Candle[], body: string) => runIndicator(candles, ind6(body));
  const cs = closes(1, 3, 2, 4);

  it("records per-bar plot colors, offsets, widths and styles", () => {
    const o = out(cs, 'plot(close, "c", color = close > 2 ? color.green : color.red, linewidth = 2, style = plot.style_stepline)\nplot(close, "o", color.blue, offset = 1, style = plot.style_columns, histbase = 1)');
    expect(o.plots[0]).toEqual({ title: "c", color: "#4CAF50", bars: false, values: [1, 3, 2, 4], style: "stepline", linewidth: 2, histbase: 0, colors: ["#F23645", "#4CAF50", "#F23645", "#4CAF50"] });
    expect(o.plots[1]).toEqual({ title: "o", color: "#2962FF", bars: true, values: [null, 1, 3, 2], style: "columns", linewidth: 1, histbase: 1 });
    expect(o.title).toBe("t");
    expect(o.overlay).toBe(true);
    expect(o.bg).toBeNull();
    expect(o.barcolors).toBeNull();
  });

  it("hides display.none plots unless a fill needs them", () => {
    const o = out(cs, 'p1 = plot(close, "h1", display = display.none)\np2 = plot(open, "h2")\nplot(close, "gone", display = display.none)\nfill(p1, p2, color = close > 2 ? color.new(color.blue, 80) : na)\nh1 = hline(1)\nh2 = hline(2, "Top", color.red, hline.style_dashed)\nfill(h1, h2, color.gray)');
    expect(o.plots.map((p) => [p.title, p.linewidth])).toEqual([
      ["h1", 0],
      ["h2", 1],
    ]);
    expect(o.lines).toEqual([
      { price: 1, color: null, title: "", style: "solid" },
      { price: 2, color: "#F23645", title: "Top", style: "dashed" },
    ]);
    expect(o.fills[0]).toMatchObject({ from: { plot: 0 }, to: { plot: 1 } });
    expect(o.fills[0].colors).toEqual([null, o.fills[0].color, null, o.fills[0].color]);
    expect(o.fills[1]).toEqual({ from: { line: 0 }, to: { line: 1 }, color: "#787B86" });
  });

  it("collects shapes, characters, arrows, background and bar colors", () => {
    const o = out(cs, 'plotshape(close > 2, "up", shape.triangleup, location.belowbar, color.green, text = "B", size = size.small)\nplotshape(close > 2 ? close : na, style = shape.circle, location = location.absolute)\nplotchar(close > 3, char = "x")\nplotarrow(close - close[1], colorup = color.teal)\nbgcolor(close > 2 ? color.new(color.blue, 90) : na)\nbarcolor(close > 2 ? color.green : na, offset = 1)');
    expect(o.marks[0]).toEqual({ title: "up", kind: "shape", shape: "triangleup", location: "belowbar", text: "B", size: "small", points: [{ i: 1, price: null, color: "#4CAF50" }, { i: 3, price: null, color: "#4CAF50" }] });
    expect(o.marks[1]).toMatchObject({ shape: "circle", location: "absolute", points: [{ i: 1, price: 3 }, { i: 3, price: 4 }] });
    expect(o.marks[2]).toMatchObject({ kind: "char", shape: "x", location: "abovebar", points: [{ i: 3 }] });
    expect(o.marks[3]).toMatchObject({ kind: "arrow", points: [{ i: 1, up: true, color: "#089981" }, { i: 2, up: false, color: "#F23645" }, { i: 3, up: true }] });
    expect(o.bg!.map((c) => (c ? c.slice(0, 7) : null))).toEqual([null, "#2962FF", null, "#2962FF"]);
    expect(o.barcolors).toEqual([null, null, "#4CAF50", null]);
  });

  it("draws a strategy's plots and ignores drawings", () => {
    const o = runIndicator(cs, script('plot(close, "c")\nl = label.new(bar_index, high, "x", style = label.style_label_down)\nline.new(bar_index, low, bar_index + 1, low, extend = extend.right)\nlabel.delete(l[1])\nlog.info("hi")\nif close > 2\n    strategy.entry("L", strategy.long)\nplot(strategy.position_size, "pos")'));
    expect(o.plots.map((p) => p.values)).toEqual([
      [1, 3, 2, 4],
      [0, 0, 1, 1],
    ]);
  });
});

describe("inputs of every type", () => {
  const src = ind6(
    'i = input.int(5, "Length", minval=1, maxval=50, step=1, tooltip="tip", group="G", inline="L")\nf = input.float(1.5, "Mult", options=[1.5, 2.0])\nb = input.bool(true, "On")\ns = input.string("SMA", "Kind", options=["SMA", "EMA"])\nc = input.color(color.red, "Color")\nsrc = input.source(hl2, "Source")\nt = input.time(timestamp("2024-01-02T00:00:00Z"), "Start")\nsess = input.session("0930-1000", "Session")\ntf = input.timeframe("D", "TF")\nsym = input.symbol("AAPL", "Symbol")\ntxt = input.text_area("hello", "Notes")\np = input.price(101.5, "Level")\nplain = input(close, "Plain")\nplot(input.int(3, "Unnamed") + i * 10 + (b ? 100 : 0) + (s == "EMA" ? 1000 : 0) + f * 10000, "sum")\nplot(src, "src")\nplot(t, "t")\nplot(not na(time(timeframe.period, sess)) ? 1 : 0, "sess")',
    'indicator("Inputs")',
  );

  it("lists every input with its type, default and options", () => {
    expect(pineInputs(src, "indicator")).toEqual([
      { id: "i", title: "Length", type: "int", defval: 5, minval: 1, maxval: 50, step: 1, tooltip: "tip", group: "G", inline: "L" },
      { id: "f", title: "Mult", type: "float", defval: 1.5, options: [1.5, 2] },
      { id: "b", title: "On", type: "bool", defval: true },
      { id: "s", title: "Kind", type: "string", defval: "SMA", options: ["SMA", "EMA"] },
      { id: "c", title: "Color", type: "color", defval: "#F23645" },
      { id: "src", title: "Source", type: "source", defval: "hl2" },
      { id: "t", title: "Start", type: "time", defval: Date.UTC(2024, 0, 2) },
      { id: "sess", title: "Session", type: "session", defval: "0930-1000" },
      { id: "tf", title: "TF", type: "timeframe", defval: "D" },
      { id: "sym", title: "Symbol", type: "symbol", defval: "AAPL" },
      { id: "txt", title: "Notes", type: "text_area", defval: "hello" },
      { id: "p", title: "Level", type: "price", defval: 101.5 },
      { id: "plain", title: "Plain", type: "source", defval: "close" },
      { id: "#13", title: "Unnamed", type: "int", defval: 3 },
    ]);
    expect(pineInputs(src, "strategy")).toEqual([]);
    expect(pineInputs("nonsense")).toEqual([]);
  });

  it("applies overrides by id, ignores unknown ids and falls back on the wrong type", () => {
    const fri = NY5("2024-03-08", "-05:00", () => [10, 12, 8, 11]);
    const run = (inputs: Record<string, number | boolean | string>) => Object.fromEntries(runIndicator(fri, src, inputs, { interval: "5m" }).plots.map((p) => [p.title, p.values]));
    const base = run({});
    expect(base.sum[0]).toBe(3 + 50 + 100 + 15000);
    expect(base.src[0]).toBe(10);
    expect(base.t[0]).toBe(Date.UTC(2024, 0, 2));
    expect(base.sess.slice(0, 7)).toEqual([1, 1, 1, 1, 1, 1, 0]);
    const over = run({ i: 7, f: 2, b: false, s: "EMA", src: "close", "#13": 4, sess: "0930-0940", nope: 1 });
    expect(over.sum[0]).toBe(4 + 70 + 1000 + 20000);
    expect(over.src[0]).toBe(11);
    expect(over.sess.slice(0, 3)).toEqual([1, 1, 0]);
    const wrong = run({ i: 2.5, f: 3, b: "yes", s: "WMA", src: "nope", t: "x" });
    expect(wrong.sum).toEqual(base.sum);
    expect(wrong.src).toEqual(base.src);
    expect(wrong.t).toEqual(base.t);
  });
});

describe("opening range breakout end to end", () => {
  const ORB = `//@version=6
strategy("ORB", overlay=true, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
rangeSession = input.session("0930-1000", "Opening range")
rr = input.float(2.0, "Reward:risk", minval=0.5, step=0.5)
useVwap = input.bool(true, "VWAP filter")
exitHour = input.int(15, "Exit hour")
inRange = not na(time(timeframe.period, rangeSession))
var float orHigh = na
var float orLow = na
var bool traded = false
if inRange and not inRange[1]
    orHigh := high
    orLow := low
    traded := false
else if inRange
    orHigh := math.max(orHigh, high)
    orLow := math.min(orLow, low)
[dOpen, dHigh] = request.security(syminfo.tickerid, "D", [open, high[1]], lookahead = barmerge.lookahead_on)
atr = ta.atr(14)
fast = ta.ema(close, 9)
longOk = not inRange and not traded and close > orHigh and close > dOpen and (not useVwap or close > ta.vwap) and strategy.position_size == 0
if longOk
    strategy.entry("L", strategy.long)
    strategy.exit("X", "L", stop=orLow, limit=close + rr * (close - orLow))
    traded := true
if hour == exitHour and minute >= 50
    strategy.close_all()
plot(orHigh, "OR high", color=inRange ? color.gray : color.green, style=plot.style_stepline)
plot(orLow, "OR low", color=color.red, style=plot.style_stepline)
plotshape(longOk, "Long", style=shape.triangleup, location=location.belowbar, color=color.green)
bgcolor(inRange ? color.new(color.blue, 90) : na)
`;
  const dayA = NY5("2024-03-08", "-05:00", (k): [number, number, number, number] => {
    if (k < 6) return [100, k === 2 ? 101.5 : 101, k === 4 ? 98.5 : 99, 100];
    if (k < 12) return [100, 100.2, 99.8, 100];
    if (k === 12) return [100, 102.2, 99.9, 102];
    if (k < 40) return [102.1, 102.5, 101.9, 102.3];
    if (k === 40) return [108.5, 109.2, 108.4, 109];
    return [109, 109.1, 108.9, 109];
  });
  const dayB = NY5("2024-03-11", "-04:00", (k): [number, number, number, number] => {
    if (k < 6) return [110, 111, 109, 110];
    if (k < 12) return [110, 110.2, 109.8, 110];
    if (k === 12) return [110, 111.8, 109.9, 111.6];
    if (k === 77) return [111.8, 111.9, 111.7, 111.8];
    return [111.7, 111.9, 111.5, 111.7];
  });
  const candles = [...dayA, ...dayB];
  const ctx = { interval: "5m", symbol: "AAPL" };

  it("takes one breakout a day, exits at the target or the session close, and draws its output", () => {
    const r = runPine(candles, ORB, {}, ctx);
    expect(r.trades).toEqual([
      { entry_time: dayA[13].t, entry_price: 102.1, exit_time: dayA[40].t, exit_price: 109, return_pct: (109 / 102.1 - 1) * 100, reason: "target" },
      { entry_time: dayB[13].t, entry_price: 111.7, exit_time: dayB[77].t, exit_price: 111.8, return_pct: (111.8 / 111.7 - 1) * 100, reason: "signal" },
    ]);
    expect(r.total_return).toBeCloseTo(((109 / 102.1) * (111.8 / 111.7) - 1) * 100, 9);
    const o = runIndicator(candles, ORB, {}, ctx);
    expect(o.plots[0].colors!.slice(0, 7)).toEqual(["#787B86", "#787B86", "#787B86", "#787B86", "#787B86", "#787B86", "#4CAF50"]);
    expect(o.plots[0].values[12]).toBe(101.5);
    expect(o.marks[0].points.map((p) => p.i)).toEqual([12, 90]);
    expect(o.bg!.flatMap((c, i) => (c ? [i] : []))).toEqual([0, 1, 2, 3, 4, 5, 78, 79, 80, 81, 82, 83]);
    expect(runPine(candles, ORB, { useVwap: false, rr: 1 }, ctx).trades[0]).toMatchObject({ exit_time: dayA[40].t, exit_price: 108.5, reason: "target" });
  });
});

describe("performance", () => {
  it("runs an opening range breakout over 200,000 five-minute bars in a few seconds", () => {
    let s = 11;
    const rand = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const candles: Candle[] = [];
    let last = 100;
    for (let d = 0; candles.length < 200_000; d++) {
      const day = Date.UTC(2015, 0, 5) + d * 86_400_000;
      if (new Date(day).getUTCDay() % 6 === 0) continue;
      for (let k = 0; k < 78; k++) {
        const o = last;
        const c = Math.max(1, o + (rand() - 0.5) * 0.4);
        last = c;
        candles.push(bar(day / 1000 + 14.5 * 3600 + k * 300, o, Math.max(o, c) + rand() * 0.2, Math.min(o, c) - rand() * 0.2, c, 1000 + rand() * 500));
      }
    }
    const src = ORB_PERF;
    const start = performance.now();
    const r = runPine(candles, src, {}, { interval: "5m", symbol: "SPY" });
    const ms = performance.now() - start;
    console.info(`ORB over ${candles.length} bars: ${ms.toFixed(0)} ms, ${r.count} trades`);
    expect(r.curve).toHaveLength(candles.length);
    expect(r.count).toBeGreaterThan(100);
    expect(ms).toBeLessThan(5000);
  });
});

const ORB_PERF = `//@version=6
strategy("ORB perf", overlay=true, default_qty_type=strategy.percent_of_equity, default_qty_value=100, commission_type=strategy.commission.percent, commission_value=0.01)
rangeSession = input.session("0930-1000", "Opening range")
rr = input.float(2.0, "Reward:risk")
len = input.int(20, "Length")
inRange = not na(time(timeframe.period, rangeSession))
var float orHigh = na
var float orLow = na
if inRange and not inRange[1]
    orHigh := high
    orLow := low
else if inRange
    orHigh := math.max(orHigh, high)
    orLow := math.min(orLow, low)
[dOpen, dHigh] = request.security(syminfo.tickerid, "D", [open, high])
basis = ta.sma(close, len)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
r = ta.rsi(close, 14)
a = ta.atr(14)
hh = ta.highest(high, len)
ll = ta.lowest(low, len)
sd = ta.stdev(close, len)
vol = ta.sma(volume, len)
trend = fast > slow and r > 50 and close > basis - sd
longOk = not inRange and close > orHigh and close > ta.vwap and close > dOpen and trend and volume > vol * 0.5 and strategy.position_size == 0 and hh > ll and a > 0
if longOk
    strategy.entry("L", strategy.long)
    strategy.exit("X", "L", stop=orLow, limit=close + rr * (close - orLow))
if hour == 15 and minute >= 50
    strategy.close_all()
`;

describe("labels, lines and boxes", () => {
  const draw = (body: string, head = 'indicator("t", overlay=true)') => runIndicator(closes(1, 3, 2, 5, 4, 6), `//@version=6\n${head}\n${body}\n`).drawings;

  it("draws label.new with its text, position, style and colors", () => {
    const d = draw('if barstate.islast\n    label.new(bar_index, high, "top", style = label.style_label_up, color = color.red, textcolor = color.white, size = size.small)');
    expect(d).toEqual([{ kind: "label", x1: 5, y1: 6, x2: 5, y2: 6, yloc: "price", text: "top", color: "#F23645", textcolor: "#FFFFFF", bgcolor: null, style: "style_label_up", size: "small", width: 1, extend: "none" }]);
  });

  it("keeps only the newest labels up to max_labels_count", () => {
    expect(draw("label.new(bar_index, close, str.tostring(close))", 'indicator("t", overlay=true, max_labels_count=2)').map((l) => l.text)).toEqual(["4", "6"]);
    expect(runIndicator(wave(80), `//@version=6\nindicator("t")\nlabel.new(bar_index, close)\n`).drawings).toHaveLength(50);
  });

  it("applies label.set_* calls, methods and label.delete", () => {
    const d = draw('var label l = label.new(bar_index, close, "a")\nl.set_xy(bar_index, close)\nlabel.set_text(l, str.tostring(bar_index))\nif bar_index == 2\n    x = label.new(bar_index, low, "gone")\n    label.delete(x)\nlabel.set_color(l, na)');
    expect(d).toMatchObject([{ kind: "label", x1: 5, y1: 6, text: "5", color: "" }]);
  });

  it("resolves yloc and xloc.bar_time to the bar", () => {
    const d = draw('if barstate.islast\n    label.new(time[1], na, "t", xloc = xloc.bar_time, yloc = yloc.abovebar)');
    expect(d[0]).toMatchObject({ x1: 4, y1: 4, yloc: "abovebar" });
  });

  it("draws line.new and box.new and reads them back", () => {
    const o = runIndicator(closes(1, 3, 2, 5), `//@version=6\nindicator("t", overlay=true)\nvar line ln = line.new(0, 1, 1, 3, color = color.blue, width = 2, style = line.style_dashed, extend = extend.right)\nline.set_xy2(ln, bar_index, close)\nvar b = box.new(0, 5, 1, 1, bgcolor = color.new(color.green, 80), text = "zone")\nb.set_right(bar_index)\nplot(line.get_price(ln, 1), "p")\nplot(box.get_right(b), "r")\n`);
    expect(o.drawings).toMatchObject([
      { kind: "line", x1: 0, y1: 1, x2: 3, y2: 5, color: "#2962FF", width: 2, style: "style_dashed", extend: "right" },
      { kind: "box", x1: 0, y1: 5, x2: 3, y2: 1, text: "zone", bgcolor: "#4CAF5033" },
    ]);
    expect(o.plots[1].values).toEqual([0, 1, 2, 3]);
  });

  it("loops over label.all", () => {
    expect(draw("label.new(bar_index, close)\nif barstate.islast\n    for l in label.all\n        label.delete(l)")).toEqual([]);
  });
});

describe("alertcondition and alert", () => {
  const run = (prices: number[]) => runIndicator(closes(...prices), `//@version=6\nindicator("t")\nalertcondition(close > 3, "Above 3", "close is {{close}}")\nalertcondition(close < 0)\nif close > 5\n    alert("big")\n`);

  it("reports the condition on the last two bars", () => {
    expect(run([1, 2, 4]).alerts).toEqual([
      { title: "Above 3", message: "close is {{close}}", prev: false, last: true },
      { title: "Alert 2", message: "", prev: false, last: false },
    ]);
    expect(run([1, 4, 4]).alerts[0]).toMatchObject({ prev: true, last: true });
    expect(run([4, 4, 1]).alerts[0]).toMatchObject({ prev: true, last: false });
  });

  it("collects alert() calls on the last bar only", () => {
    expect(run([6, 1, 2]).calls).toEqual([]);
    expect(run([1, 2, 6]).calls).toEqual(["big"]);
  });
});

describe("worker transfer", () => {
  it("reports survive structured clone", () => {
    const candles = wave(120);
    const pine = runPine(candles, script(`if bar_index % 10 == 0\n    strategy.entry("L", strategy.long)\nif bar_index % 10 == 5\n    strategy.close("L")`));
    const rules = backtest(candles, { entry: "close > sma(5)", exit: "close < sma(5)", stop_pct: null, target_pct: null });
    expect(pine.count).toBeGreaterThan(0);
    expect(structuredClone(pine)).toEqual(pine);
    expect(structuredClone(rules)).toEqual(rules);
  });
});

describe("user-defined types", () => {
  const PIVOT = 'type Pivot\n    int bar = na\n    float price\n    string kind = "high"\n';
  const typed = (body: string, name = "x", candles = closes(1, 2, 3)) => value(candles, PIVOT + body, name);
  const run6 = (body: string, name = "x", candles = closes(1, 2, 3)) => pineValues(candles, `//@version=6\nindicator("t")\n${PIVOT}${body}\n`, name);

  it("builds objects with positional and named arguments and field defaults", () => {
    const body = 'p = Pivot.new(bar_index, high)\nq = Pivot.new(price = low, kind = "low")\np.price := close * 2\nx = p.price + q.price\nk = q.kind == "low" and p.kind == "high" ? 1 : 0\nd = na(q.bar) ? 1 : 0\nb = p.bar';
    same(typed(body), [3, 6, 9]);
    same(typed(body, "k"), [1, 1, 1]);
    same(typed(body, "d"), [1, 1, 1]);
    same(typed(body, "b"), [0, 1, 2]);
    expect(checkPine('//@version=6\nindicator("t")\nexport type P\n    varip float v = 1.5\nx = P.new().v', "indicator")).toBeNull();
  });

  it("assigns references and copies shallowly", () => {
    const body = "a = Pivot.new(1, 1)\nb = a\nb.price := 5\nc = Pivot.copy(a)\nc.price := 7\nd = a.copy()\nd.price += 1\nx = a.price\ny = c.price\nz = d.price\ns = a == b ? 1 : 0\nt = a == c ? 1 : 0";
    same(typed(body, "x"), [5, 5, 5]);
    same(typed(body, "y"), [7, 7, 7]);
    same(typed(body, "z"), [6, 6, 6]);
    same(typed(body, "s"), [1, 1, 1]);
    same(typed(body, "t"), [0, 0, 0]);
  });

  it("treats na as a value of any type and fails on reading a field of na", () => {
    same(typed("var Pivot last = na\nx = na(last) ? -1 : last.price\nlast := Pivot.new(0, close)"), [-1, 1, 2]);
    expect(() => typed("Pivot p = na\nx = p.price")).toThrow("Line 8: cannot access the field 'price' of an na object");
    expect(() => typed("p = Pivot.new()\np := na\np.price := 1")).toThrow("Line 9: cannot access the field 'price' of an na object");
  });

  it("reads fields through chains, arrays and function results", () => {
    const body = "type Link\n    float v\n    Link next\na = Link.new(1)\nb = Link.new(2, a)\nx = b.next.v\nf() => Link.new(close)\ny = f().v\narr = array.new<Link>()\narr.push(b)\nz = arr.get(0).next.v + arr.get(0).v\narr.get(0).next.v := 9\nw = a.v\nlast = arr.last().next\nu = last.v\nfor l in arr\n    l.v += 1\nm = b.v";
    same(value(closes(1, 2, 3), body, "x"), [1, 1, 1]);
    same(value(closes(1, 2, 3), body, "y"), [1, 2, 3]);
    same(value(closes(1, 2, 3), body, "z"), [3, 3, 3]);
    same(value(closes(1, 2, 3), body, "w"), [9, 9, 9]);
    same(value(closes(1, 2, 3), body, "u"), [9, 9, 9]);
    same(value(closes(1, 2, 3), body, "m"), [3, 3, 3]);
  });

  it("supports compound field assignment", () => {
    same(typed("p = Pivot.new(0, 10)\np.price += close\np.price -= 1\np.price *= 2\np.price /= 4\np.bar += 3\nx = p.price + p.bar"), [8, 8.5, 9]);
  });

  it("keeps var objects across bars without rolling fields back, and [] returns the earlier reference", () => {
    same(typed("var p = Pivot.new(0, 0)\np.price += close\nx = p.price"), [1, 3, 6]);
    same(typed("o = Pivot.new(0, close)\nprev = o[1]\nx = na(prev) ? -1 : prev.price"), [-1, 1, 2]);
    same(typed("varip Pivot v = Pivot.new(0, 0)\nv.bar += 1\nx = v.bar"), [1, 2, 3]);
  });

  it("passes objects through typed parameters, return values and tuples", () => {
    const body = "mk(float v) => Pivot.new(bar_index, v)\ntwice(Pivot p) => p.price * 2\npair() => [Pivot.new(1, 10), Pivot.new(2, 20)]\n[a, b] = pair()\nPivot m = mk(close)\nx = twice(m) + a.price + b.price\nset(Pivot p, float v) =>\n    p.price := v\n    p\ny = set(m, 4).price + m.price";
    same(typed(body), [32, 34, 36]);
    same(typed(body, "y"), [8, 8, 8]);
  });

  it("calls methods on objects and arrays of objects, also as plain functions", () => {
    const body =
      "method bump(Pivot this, float by = 1) =>\n    this.price += by\n    this.price\ntype Zone\n    float top\nmethod size(Zone this) => this.top * 10\nmethod size(Pivot this) => this.price\nmethod lastPrice(array<Pivot> this) => this.size() > 0 ? this.last().price : na\np = Pivot.new(0, 10)\np.bump()\nx = p.bump(5)\ny = bump(p, 1)\nz = Zone.new(2).size() + p.size()\nps = array.new<Pivot>()\nps.push(p)\nw = ps.lastPrice() + ps.size()";
    same(typed(body), [16, 16, 16]);
    same(typed(body, "y"), [17, 17, 17]);
    same(typed(body, "z"), [37, 37, 37]);
    same(typed(body, "w"), [18, 18, 18]);
  });

  it("keeps int fields int for v5 division and divides fractionally in v6", () => {
    const body = "type T\n    int a\n    float b\nt = T.new(7, 7)\nx = t.a / 2\ny = t.b / 2";
    same(value(closes(1), body), [3]);
    same(value(closes(1), body, "y"), [3.5]);
    same(run6(body), [3.5, 3.5, 3.5]);
  });

  it("resolves fields before namespaces and leaves builtins and array methods alone", () => {
    same(typed('position = Pivot.new(0, 5)\nx = position.price + ta.sma(close, 1) + (position.top_right == "top_right" ? 10 : 0)'), [16, 17, 18]);
    same(typed("arr = array.new<Pivot>(2)\nc = arr.copy()\nx = c.size() + (na(arr.get(0)) ? 10 : 0)"), [12, 12, 12]);
    same(typed('strategy.entry("L", strategy.long)\nx = strategy.position_size'), [0, 1, 1]);
  });

  it("rolls var objects back inside request.security like plain var values", () => {
    const run = (body: string) => runIndicator(BARS, `//@version=6\nindicator("t")\n${PIVOT}${body}\n`, {}, { interval: "1d", symbol: "AAPL" }).plots[0].values;
    const udt = run('var p = Pivot.new(0, 0)\np.price += close\np.bar += 1\nplot(request.security(syminfo.tickerid, "W", p.price + p.bar))');
    expect(udt).toEqual(run('var float s = 0\ns += close\nvar int n = 0\nn += 1\nplot(request.security(syminfo.tickerid, "W", s + n))'));
    expect(udt.filter((v) => v !== null).length).toBeGreaterThan(100);
  });

  it.each([
    ['p = Pivot.new(1, 2, "x", 4)', "Line 7: Pivot.new takes at most 3 arguments"],
    ["p = Pivot.new(foo = 1)", "Line 7: Pivot has no field 'foo'"],
    ["p = Pivot.new()\nx = p.nope", "Line 8: Pivot has no field 'nope'"],
    ["p = Pivot.new()\np.nope := 1", "Line 8: Pivot has no field 'nope'"],
    ["p = Pivot.new()\nx = p.price[1]", "Line 8: the history operator [] cannot be used on a field of an object; assign the field to a variable first"],
    ["p = Pivot.new()\nx = p.wobble()", "Line 8: the method 'wobble' is not supported on Pivot"],
    ["p = Pivot.new()\np.price = 1", "Line 8: cannot assign to 'p.price'"],
    ["arr = array.new<Pivot>()\nx = arr.price", "Line 8: an array has no field 'price'"],
    ["type Q\n    flot v", "Line 8: unknown type 'flot'"],
    ["type Q\n    float v = close", "Line 8: the default value of the field 'v' must be a constant"],
    ["type Q\n    float v\n    int v", "Line 9: the field 'v' is already declared in Q"],
    ["type Pivot\n    float v", "Line 7: the type 'Pivot' is already declared"],
    ["if close > 1\n    type Q\n        float v", "Line 8: types must be declared at the top level"],
  ])("%s", (body, message) => {
    expect(error(PIVOT + body)).toBe(message);
  });

  it("tracks the last pivot in an array of objects", () => {
    const head = '//@version=6\nindicator("Pivots", overlay=true)\nph = ta.pivothigh(close, 1, 1)\npl = ta.pivotlow(close, 1, 1)\n';
    const src = `${head}type Pivot
    int bar
    float price
    bool isHigh
var pivots = array.new<Pivot>()
if not na(ph)
    pivots.push(Pivot.new(bar_index - 1, ph, true))
if not na(pl)
    pivots.push(Pivot.new(bar_index - 1, pl, false))
if pivots.size() > 3
    pivots.shift()
plot(pivots.size() > 0 ? pivots.last().price : na, "Last")
plot(pivots.size() > 0 ? pivots.last().bar : na, "Bar")
plot(pivots.size(), "Count")
`;
    const out = runIndicator(closes(1, 3, 1, 0, 2, 0, 4, 1), src);
    expect(out.plots.map((p) => p.title)).toEqual(["Last", "Bar", "Count"]);
    expect(out.plots[0].values).toEqual([null, null, 3, 3, 0, 2, 0, 4]);
    expect(out.plots[1].values).toEqual([null, null, 1, 1, 3, 4, 5, 6]);
    expect(out.plots[2].values).toEqual([0, 0, 1, 1, 2, 3, 3, 3]);
    const plain = `${head}var float lastp = na\nif not na(ph)\n    lastp := ph\nif not na(pl)\n    lastp := pl\nplot(lastp, "Last")\n`;
    expect(runIndicator(BARS, src).plots[0].values).toEqual(runIndicator(BARS, plain).plots[0].values);
  });
});
