import { describe, expect, it } from "vitest";
import { combineWants } from "./live";

describe("combineWants", () => {
  it("merges every view on screen without repeats", () => {
    expect(combineWants([
      { kind: "list", symbols: ["AAPL", "MU"] },
      { kind: "grid", symbols: ["qqq"] },
      { kind: "grid", symbols: ["QQQ", ""] },
      { kind: "chart", symbols: ["MU"] },
      { kind: "tape", symbols: ["BTC-USD"] },
    ])).toEqual({ chart: "MU", grid: ["QQQ"], list: ["AAPL", "MU"], tape: ["BTC-USD"] });
  });
  it("is empty when nothing is shown", () => {
    expect(combineWants([])).toEqual({ chart: "", grid: [], list: [], tape: [] });
  });
});
