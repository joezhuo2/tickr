import { describe, expect, it } from "vitest";
import { addStrategy, cleanStrategies, removeStrategy, updateStrategy } from "./strategyLib";

describe("strategy library", () => {
  it("keeps every saved strategy and the whole script", () => {
    const pine = "x".repeat(150_000);
    let list = addStrategy([], { name: "First", mode: "pine", pine }).list;
    for (let i = 0; i < 250; i++) list = addStrategy(list, { name: `S${i}` }).list;
    const back = cleanStrategies(JSON.parse(JSON.stringify(list)));
    expect([back.length, back[0].name, back[0].pine.length]).toEqual([251, "First", 150_000]);
  });

  it("cleans stored strategies and repairs bad fields", () => {
    const list = cleanStrategies([
      { id: 3, name: " Cross ", symbol: "AAPL", mode: "rules", rules: { entry: "close > sma(50)", exit: "", stop_pct: 2, target_pct: "x", side: "both", sizing: { mode: "cash", value: 500 } }, stage: "optimize", stats: { total_return: 4, sharpe: null, max_drawdown: 2, count: 9 } },
      { id: 3, mode: "pine", pine: "//@version=5", inputs: { len: 20, bad: {}, on: true }, stage: "nope", stats: { total_return: "1" } },
      "junk",
    ]);
    expect(list.map((s) => s.id)).toEqual([3, 4, 5]);
    expect(list[0]).toMatchObject({ name: "Cross", stage: "optimize", rules: { entry: "close > sma(50)", stop_pct: 2, target_pct: null, side: "both", sizing: { mode: "cash", value: 500 } }, stats: { sharpe: null, count: 9 } });
    expect(list[1]).toMatchObject({ name: "Strategy 4", mode: "pine", rules: null, inputs: { len: 20, on: true }, stage: "build", stats: null });
    expect(list[2]).toMatchObject({ mode: "rules", rules: null, active: false });
    expect(cleanStrategies({})).toEqual([]);
  });

  it("adds, updates and removes by id", () => {
    const a = addStrategy([], { name: "One", mode: "pine", pine: "x", stage: "optimize" });
    expect(a.id).toBe(1);
    const b = addStrategy(a.list, { name: "Two" });
    expect(b.id).toBe(2);
    expect(b.list[1]).toMatchObject({ name: "Two", stage: "build", mode: "rules" });
    const c = updateStrategy(b.list, 1, { stage: "ready", active: true });
    expect(c[0]).toMatchObject({ id: 1, name: "One", stage: "ready", active: true });
    expect(c[1]).toBe(b.list[1]);
    expect(removeStrategy(c, 1).map((s) => s.id)).toEqual([2]);
  });
});
