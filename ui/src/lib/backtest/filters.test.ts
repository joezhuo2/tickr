import { describe, expect, it } from "vitest";
import { backtest, parameters, withParam, type Rules } from "./backtest";
import { addFilter, applyFilters, filtered, filtersError, PRESETS, restoreFilters, withFilterParam, type Filter } from "./filters";
import { check } from "../options/strategy";
import type { Candle } from "../types";

const base: Rules = { entry: "close > sma(3)", exit: "close < sma(3)", stop_pct: null, target_pct: null };
const f = (id: number, expr: string, applies: Filter["applies"] = "both", on = true): Filter => ({ id, label: `f${id}`, expr, on, applies });

describe("filters", () => {
  it("every preset is a valid condition", () => {
    for (const p of PRESETS) expect(check(p.expr), p.expr).toBeNull();
  });

  it("ands active filters onto the entry for its side", () => {
    const fs = [f(1, "rsi(14) < 70", "long"), f(2, "rsi(14) > 30", "short"), f(3, "volume > 0"), f(4, "close > 1", "both", false)];
    expect(applyFilters(base, fs).entry).toBe("(close > sma(3)) and (rsi(14) < 70) and (volume > 0)");
    expect(applyFilters({ ...base, side: "short" }, fs).entry).toBe("(close > sma(3)) and (rsi(14) > 30) and (volume > 0)");
    const both = applyFilters({ ...base, side: "both", short_entry: "close < 5 or close > 9" }, fs);
    expect(both.entry).toBe("(close > sma(3)) and (rsi(14) < 70) and (volume > 0)");
    expect(both.short_entry).toBe("(close < 5 or close > 9) and (rsi(14) > 30) and (volume > 0)");
    expect(check(both.short_entry!)).toBeNull();
  });

  it("leaves rules alone with no active or valid filters, or an empty entry", () => {
    expect(applyFilters(base, [f(1, "close >", "both"), f(2, "close > 1", "both", false)])).toEqual(base);
    expect(applyFilters({ ...base, entry: "" }, [f(1, "close > 1")]).entry).toBe("");
    expect(filtered(base, [f(1, "close > 1", "short")])).toBe(false);
    expect(filtered(base, [f(1, "close > 1")])).toBe(true);
  });

  it("reports the first broken active filter", () => {
    expect(filtersError([f(1, "close >", "both", false), f(2, "rsi(14) <")])).toMatch(/^Filter f2: /);
    expect(filtersError([f(1, "close > 1")])).toBeNull();
  });

  it("blocks entries in the backtest", () => {
    const candles: Candle[] = [1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4].map((c, i) => ({ t: i * 60, o: c, h: c, l: c, c, v: i < 8 ? 100 : 1 }));
    const all = backtest(candles, base).count;
    const some = backtest(candles, applyFilters(base, [f(1, "volume > 50")])).count;
    expect(all).toBeGreaterThan(some);
  });

  it("exposes filter numbers to the sweep and writes them back", () => {
    const fs = [f(1, "rsi(14) < 70"), f(2, "volume > volume_sma(20)", "short")];
    const params = parameters(applyFilters(base, fs));
    expect(params.map((p) => p.label)).toEqual(["Entry: sma(3)", "Entry: rsi(14)", "Entry: 70", "Exit: sma(3)"]);
    const own = withFilterParam(base, fs, "entry:0", 5);
    expect(own.rules.entry).toBe("close > sma(5)");
    const next = withFilterParam(base, fs, "entry:2", 65);
    expect(next.rules).toBe(base);
    expect(next.filters[0].expr).toBe("rsi(14) < 65");
    expect(next.filters[1]).toBe(fs[1]);
    expect(applyFilters(next.rules, next.filters).entry).toBe(withParam(applyFilters(base, fs), "entry:2", 65).entry);
  });

  it("adds with fresh ids and restores saved lists defensively", () => {
    const list = addFilter(addFilter([], PRESETS[0]), PRESETS[2]);
    expect(list.map((x) => [x.id, x.on])).toEqual([[1, true], [2, true]]);
    expect(restoreFilters("x")).toEqual([]);
    expect(restoreFilters([null, { expr: 5 }, { id: 3, expr: "close > 1", applies: "up", on: false }, { id: 3, expr: "close > 2" }])).toEqual([
      { id: 3, label: "", expr: "close > 1", on: false, applies: "both" },
      { id: 4, label: "", expr: "close > 2", on: true, applies: "both" },
    ]);
  });
});
