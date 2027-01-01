import { describe, expect, it } from "vitest";
import { checkPine, pineInputs, pineKind, pineLibraryName, pineSecurityRequests, pineValues, runIndicator, runPine, type PineContext } from "./pine";
import { tableLayout } from "./pineTable";
import type { Candle } from "../types";

const bar = (t: number, o: number, h: number, l: number, c: number, v = 1): Candle => ({ t, o, h, l, c, v });
const flat = (t: number, p: number) => bar(t, p, p, p, p);
const closes = (...p: number[]) => p.map((x, i) => flat(i * 86_400, x));
const ind = (body: string) => `//@version=6\nindicator("t")\n${body}\n`;
const last = (cs: Candle[], body: string, name = "x", ctx: PineContext = {}) => pineValues(cs, ind(body), name, ctx).at(-1);
const nan = (v: unknown) => (typeof v === "number" && Number.isNaN(v) ? null : v);

describe("enums", () => {
  const ENUM = 'enum Side\n    up = "Going up"\n    down\n    flat = "Sideways"\n';

  it("compares, switches and prints enum fields", () => {
    const body = `${ENUM}s = close > open ? Side.up : close < open ? Side.down : Side.flat\nx = switch s\n    Side.up => 1\n    Side.down => -1\n    => 0\nup = s == Side.up and s != Side.down\nname = str.tostring(s)\nother = str.tostring(Side.down)`;
    const cs = [bar(0, 1, 2, 0, 2), bar(86_400, 2, 2, 0, 1), flat(172_800, 1)];
    expect(pineValues(cs, ind(body), "x")).toEqual([1, -1, 0]);
    expect(pineValues(cs, ind(body), "up")).toEqual([true, false, false]);
    expect(pineValues(cs, ind(body), "name")).toEqual(["Going up", "down", "Sideways"]);
    expect(last(cs, body, "other")).toBe("down");
  });

  it("works as field, parameter and declared types", () => {
    const body = `${ENUM}type Sig\n    Side side = Side.flat\nisUp(Side s) => s == Side.up\nSide v = Side.up\ng = Sig.new()\nx = isUp(v) and g.side == Side.flat ? 1 : 0`;
    expect(last(closes(1, 2), body)).toBe(1);
  });

  it("reads input.enum as a dropdown of titles", () => {
    const body = `${ENUM}side = input.enum(Side.down, "Side")\nx = side == Side.up ? 1 : side == Side.down ? -1 : 0\nplot(x)`;
    expect(pineInputs(ind(body), "indicator")).toEqual([{ id: "side", title: "Side", type: "enum", defval: "down", options: ["Going up", "down", "Sideways"] }]);
    expect(runIndicator(closes(1, 2), ind(body)).plots[0].values).toEqual([-1, -1]);
    expect(runIndicator(closes(1, 2), ind(body), { side: "Going up" }).plots[0].values).toEqual([1, 1]);
    expect(runIndicator(closes(1, 2), ind(body), { side: "bogus" }).plots[0].values).toEqual([-1, -1]);
    const limited = `${ENUM}side = input.enum(Side.up, options = [Side.up, Side.flat])\nplot(1)`;
    expect(pineInputs(ind(limited), "indicator")[0].options).toEqual(["Going up", "Sideways"]);
  });
});

describe("matrices", () => {
  const M = "m = matrix.new<float>(2, 2, 0)\nm.set(0, 0, 1)\nmatrix.set(m, 0, 1, 2)\nm.set(1, 0, 3)\nm.set(1, 1, 4)\n";
  const cs = closes(1);

  it("does linear algebra", () => {
    expect(last(cs, `${M}x = m.det()`)).toBeCloseTo(-2);
    expect(last(cs, `${M}x = matrix.trace(m)`)).toBe(5);
    expect(last(cs, `${M}x = m.inv().get(0, 0)`)).toBeCloseTo(-2);
    expect(last(cs, `${M}x = m.mult(m).get(1, 1)`)).toBe(22);
    expect(last(cs, `${M}x = m.pow(3).get(0, 0)`)).toBe(37);
    expect(last(cs, `${M}x = m.transpose().get(0, 1)`)).toBe(3);
    expect(last(cs, `${M}x = m.rank()`)).toBe(2);
    expect(last(cs, `${M}x = matrix.sum(m, 1).get(1, 1) + m.diff(m).get(0, 0)`)).toBe(5);
    expect(last(cs, `${M}a = m.mult(array.from(1.0, 1.0))\nx = a.get(1)`)).toBe(7);
    expect(last(cs, `${M}x = matrix.kron(m, m).get(3, 3)`)).toBe(16);
    expect(last(cs, "s = matrix.new<float>(2, 2, 1)\nx = na(s.inv()) ? 1 : 0")).toBe(1);
  });

  it("reshapes, slices and reports", () => {
    expect(last(cs, `${M}m.add_row(2, array.from(5.0, 6.0))\nr = m.remove_row(0)\nx = r.get(1) * 100 + m.rows() * 10 + m.columns()`)).toBe(222);
    expect(last(cs, `${M}m.add_col(0)\nc = m.remove_col(2)\nx = c.get(1) * 10 + m.elements_count()`)).toBe(44);
    expect(last(cs, `${M}x = m.avg() + m.min() + m.max() + m.median()`)).toBe(2.5 + 1 + 4 + 2.5);
    expect(last(cs, `${M}x = m.submatrix(1, 2, 0, 2).get(0, 1)`)).toBe(4);
    expect(last(cs, `${M}m.reshape(1, 4)\nx = m.get(0, 3) * 10 + m.rows()`)).toBe(41);
    expect(last(cs, `${M}m.swap_rows(0, 1)\nm.swap_columns(0, 1)\nx = m.get(0, 0)`)).toBe(4);
    expect(last(cs, `${M}m.reverse()\nx = m.get(0, 0) * 10 + m.get(1, 1)`)).toBe(41);
    expect(last(cs, `${M}m.sort(1, order.descending)\nx = m.get(0, 1)`)).toBe(4);
    expect(last(cs, `${M}o = m.copy()\no.fill(9)\nm.concat(o)\nx = m.rows() * 10 + m.get(3, 1)`)).toBe(49);
    expect(last(cs, `${M}x = str.tostring(m)`)).toBe("[1, 2]\n[3, 4]");
    expect(last(cs, `${M}t = 0.0\nfor row in m\n    t += row.sum()\nx = t`)).toBe(10);
    expect(last(cs, "i = matrix.new<float>(2, 2, 0)\ni.set(0, 0, 1)\ni.set(1, 1, 1)\nx = i.is_identity() and i.is_square() and i.is_symmetric() and i.is_diagonal() and not i.is_zero() ? 1 : 0")).toBe(1);
    expect(last(cs, "matrix<int> m = matrix.new<int>(1, 3, 7)\nx = m.get(0, 2)")).toBe(7);
  });

  it("raises clear errors", () => {
    expect(() => last(cs, `${M}x = m.get(2, 0)`)).toThrow("Line 8: matrix.get: row 2 is out of bounds (2 rows)");
    expect(() => last(cs, `${M}m.reshape(1, 4)\nx = m.det()`)).toThrow("Line 9: matrix.det needs a square matrix but found 1x4");
    expect(() => last(cs, `${M}x = m.mult(matrix.new<float>(3, 1, 0)).get(0, 0)`)).toThrow("Line 8: matrix.mult: a 2x2 matrix cannot be multiplied by a 3x1 matrix");
    expect(checkPine(ind(`${M}x = m.pinv()`), "indicator")).toBe("Line 8: matrix.pinv() is not supported");
  });
});

describe("maps", () => {
  it("keeps insertion order and supports the map functions", () => {
    const body = 'm = map.new<string, float>()\nm.put("a", 1)\nm.put("b", 2)\nm.put("a", 3)\nprev = m.put("c", 4)\nsz = m.size()\nga = m.get("a")\nhas = m.contains("b") and not map.contains(m, "z")\nremoved = m.remove("b")\nkeys = str.tostring(m.keys())\nvals = str.tostring(map.values(m))\ntotal = 0.0\nfor [k, v] in m\n    total += v\ncnt = 0\nfor k in m.keys()\n    cnt += 1\nc2 = m.copy()\nc2.put("z", 1)\nsz2 = m.size()\no = map.new<string, float>()\no.put("q", 9)\nm.put_all(o)\nall = str.tostring(m.keys())\nm2 = m.copy()\nm2.clear()\nempty = m2.size()\nmissing = m.get("nope")';
    const v = (name: string) => nan(last(closes(1), body, name));
    expect([v("prev"), v("sz"), v("ga"), v("has"), v("removed"), v("keys"), v("vals"), v("total"), v("cnt"), v("sz2"), v("all"), v("empty"), v("missing")]).toEqual([null, 3, 3, true, 2, "[a, c]", "[3, 4]", 7, 2, 2, "[a, c, q]", 0, null]);
  });

  it("stores objects and persists with var", () => {
    const body = "type P\n    float v\nvar m = map.new<int, P>()\nm.put(bar_index, P.new(close))\nx = m.size() * 100 + m.get(0).v";
    expect(last(closes(5, 6, 7), body)).toBe(305);
  });

  it("errors on na maps", () => {
    expect(() => last(closes(1), "map<string, float> m = na\nx = m.size()")).toThrow("Line 4: map.size: the map is na");
  });
});

describe("tables", () => {
  const T = 'var t = table.new(position.top_right, 2, 2, bgcolor = color.white, border_width = 1, frame_color = color.gray, frame_width = 2)\nif barstate.islast\n    t.cell(0, 0, "Close", text_color = color.red, text_halign = text.align_left, text_size = size.small)\n    table.cell(t, 1, 0, str.tostring(close))\n    t.cell_set_bgcolor(1, 0, color.green)\n    table.cell(t, 0, 1, "merged", tooltip = "tip")\n    table.merge_cells(t, 0, 1, 1, 1)\n    t.set_position(position.bottom_center)\n';

  it("exposes the final table state", () => {
    const out = runIndicator(closes(1, 2, 3), ind(T));
    expect(out.tables).toEqual([
      {
        position: "bottom_center",
        columns: 2,
        rows: 2,
        bgcolor: "#FFFFFF",
        bordercolor: null,
        borderwidth: 1,
        framecolor: "#787B86",
        framewidth: 2,
        cells: [
          { column: 0, row: 0, colspan: 1, rowspan: 1, text: "Close", bgcolor: null, textcolor: "#F23645", size: "small", halign: "left", valign: "center", width: 0, height: 0, tooltip: "" },
          { column: 1, row: 0, colspan: 1, rowspan: 1, text: "3", bgcolor: "#4CAF50", textcolor: null, size: "normal", halign: "center", valign: "center", width: 0, height: 0, tooltip: "" },
          { column: 0, row: 1, colspan: 2, rowspan: 1, text: "merged", bgcolor: null, textcolor: null, size: "normal", halign: "center", valign: "center", width: 0, height: 0, tooltip: "tip" },
        ],
      },
    ]);
  });

  it("clears and deletes", () => {
    expect(runIndicator(closes(1), ind(`${T}if barstate.islast\n    t.clear(0, 0, 1, 0)`)).tables[0].cells.map((c) => c.text)).toEqual(["merged"]);
    expect(runIndicator(closes(1), ind(`${T}if barstate.islast\n    table.delete(t)`)).tables).toEqual([]);
    expect(runIndicator(closes(1), ind("plot(close)")).tables).toEqual([]);
  });

  it("lays tables out at their position in the pane", () => {
    const t = runIndicator(closes(1), ind('t = table.new(position.bottom_right, 2, 1, border_width = 2)\nt.cell(0, 0, "a")\nt.cell(1, 0, "b")')).tables[0];
    const box = { l: 0, t: 0, r: 200, b: 100 };
    const L = tableLayout(t, () => [20, 10], box);
    expect([L.x, L.y, L.width, L.height]).toEqual([152, 84, 42, 10]);
    expect(L.rect(t.cells[1])).toEqual({ x: 174, y: 84, w: 20, h: 10 });
    const mid = tableLayout({ ...t, position: "middle_center" }, () => [20, 10], box);
    expect([mid.x, mid.y]).toEqual([79, 45]);
    const top = tableLayout({ ...t, position: "top_left" }, () => [20, 10], box);
    expect([top.x, top.y]).toEqual([6, 6]);
  });

  it("rejects cells outside the table", () => {
    expect(() => runIndicator(closes(1), ind('t = table.new(position.top_left, 2, 1)\nt.cell(2, 0, "x")'))).toThrow("Line 4: table.cell: column 2 is out of bounds (the table has 2 columns)");
    expect(() => runIndicator(closes(1), ind("t = table.new(position.top_left, 0, 1)"))).toThrow("Line 3: table.new: the number of columns must be a whole number of at least 1");
  });
});

describe("recursion", () => {
  it("stops nested loops that would freeze the window", () => {
    const src = '//@version=5\nindicator("t")\ns = 0\nfor i = 0 to 900000\n    for j = 0 to 900000\n        s += 1\nplot(s)';
    expect(() => runIndicator(closes(1), src)).toThrow(/Line 5: the loops ran more than 100,000,000 times in total/);
  }, 30_000);

  it("runs self and mutual recursion", () => {
    const body = "fact(n) => n <= 1 ? 1 : n * fact(n - 1)\nfib(n) => n < 2 ? n : fib(n - 1) + fib(n - 2)\nisEven(n) => n == 0 ? true : isOdd(n - 1)\nisOdd(n) => n == 0 ? false : isEven(n - 1)\nx = fact(5) * 1000 + fib(10) + (isEven(10) ? 0.5 : 0)";
    expect(last(closes(1, 2), body)).toBe(120_055.5);
  });

  it("caps the depth with a clear error", () => {
    expect(() => last(closes(1), "f(n) => f(n + 1)\nx = f(0)")).toThrow("Line 3: f called itself more than 500 levels deep");
    expect(last(closes(1), "f(n) => n <= 0 ? 0 : 1 + f(n - 1)\nx = f(400)")).toBe(400);
  });
});

describe("libraries", () => {
  const UTILS = '//@version=6\nlibrary("Utils")\nexport enum Mode\n    fast\n    slow = "Slow mode"\nexport type Pair\n    float a\n    float b\nexport const float SCALE = 2.0\nexport double(float x) => x * SCALE\nexport method total(Pair p) => p.a + p.b\nhelper(x) => x + 1\nexport bump(x) => helper(x)\n';
  const OUTER = '//@version=6\nlibrary("Outer")\nimport someone/Utils/3 as ut\nexport quad(float v) => ut.double(ut.double(v))\n';
  const libraries = { Utils: UTILS, Outer: OUTER };

  it("imports functions, types, enums, methods and constants", () => {
    const body = 'import joe/Utils/1 as u\np = u.Pair.new(1, 2)\nu.Pair q = u.Pair.new(3, 4)\nm = u.Mode.slow\nx = u.double(close) + p.total() * 10 + u.bump(1) * 100 + u.SCALE * 1000 + q.total() * 10000\nname = str.tostring(m)';
    expect(last(closes(5), body, "x", { libraries })).toBe(10 + 30 + 200 + 2000 + 70_000);
    expect(last(closes(5), body, "name", { libraries })).toBe("Slow mode");
  });

  it("defaults the alias to the library name and resolves nested imports", () => {
    expect(last(closes(3), "import Utils\nx = Utils.double(close)", "x", { libraries })).toBe(6);
    expect(last(closes(3), "import Outer as o\nx = o.quad(close)", "x", { libraries })).toBe(12);
    expect(last(closes(3), "import x/utils/1 as u\nx = u.double(close)", "x", { libraries })).toBe(6);
  });

  it("works in strategies when the context carries the libraries", () => {
    const src = '//@version=6\nstrategy("s")\nimport Utils as u\nif close > u.SCALE\n    strategy.entry("L", strategy.long)';
    expect(checkPine(src)).toMatch(/the library 'Utils' was not found/);
    expect(checkPine(src, "strategy", { libraries })).toBeNull();
    expect(runPine(closes(1, 3, 4), src, {}, { libraries }).count).toBe(1);
  });

  it("reports missing, cyclic and broken libraries", () => {
    const A = '//@version=6\nlibrary("A")\nimport B as b\nexport f(x) => x';
    const B = '//@version=6\nlibrary("B")\nimport A as a\nexport g(x) => x';
    expect(checkPine(ind("import A as a"), "indicator", { libraries: { A, B } })).toBe("Line 3: in the library 'A': Line 3: the library imports form a cycle: A -> B -> A");
    expect(checkPine(ind("import Bad as b\nx = b.f(1)"), "indicator", { libraries: { Bad: '//@version=6\nlibrary("Bad")\nexport f(x) => nope' } })).toBe("Line 3: in the library 'Bad': Line 3: 'nope' is not defined or not supported");
    expect(checkPine(ind("import Ind as i"), "indicator", { libraries: { Ind: ind("plot(close)") } })).toBe("Line 3: in the library 'Ind': Line 1: 'Ind' is not a library; it must declare library(\"Ind\")");
  });

  it("recognises library scripts", () => {
    expect(pineKind(UTILS)).toBe("library");
    expect(pineLibraryName(UTILS)).toBe("Utils");
    expect(pineLibraryName(ind("plot(close)"))).toBeNull();
    expect(checkPine(UTILS, "indicator")).toBeNull();
    expect(checkPine(UTILS, "library")).toBeNull();
    expect(checkPine(UTILS)).toBe("Line 2: library() scripts cannot be backtested; declare the script with strategy()");
    expect(() => runIndicator(closes(1), UTILS)).toThrow("a library cannot run on its own");
  });
});

describe("request.security on other symbols", () => {
  const H = 3_600;
  const chart = [0, 1, 2].flatMap((d) => [0, 1, 2].map((h) => flat(d * 86_400 + (14 + h) * H, 10 + d * 3 + h)));
  const daily = [0, 1, 2].map((d) => flat(d * 86_400 + 14 * H, 100 + d));
  const ctx: PineContext = { symbol: "AAPL", interval: "1h", timezone: "America/New_York", security: { "MSFT|1D": daily, "SPY|60": chart.map((c) => ({ ...c, c: c.c * 2 })) } };
  const plot = (expr: string, c: PineContext = ctx) => runIndicator(chart, ind(`plot(${expr})`), {}, c).plots[0].values;

  it("aligns another symbol's bars without lookahead", () => {
    expect(plot('request.security("NASDAQ:MSFT", "D", close)')).toEqual([null, null, 100, 100, 100, 101, 101, 101, 102]);
    expect(plot('request.security("MSFT", "D", close, lookahead = barmerge.lookahead_on)')).toEqual([100, 100, 100, 101, 101, 101, 102, 102, 102]);
    expect(plot('request.security("MSFT", "D", close, gaps = barmerge.gaps_on)')).toEqual([null, null, 100, null, null, 101, null, null, 102]);
    expect(plot('request.security("SPY", "", close)')).toEqual(chart.map((c) => c.c * 2));
    expect(plot('request.security("MSFT", "D", ta.sma(close, 2))')).toEqual([null, null, null, null, null, 100.5, 100.5, 100.5, 101.5]);
  });

  it("lists the symbols a script requests", () => {
    const src = ind('s = input.symbol("SPY", "Symbol")\na = request.security("NASDAQ:MSFT", "D", close)\nb = request.security(s, "", close)\nc = request.security(syminfo.tickerid, "D", close)\nd = request.security("msft", "1D", open)\nplot(a)');
    expect(pineSecurityRequests(src, {}, { symbol: "AAPL", interval: "1h" })).toEqual([
      { symbol: "MSFT", timeframe: "1D" },
      { symbol: "SPY", timeframe: "60" },
    ]);
    expect(pineSecurityRequests(src, { s: "QQQ" }, { symbol: "AAPL", interval: "1h" })[1]).toEqual({ symbol: "QQQ", timeframe: "60" });
    expect(pineSecurityRequests(ind("plot(close)"))).toEqual([]);
    expect(() => pineSecurityRequests(ind('x = request.security(close > 1 ? "A" : "B", "D", close)'), {}, { symbol: "AAPL" })).toThrow('Line 3: the symbol of request.security must be a string such as "AAPL", syminfo.tickerid or an input.symbol() value');
  });

  it("raises errors for missing data and lower timeframes", () => {
    expect(() => plot('request.security("IBM", "D", close)')).toThrow("Line 3: request.security has no candles for 'IBM' on the 1D timeframe; tickr could not load that symbol");
    expect(() => plot('request.security("MSFT", "5", close)')).toThrow("Line 3: request.security on a lower timeframe ('5') than the chart is not supported");
  });
});

describe("logs", () => {
  it("collects formatted messages on indicators and strategies", () => {
    const body = 'log.info("bar {0}", bar_index)\nif bar_index == 1\n    log.warning("careful")\nlog.error("close {0,number,#.0}", close)';
    const out = runIndicator(closes(4, 5), ind(body));
    expect(out.logs).toEqual([
      { level: "info", bar: 0, time: 0, message: "bar 0" },
      { level: "error", bar: 0, time: 0, message: "close 4.0" },
      { level: "info", bar: 1, time: 86_400_000, message: "bar 1" },
      { level: "warning", bar: 1, time: 86_400_000, message: "careful" },
      { level: "error", bar: 1, time: 86_400_000, message: "close 5.0" },
    ]);
    const r = runPine(closes(1, 2), '//@version=6\nstrategy("s")\nlog.info("hi")');
    expect(r.logs?.map((l) => l.message)).toEqual(["hi", "hi"]);
    expect(runIndicator(closes(1), ind("plot(close)")).logs).toEqual([]);
  });

  it("keeps the newest 1,000", () => {
    const logs = runIndicator(closes(...Array.from({ length: 2_500 }, (_, i) => i)), ind('log.info("{0}", bar_index)')).logs;
    expect(logs.length).toBe(1_000);
    expect(logs[0].bar).toBe(1_500);
    expect(logs.at(-1)!.bar).toBe(2_499);
  });
});

describe("profiler", () => {
  const src = ind("a = ta.sma(close, 2)\nif close > 1\n    b = close * 2\nplot(a)");

  it("times each executed line when asked", () => {
    const out = runIndicator(closes(1, 2, 3), src, {}, { profile: true });
    expect(out.profile!.map((p) => [p.line, p.calls])).toEqual([
      [3, 3],
      [4, 3],
      [5, 2],
      [6, 3],
    ]);
    expect(out.profile!.every((p) => p.ms >= 0)).toBe(true);
    expect(runIndicator(closes(1, 2, 3), src).profile).toBeUndefined();
    expect(runPine(closes(1, 2), '//@version=6\nstrategy("s")\nx = close', {}, { profile: true }).profile).toEqual([{ line: 3, ms: expect.any(Number), calls: 2 }]);
  });

  it("only reports the user's lines when libraries are imported", () => {
    const libraries = { L: '//@version=6\nlibrary("L")\nexport f(x) =>\n    y = x + 1\n    y * 2\n' };
    const out = runIndicator(closes(1, 2), ind("import L as l\nplot(l.f(close))"), {}, { profile: true, libraries });
    expect(out.profile!.map((p) => p.line)).toEqual([4]);
  });
});
