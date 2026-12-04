import { describe, expect, it } from "vitest";
import { checkPine } from "./pine";
import { CONSTANT_NAMES, completionAt, FUNCTIONS, hintAt, KEYWORD_NAMES, maskCode, VARIABLES } from "./pineComplete";

const HEAD = '//@version=6\nstrategy("t")\n';
const bad = (msg: string | null) => msg !== null && /not supported|undeclared|unknown|not defined|is not a|undefined variable/i.test(msg);

const labels = (src: string, caret = src.length) => completionAt(src, caret)?.items.map((i) => i.label) ?? [];
const at = (src: string) => {
  const c = src.indexOf("|");
  return [src.replace("|", ""), c] as const;
};
const hint = (s: string) => {
  const [src, c] = at(s);
  return hintAt(src, c);
};

describe("built-in names are accepted by the interpreter", () => {
  it("detects names it does not know", () => {
    expect(bad(checkPine(`${HEAD}x = ta.nope()`, "strategy"))).toBe(true);
    expect(bad(checkPine(`${HEAD}x = nopevar`, "strategy"))).toBe(true);
    expect(bad(checkPine(`${HEAD}x = matrix.new_float()`, "strategy"))).toBe(true);
  });

  it("functions", () => {
    const skip = new Set(["indicator", "strategy", "library", "runtime.error"]);
    const rejected = FUNCTIONS.filter((n) => !skip.has(n) && bad(checkPine(`${HEAD}x = ${n}()`, "strategy")));
    expect(rejected).toEqual([]);
  });

  it("variables and constants", () => {
    const rejected = [...VARIABLES, ...CONSTANT_NAMES].filter((n) => bad(checkPine(`${HEAD}x = ${n}`, "strategy")));
    expect(rejected).toEqual([]);
  });

  it("keywords parse as part of real scripts", () => {
    expect(KEYWORD_NAMES).toContain("if");
    expect(KEYWORD_NAMES).not.toContain("matrix");
    expect(checkPine(`${HEAD}s = 0.0\nfor i = 0 to 3 by 1\n    s += i\nif true and not false\n    s := 1\n`, "strategy")).toBeNull();
  });
});

describe("maskCode", () => {
  it("blanks strings and comments, keeping length", () => {
    const src = 'a = "x(y" // c(\nb = \'q\\\'(\'';
    const m = maskCode(src);
    expect(m).toHaveLength(src.length);
    expect(m).not.toContain("(");
    expect(m.startsWith('a = "   "')).toBe(true);
  });
});

describe("completionAt", () => {
  it("lists prefix matches before substring matches", () => {
    const l = labels("plo");
    expect(l[0]).toBe("plot");
    expect(l).toContain("plotshape");
    const l2 = labels("ema");
    expect(l2.indexOf("ta.ema")).toBeGreaterThanOrEqual(0);
    expect(labels("cl")[0]).toBe("close");
  });

  it("completes members after a dot", () => {
    const [src, c] = at("x = ta.|");
    const r = completionAt(src, c)!;
    expect(r.from).toBe(c);
    const names = r.items.map((i) => i.label);
    expect(names).toContain("ema");
    expect(names).toContain("crossover");
    expect(names).not.toContain("ta.ema");
    expect(r.items.find((i) => i.label === "ema")!.insert).toBe("ema(");
    expect(labels("y = ta.cro")).toEqual(["cross", "crossover", "crossunder"]);
    expect(labels("syminfo.")).toContain("tickerid");
    expect(labels("strategy.commission.")).toEqual(["percent", "cash_per_order", "cash_per_contract"]);
    expect(labels("strategy.")).toContain("commission");
  });

  it("offers script identifiers", () => {
    const src = "//@version=6\nindicator('t')\nlengthFast = 5\nmyFn(a, b) =>\n    a + b\ntype Pt\n    float px\nle";
    const l = labels(src);
    expect(l[0]).toBe("lengthFast");
    expect(labels(`${src.slice(0, -2)}my`)).toContain("myFn");
    expect(labels(`${src.slice(0, -2)}P`)).toContain("Pt");
    expect(labels(`${src.slice(0, -2)}Pt.`)).toEqual(["new"]);
  });

  it("stays closed in strings, comments and after other words", () => {
    expect(completionAt('x = "plo', 8)).toBeNull();
    expect(completionAt("x = 1 // plo", 12)).toBeNull();
    expect(completionAt("x = 1 ", 6)).toBeNull();
    expect(completionAt("x = #FF00", 9)).toBeNull();
    expect(completionAt("x = foo().cl", 12)).toBeNull();
  });

  it("completes mid-line and caps results", () => {
    const [src, c] = at("plot(cl|ose)");
    expect(completionAt(src, c)!.items[0].label).toBe("close");
    expect(completionAt("a", 1)!.items.length).toBeLessThanOrEqual(60);
  });
});

describe("hintAt", () => {
  it("shows the signature with the current argument", () => {
    const h = hint("x = ta.ema(close, |")!;
    expect(h.name).toBe("ta.ema");
    expect(h.params).toEqual(["source", "length"]);
    expect(h.active).toBe(1);
    expect(h.ret).toBe("series float");
    expect(hint("ta.ema(|")!.active).toBe(0);
  });

  it("ignores commas in nested calls, brackets and strings", () => {
    expect(hint("ta.ema(math.max(1, 2), |")!.active).toBe(1);
    expect(hint('str.contains("a,b", |')!.active).toBe(1);
    expect(hint("ta.ema([1, 2, 3], |")!.active).toBe(1);
    expect(hint("ta.ema(math.max(1, |2)")!.name).toBe("math.max");
    expect(hint("ta.ema(math.max(1, 2)|")!.name).toBe("ta.ema");
  });

  it("follows named arguments and windows long signatures", () => {
    const h = hint("plot(close, title=\"x\", color=|")!;
    expect(h.params[h.active]).toBe("color?");
    const w = hint("plot(close, linewidth=1, offset=|")!;
    expect(w.params).toHaveLength(6);
    expect(w.params[w.active]).toBe("offset?");
    expect(w.before).toBe(true);
    expect(w.after).toBe(true);
  });

  it("covers user functions, constructors and methods", () => {
    const h = hint("f(a, b) =>\n    a\nx = f(1, |")!;
    expect(h.params).toEqual(["a", "b"]);
    expect(h.active).toBe(1);
    expect(hint("type Pt\n    float px\n    float py\nq = Pt.new(1, |")!.params).toEqual(["px", "py"]);
    const m = hint("a = array.new_float()\na.push(|")!;
    expect(m.params).toEqual(["value"]);
  });

  it("returns nothing for unknown calls, grouping and keywords", () => {
    expect(hint("foo(|")).toBeNull();
    expect(hint("x = (1 + |")).toBeNull();
    expect(hint("if (|")).toBeNull();
    expect(hint("ta.ema(close, 3)|")).toBeNull();
    expect(hint('x = "ta.ema(|"')).toBeNull();
  });
});
