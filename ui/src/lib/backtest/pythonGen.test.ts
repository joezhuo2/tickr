import { describe, expect, it } from "vitest";
import { FUNCTIONS, INDICATORS, DERIVED, type FnName } from "../options/strategy";
import { checkPython, PYTHON_SYSTEM, rulesToPython, stripFences } from "./pythonGen";

const base = { exit: "", stop_pct: null, target_pct: null };

describe("rulesToPython", () => {
  it("writes an RSI strategy with stops", () => {
    const py = rulesToPython({ ...base, entry: "rsi(14) < 30", exit: "rsi(14) > 70", stop_pct: 2, target_pct: 5 });
    expect(py).toContain("        rsi_14 = _rsi(c, 14)\n");
    expect(py.match(/rsi_14 = /g)).toHaveLength(1);
    expect(py).toContain("enter = {1: _arr((1.0 * (rsi_14 < 30)), n) == 1, -1: none}");
    expect(py).toContain("leave = {1: _arr((1.0 * (rsi_14 > 70)), n) == 1, -1: none}");
    expect(py).toContain("STOP_PCT = 2\nTARGET_PCT = 5");
    expect(py).toContain("def _smoothed(x, n, alpha):");
    expect(py).not.toContain("def _macd");
    expect(py).not.toContain("_session");
    expect(py).toContain("def signals(df: pd.DataFrame) -> pd.Series:");
    expect(py).toContain('if __name__ == "__main__":');
    expect(checkPython(py)).toEqual([]);
  });

  it("writes a both-sides crossover with session terms and the exchange clock", () => {
    const py = rulesToPython(
      { ...base, side: "both", entry: "crosses_above(ema(9), macd_signal(12, 26, 9)) and not time >= 1555", exit: "close < vwap", short_entry: "close / sma(20) - 1 < -0.05", short_exit: "" },
      { gmtoffset: -18000, open: 34200, close: 57600 },
    );
    expect(py).toContain("_cross(_arr(ema_9, n), _arr(macd_signal_12_26_9, n), True)");
    expect(py).toContain("macd_signal_12_26_9 = _macd(c, 12, 26, 9)[1]");
    expect(py).toContain('time = _session(t, h, l, c, v, "time")');
    expect(py).toContain("np.divide(c, sma_20)");
    expect(py).toContain("TIME_ZONE = None\nGMT_OFFSET = -18000\nSESSION_OPEN = 34200\nSESSION_CLOSE = 57600");
    expect(py).toContain("    t = _seconds(df)");
    expect(py).toContain("-1: _arr((1.0 * ((np.divide(c, sma_20) - 1) < (-0.05))), n) == 1}");
    expect(py).toContain("leave = {1: _arr((1.0 * (c < vwap)), n) == 1, -1: none}");
    expect(checkPython(py)).toEqual([]);
  });

  it("uses the exchange's time zone, and ignores a zone it cannot trust", () => {
    const rules = { ...base, entry: "time >= 930" };
    const at = (timezone: string) => rulesToPython(rules, { gmtoffset: -14400, open: 34200, close: 57600, timezone });
    expect(at("America/New_York")).toContain('TIME_ZONE = "America/New_York"\n');
    expect(at("America/New_York")).toContain("def _local(t):");
    expect(at('x"; import os')).toContain("TIME_ZONE = None\n");
  });

  it("puts a short-only strategy on the short side", () => {
    const py = rulesToPython({ ...base, side: "short", entry: "close < open", exit: "close > open" });
    expect(py).toContain("enter = {1: none, -1: _arr((1.0 * (c < o)), n) == 1}");
  });

  it("covers every indicator, function and session term", () => {
    const terms = [...INDICATORS.map((i) => `${i}(5)`), ...(Object.keys(FUNCTIONS) as FnName[]).map((f) => `${f}()`), ...DERIVED];
    const py = rulesToPython({ ...base, entry: terms.map((t) => `${t} > 0`).join(" or ") });
    expect(py).toContain("def _supertrend(");
    expect(py).toContain("def _adx(");
    expect(py).toContain('prev_close = _session(t, h, l, c, v, "prev_close")');
    expect(checkPython(py)).toEqual([]);
  });

  it("fails clearly on what it cannot express", () => {
    expect(() => rulesToPython({ ...base, entry: "" })).toThrow("entry rule");
    expect(() => rulesToPython({ ...base, entry: "close > or_high(15)", entry_stop: "or_high(15)" })).toThrow("entry stop");
    expect(() => rulesToPython({ ...base, entry: "close > 1", contract: { point: 50, tick: 0.25 } as never, stop_ticks: 8 })).toThrow("tick-based");
    expect(() => rulesToPython({ ...base, entry: "close >" })).toThrow(/^Entry: /);
  });
});

describe("python AI helpers", () => {
  it("system prompt states the contract", () => {
    expect(PYTHON_SYSTEM).toContain("def signals(df: pd.DataFrame) -> pd.Series");
    expect(PYTHON_SYSTEM).toContain("No lookahead");
  });

  it("strips markdown fences", () => {
    expect(stripFences("```python\nimport numpy as np\n```")).toBe("import numpy as np");
    expect(stripFences("Here:\n```py\nx = 1\n```\nDone")).toBe("x = 1");
    expect(stripFences("```\nx = 1")).toBe("x = 1");
    expect(stripFences("  x = 1\n")).toBe("x = 1");
  });

  it("flags unsafe or lookahead code", () => {
    const bad = `import os\nimport numpy as np, requests\nfrom sklearn.linear_model import X\ndf = open("a")\nx = df.close.shift(-1)\neval("1")\nos.system("x")\nimport subprocess`;
    const w = checkPython(bad);
    expect(w[0]).toContain("signals");
    expect(w.find((x) => x.startsWith("Imports"))).toBe("Imports os, requests, sklearn.linear_model, subprocess; only pandas, numpy, math, typing and sys are allowed");
    for (const s of ["shift(-n)", "open()", "requests", "os,", "subprocess", "eval()"]) expect(w.some((x) => x.includes(s))).toBe(true);
    expect(checkPython(`import math\nfrom typing import Any\ndef signals(df):\n    return df["open"].shift(1)`)).toEqual([]);
  });
});
