import { describe, expect, it } from "vitest";
import { amount, ago, alertSummary, alignTimes, axisTime, biasLabel, biasTone, byGain, candleAt, candlesCsv, change, compactMoney, confidenceLabel, direction, fullTime, netSentiment, newsDate, niceTicks, price, quarterLabel, ratingLabel, ratingTone, sentimentLabel, sentimentTone, sessionMove, signed, span, statTone, upside, volume } from "./format";
import { accelerator, display } from "./ui/hotkey";

it("labels hourly bars on long ranges with the date and exchange-local time", () => {
  const t = Date.UTC(2026, 9, 2, 14, 30) / 1000;
  for (const range of ["6mo", "ytd", "1y"]) {
    expect(axisTime(t, -4 * 3600, range, "60m")).toBe("Oct 2 10:30");
  }
  expect(axisTime(t, 0, "1y", "1d")).toBe("Oct 2026");
  expect(axisTime(t, 0, "1d", "60m")).toBe("14:30");
});

const key = (code: string, mods: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("technicals", () => {
  it("confidence labels follow the percent shown", () => {
    expect([100, 60, 59, 55, 35, 34, 0].map(confidenceLabel)).toEqual(["high", "high", "medium", "medium", "medium", "low", "low"]);
  });

  it("bias labels and tones", () => {
    expect(biasLabel("strong_bullish")).toBe("Strong bullish");
    expect(biasTone("strong_bearish")).toBe("down");
    expect(biasTone("bullish")).toBe("up");
    expect(biasTone("neutral")).toBe("flat");
  });

  it("aligns a refreshed chart to the analyzed candles by time", () => {
    // Chart gained a candle (40) after the analysis; 10 dropped off the front.
    expect(alignTimes([20, 30, 40], [10, 20, 30])).toEqual([1, 2, -1]);
  });
});

describe("format", () => {
  it("compact money uses the symbol's currency and never guesses one", () => {
    expect(compactMoney(2.5e9, "USD")).toBe("$2.5B");
    expect(compactMoney(2.5e9, "EUR")).toBe("€2.5B");
    expect(compactMoney(2.5e9, "CAD")).toBe("2.5B CAD");
    expect(compactMoney(2.5e9, null)).toBe("2.5B");
    expect(compactMoney(null, "USD")).toBe("—");
  });

  it("prices", () => {
    expect(price(333.024)).toBe("$333.02");
    expect(price(1234.5)).toBe("$1,234.50");
    expect(price(0.12345)).toBe("$0.1235");
    expect(price(12.5, "CAD")).toBe("12.50 CAD");
    expect(price(null)).toBe("—");
  });

  it("amounts of money stay in cents", () => {
    expect([amount(0), amount(0.4), amount(-1234.5), amount(-0.001), amount(0, "CAD"), amount(12.6, "JPY")]).toEqual(["$0.00", "$0.40", "−$1,234.50", "$0.00", "0.00 CAD", "¥13"]);
  });

  it("signed and change", () => {
    expect(signed(1.234)).toBe("+1.23");
    expect(signed(-1.5)).toBe("−1.50");
    expect(signed(-0.001)).toBe("+0.00");
    expect(change(3.62, 1.099)).toBe("+3.62 (+1.10%)");
    expect(change(null, 1)).toBe("—");
    expect(direction(-2)).toBe("down");
    expect(direction(0)).toBe("flat");
  });

  it("volume and span", () => {
    expect(volume(49875295)).toBe("49.9M");
    expect(volume(1.2e9)).toBe("1.2B");
    expect(volume(250_000_000)).toBe("250M");
    expect(volume(999)).toBe("999");
    expect(span(1, 2)).toBe("1.00 – 2.00");
  });

  it("times use the exchange offset", () => {
    // 2026-09-30 13:30:00 UTC = 09:30 EDT (-14400).
    const t = Date.UTC(2026, 8, 30, 13, 30) / 1000;
    expect(axisTime(t, -14400, "1d")).toBe("09:30");
    expect(axisTime(t, -14400, "5d")).toBe("Wed 09:30");
    expect(axisTime(t, -14400, "6mo")).toBe("Sep 30");
    expect(axisTime(t, -14400, "5y")).toBe("Sep 2026");
    expect(fullTime(t, -14400, "5m")).toBe("Wed Sep 30, 2026 09:30");
    expect(fullTime(t, -14400, "1d")).toBe("Wed Sep 30, 2026");
    expect(fullTime(t, -14400, "1mo")).toBe("Wed Sep 30, 2026");
    expect(newsDate(t, -14400)).toBe("Sep 30, 2026 09:30");
  });

  it("ago", () => {
    expect(ago(1000, 1030)).toBe("now");
    expect(ago(1000, 1000 + 5 * 60 + 9)).toBe("5m ago");
    expect(ago(1000, 1000 + 3 * 3600)).toBe("3h ago");
    expect(ago(1000, 1000 + 2 * 86400 + 5)).toBe("2d ago");
    expect(ago(2000, 1000)).toBe("now");
  });

  it("sentiment labels and tones", () => {
    expect(sentimentLabel("positive")).toBe("Positive");
    expect(sentimentLabel("negative")).toBe("Negative");
    expect(sentimentLabel("neutral")).toBe("Neutral");
    expect(sentimentTone("positive")).toBe("up");
    expect(sentimentTone("negative")).toBe("down");
    expect(sentimentTone("neutral")).toBe("flat");
  });

  it("nice ticks", () => {
    expect(niceTicks(0, 100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(329.4, 339.5)).toEqual([330, 335]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });
});

describe("hotkey", () => {
  it("displays Mac symbols on macOS only", () => {
    expect(display("Super+Shift+K", true)).toBe("⌘⇧K");
    expect(display("Ctrl+Alt+F12", true)).toBe("⌃⌥F12");
    expect(display("Ctrl+Alt+K", false)).toBe("Ctrl+Alt+K");
  });

  it("builds accelerators", () => {
    expect(accelerator(key("KeyK", { ctrlKey: true, altKey: true }))).toBe("Ctrl+Alt+K");
    expect(accelerator(key("Digit1", { metaKey: true, shiftKey: true }))).toBe("Shift+Super+1");
    expect(accelerator(key("F9"))).toBe("F9");
    expect(accelerator(key("ArrowUp", { altKey: true }))).toBe("Alt+Up");
  });

  it("rejects weak or modifier-only combos", () => {
    expect(accelerator(key("KeyK"))).toBeNull();
    expect(accelerator(key("KeyK", { shiftKey: true }))).toBeNull();
    expect(accelerator(key("ControlLeft", { ctrlKey: true }))).toBeNull();
  });
});

describe("analyst", () => {
  it("labels and tones ratings", () => {
    expect(ratingLabel("strong_buy")).toBe("Strong buy");
    expect(ratingLabel("outperform")).toBe("Outperform");
    expect(ratingLabel(null)).toBe("—");
    expect(ratingTone("buy")).toBe("up");
    expect(ratingTone("underperform")).toBe("down");
    expect(ratingTone("hold")).toBe("flat");
  });

  it("computes upside", () => {
    expect(upside(110, 100)).toBeCloseTo(10);
    expect(upside(90, 100)).toBeCloseTo(-10);
    expect(upside(null, 100)).toBeNull();
    expect(upside(100, 0)).toBeNull();
  });
});

describe("watchlist", () => {
  it("uses the extended session when there is one", () => {
    expect(sessionMove({ price: 100, change_pct: 1.5, extended: null })).toEqual({ price: 100, pct: 1.5 });
    expect(sessionMove({ price: 100, change_pct: 1.5, extended: { price: 98, change_pct: -2 } })).toEqual({ price: 98, pct: -2 });
  });

  it("sorts by gain, unknown last", () => {
    const pct: Record<string, number | null> = { A: -1, B: 3, C: null, D: 0.5, E: undefined as unknown as null };
    expect(byGain(["A", "B", "C", "D", "E"], (s) => pct[s])).toEqual(["B", "D", "A", "C", "E"]);
  });
});

describe("earnings", () => {
  it("labels fiscal quarters", () => {
    expect(quarterLabel("4Q2025")).toBe("Q4 FY2025");
    expect(quarterLabel("odd")).toBe("odd");
  });

  it("finds the candle a report falls in", () => {
    const t = [100, 200, 300];
    expect(candleAt(t, 99)).toBe(-1);
    expect(candleAt(t, 100)).toBe(0);
    expect(candleAt(t, 250)).toBe(1);
    expect(candleAt(t, 399)).toBe(2);
    expect(candleAt(t, 400)).toBe(-1);
    expect(candleAt([], 100)).toBe(-1);
  });
});

describe("stats", () => {
  it("colors only signed change values", () => {
    expect(statTone("52w change", "34.15%")).toBe("up");
    expect(statTone("Revenue growth (yoy)", "-2.10%")).toBe("down");
    expect(statTone("YTD return", "0.00%")).toBe("flat");
    expect(statTone("Market cap", "-5.08T")).toBe("flat");
    expect(statTone("5y avg return", "N/A")).toBe("flat");
  });
});

describe("exports", () => {
  it("writes candles as CSV with a header", () => {
    expect(candlesCsv([{ t: 0, o: 1, h: 2, l: 0.5, c: 1.5, v: 100 }])).toBe(
      "time,open,high,low,close,volume\n1970-01-01T00:00:00.000Z,1,2,0.5,1.5,100",
    );
    expect(candlesCsv([])).toBe("time,open,high,low,close,volume");
  });
});

describe("netSentiment", () => {
  it("nets positive against negative", () => {
    expect(netSentiment(["positive", "neutral"])).toBe("positive");
    expect(netSentiment(["negative", "negative", "positive"])).toBe("negative");
    expect(netSentiment(["positive", "negative"])).toBe("neutral");
    expect(netSentiment([])).toBe("neutral");
  });
});

describe("alertSummary", () => {
  const base = { direction: "below" as const, level: 5, reference: null };
  it("describes each kind", () => {
    expect(alertSummary({ ...base, kind: "price", level: 1500.5 })).toBe("At or below 1,500.5");
    expect(alertSummary({ ...base, kind: "price", direction: "above" })).toBe("At or above 5");
    expect(alertSummary({ ...base, kind: "day_percent" })).toBe("Down 5% today");
    expect(alertSummary({ ...base, kind: "day_percent", direction: "above" })).toBe("Up 5% today");
    expect(alertSummary({ ...base, kind: "armed_percent" })).toBe("Down 5% since armed");
    expect(alertSummary({ ...base, kind: "armed_percent", reference: 100 })).toBe("Down 5% since armed at 100");
    expect(alertSummary({ ...base, kind: "trail_percent", level: 3, reference: 198.1 })).toBe("Falls 3% from high 198.1");
    expect(alertSummary({ ...base, kind: "trail_percent", direction: "above" })).toBe("Rises 5% from low");
    expect(alertSummary({ ...base, kind: "trail_amount", level: 2, reference: 50 })).toBe("Falls 2 from high 50");
  });

  it("describes event kinds", () => {
    expect(alertSummary({ ...base, kind: "earnings_days", level: 3 })).toBe("Earnings within 3 days");
    expect(alertSummary({ ...base, kind: "dividend_days", level: 1 })).toBe("Ex-dividend within 1 day");
    expect(alertSummary({ ...base, kind: "market_open" })).toBe("Market opens");
    expect(alertSummary({ ...base, kind: "market_close" })).toBe("Market closes");
    expect(alertSummary({ ...base, kind: "rel_volume", level: 2.5 })).toBe("Relative volume at or above 2.5x");
    expect(alertSummary({ ...base, kind: "news" })).toBe("New headline");
  });
});

it("shows four figures of prices far below a cent", () => {
  expect([0.0000071141, 0.00012, 0.0042, 0, 12.5].map((v) => price(v))).toEqual(["$0.000007114", "$0.0001200", "$0.0042", "$0.0000", "$12.50"]);
});
