import { describe, expect, it } from "vitest";
import { aiReady, alertPrompt, cachedWhy, extractJson, parseAlerts, parseScreen, parseStrategy, parseWhy, screenPrompt, storeWhy, strategyPrompt, whyUser, WHY_TTL, type Parsed } from "./aiAssist";
import { FIELDS, SECTORS } from "./market/screener";

const ok = <T>(p: Parsed<T>): T => {
  if (!p.ok) throw new Error(p.error);
  return p.value;
};
const err = <T>(p: Parsed<T>): string => {
  if (p.ok) throw new Error("expected an error");
  return p.error;
};

describe("aiReady", () => {
  it("needs a base URL and the feature's own or the master model", () => {
    expect(aiReady(null, "ask")).toBe(false);
    expect(aiReady({ base_url: " ", model: "m" }, "ask")).toBe(false);
    expect(aiReady({ base_url: "http://h/v1", model: " " }, "ask")).toBe(false);
    expect(aiReady({ base_url: "http://h/v1", model: "", why_model: "w" }, "why")).toBe(true);
    expect(aiReady({ base_url: "http://h/v1", model: "", why_model: "w" }, "strategist")).toBe(false);
    expect(aiReady({ base_url: "http://h/v1", model: "", news_model: "n" }, "ask")).toBe(false);
    expect(aiReady({ base_url: "http://h/v1", model: "m", optimizer_model: " " }, "optimizer")).toBe(true);
  });
  it("needs no base URL for Claude or ChatGPT", () => {
    expect(aiReady({ provider: "claude", base_url: "", model: "m" }, "ask")).toBe(true);
    expect(aiReady({ provider: "chatgpt", base_url: " ", model: "m" }, "ask")).toBe(true);
    expect(aiReady({ provider: "chatgpt", base_url: "", model: " " }, "ask")).toBe(false);
    expect(aiReady({ provider: "openai_compatible", base_url: "", model: "m" }, "ask")).toBe(false);
  });
});

describe("extractJson", () => {
  it("reads plain, fenced and prose-wrapped objects", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Sure! Here it is: {"a":{"b":2}} Hope that helps.')).toEqual({ a: { b: 2 } });
    expect(extractJson('Use {curly} braces: {"a":1}')).toEqual({ a: 1 });
  });
  it("rejects replies without valid JSON", () => {
    expect(() => extractJson("no json here")).toThrow(/no JSON/);
    expect(() => extractJson("{not: json}")).toThrow(/not valid JSON/);
    expect(() => extractJson("{" + " ".repeat(30_000) + "}")).toThrow(/too long/);
  });
});

describe("parseScreen", () => {
  it("parses valid rules, normalising sector case", () => {
    const rules = ok(parseScreen('{"rules":[{"kind":"market_cap","op":"above","value":10},{"kind":"change","op":"below","value":-3},{"kind":"rel_volume","op":"between","value":1.5,"value2":5},{"kind":"sector","op":"any","values":["technology","Energy"]}]}'));
    expect(rules).toEqual([
      { kind: "market_cap", op: "above", value: 10 },
      { kind: "change", op: "below", value: -3 },
      { kind: "rel_volume", op: "between", value: 1.5, value2: 5 },
      { kind: "sector", op: "any", value: 0, values: ["Technology", "Energy"] },
    ]);
  });
  it("reads code-fenced replies", () => {
    expect(ok(parseScreen('```json\n{"rules":[{"kind":"rsi","op":"below","value":30}]}\n```'))).toHaveLength(1);
  });
  it("rejects unknown fields, operators and out-of-range values", () => {
    expect(err(parseScreen('{"rules":[{"kind":"float","op":"above","value":1}]}'))).toMatch(/unknown field "float"/);
    expect(err(parseScreen('{"rules":[{"kind":"price","op":"is","value":1}]}'))).toMatch(/cannot use "is"/);
    expect(err(parseScreen('{"rules":[{"kind":"rsi","op":"above","value":150}]}'))).toMatch(/not a valid rule/);
    expect(err(parseScreen('{"rules":[{"kind":"price","op":"above","value":1e12}]}'))).toMatch(/out of range/);
    expect(err(parseScreen('{"rules":[{"kind":"price","op":"above","value":"10"}]}'))).toMatch(/must be a number/);
    expect(err(parseScreen('{"rules":[{"kind":"price","op":"above","value":10,"script":"x"}]}'))).toMatch(/unknown field "script"/);
    expect(err(parseScreen('{"rules":[{"kind":"price","op":"above","value":10,"value2":20}]}'))).toMatch(/second value/);
    expect(err(parseScreen('{"rules":[{"kind":"sector","op":"is","values":["Mars"]}]}'))).toMatch(/unknown sector/);
    expect(ok(parseScreen('{"rules":[{"kind":"pattern","op":"any","values":["Hammer","double_bottom"]}]}'))).toEqual([{ kind: "pattern", op: "any", value: 0, values: ["hammer", "double_bottom"] }]);
    expect(err(parseScreen('{"rules":[{"kind":"pattern","op":"is","values":["moon"]}]}'))).toMatch(/unknown pattern/);
    expect(err(parseScreen('{"rules":[{"kind":"sector","op":"is","values":["Energy","Utilities"]}]}'))).toMatch(/not a valid rule/);
    expect(err(parseScreen('{"rules":[],"extra":1}'))).toMatch(/unknown field "extra"/);
    expect(err(parseScreen('{"rules":[]}'))).toMatch(/could not express/);
    expect(err(parseScreen('{"__proto__":{"x":1},"rules":[]}'))).toMatch(/unknown field/);
    expect(err(parseScreen(`{"rules":[${Array(11).fill('{"kind":"price","op":"above","value":1}').join(",")}]}`))).toMatch(/At most 10/);
    expect(err(parseScreen('{"rules":[1]}'))).toMatch(/must be a JSON object/);
  });
  it("lists every field, op and sector in the prompt", () => {
    const p = screenPrompt();
    for (const f of FIELDS) expect(p).toContain(`${f.key}:`);
    for (const s of SECTORS) expect(p).toContain(s);
  });
});

describe("parseAlerts", () => {
  it("parses quote and indicator alerts", () => {
    const list = ok(parseAlerts('Here you go:\n{"alerts":[{"symbol":"nvda","kind":"price","direction":"above","level":150},{"symbol":"NVDA","condition":"crosses_below(rsi(14), 30)"},{"kind":"market_open"}]}'));
    expect(list).toEqual([
      { type: "quote", symbol: "NVDA", kind: "price", direction: "above", level: 150 },
      { type: "condition", symbol: "NVDA", expr: "crosses_below(rsi(14), 30)" },
      { type: "quote", symbol: null, kind: "market_open", direction: "above", level: 0 },
    ]);
  });
  it("rejects hostile or invalid alerts", () => {
    expect(err(parseAlerts('{"alerts":[{"kind":"crypto","level":1}]}'))).toMatch(/unknown kind/);
    expect(err(parseAlerts('{"alerts":[{"kind":"price","direction":"above","level":-5}]}'))).toMatch(/out of range/);
    expect(err(parseAlerts('{"alerts":[{"kind":"earnings_days","level":2.5}]}'))).toMatch(/whole number of days/);
    expect(err(parseAlerts('{"alerts":[{"kind":"news","level":3}]}'))).toMatch(/takes no level/);
    expect(err(parseAlerts('{"alerts":[{"kind":"price","direction":"sideways","level":5}]}'))).toMatch(/direction/);
    expect(err(parseAlerts('{"alerts":[{"symbol":"<script>","kind":"price","direction":"above","level":5}]}'))).toMatch(/not a ticker/);
    expect(err(parseAlerts('{"alerts":[{"condition":"fetch(1)"}]}'))).toMatch(/condition: Unknown name/);
    expect(err(parseAlerts('{"alerts":[{"condition":"rsi(14) < 30","webhook":"http://x"}]}'))).toMatch(/unknown field "webhook"/);
    expect(err(parseAlerts(`{"alerts":[{"condition":"${"close > 1 and ".repeat(30)}close > 1"}]}`))).toMatch(/longer than 200/);
    expect(err(parseAlerts('{"alerts":[{"kind":"day_percent","direction":"below","level":500}]}'))).toMatch(/out of range/);
    expect(err(parseAlerts('{"alerts":[]}'))).toMatch(/could not express/);
  });
  it("names every kind and the strategy syntax in the prompt", () => {
    const p = alertPrompt();
    expect(p).toContain("trail_percent");
    expect(p).toContain("crosses_above(a, b)");
    expect(p).toContain("macd(12, 26, 9)");
  });
});

describe("parseStrategy", () => {
  it("parses rules with defaults", () => {
    expect(ok(parseStrategy('```\n{"entry":"crosses_above(sma(20), sma(50))","exit":"close < sma(50)","stop_pct":5}\n```'))).toEqual({
      entry: "crosses_above(sma(20), sma(50))",
      exit: "close < sma(50)",
      entry_stop: "",
      side: "long",
      short_entry: "",
      short_exit: "",
      stop_pct: 5,
      target_pct: null,
    });
    expect(ok(parseStrategy('{"entry":"rsi(14) < 30","side":"both","short_entry":"rsi(14) > 70","entry_stop":"or_high(15)"}')).short_entry).toBe("rsi(14) > 70");
  });
  it("rejects invalid strategies", () => {
    expect(err(parseStrategy('{"entry":"rsi(14) <"}'))).toMatch(/^Entry:/);
    expect(err(parseStrategy('{"entry":"close"}'))).toMatch(/true\/false/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","entry_stop":"close > 1"}'))).toMatch(/Entry stop price/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","side":"sideways"}'))).toMatch(/Unknown side/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","side":"both"}'))).toMatch(/needs a short entry/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","short_entry":"rsi(14) > 70"}'))).toMatch(/need side "both"/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","stop_pct":0}'))).toMatch(/between 0 and 100/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","target_pct":250}'))).toMatch(/out of range/);
    expect(err(parseStrategy('{"entry":"rsi(14) < 30","capital":1e9}'))).toMatch(/unknown field "capital"/);
    expect(err(parseStrategy('{"entry":""}'))).toMatch(/could not express/);
    expect(err(parseStrategy("[1,2]"))).toMatch(/no JSON object|must be a JSON object/);
  });
  it("prompt carries the side list and syntax", () => {
    expect(strategyPrompt()).toContain('"long"|"short"|"both"');
    expect(strategyPrompt()).toContain("vwap");
  });
});

describe("why is it moving", () => {
  const heads = [
    { title: "Chipmaker beats estimates", publisher: "Wire", published: 1_790_000_000, link: "a" },
    { title: "Analyst upgrade", publisher: "", published: 1_790_000_100, link: "b" },
  ];
  it("builds the user message from on-screen headlines only", () => {
    const u = whyUser("NVDA", 3.214, heads);
    expect(u).toContain("Stock: NVDA");
    expect(u).toContain("+3.21%");
    expect(u).toContain("1. [Wire, ");
    expect(u).toContain("2. [unknown source, ");
    expect(whyUser("NVDA", null, heads)).toContain("unknown");
  });
  it("parses the summary and the headlines it used", () => {
    const r = ok(parseWhy('{"summary":"Earnings beat.","headlines":[1,1]}', heads));
    expect(r).toEqual({ summary: "Earnings beat.", used: [heads[0]] });
    expect(ok(parseWhy('{"summary":"Unclear."}', heads)).used).toEqual([]);
  });
  it("rejects bad summaries", () => {
    expect(err(parseWhy('{"summary":"x","headlines":[3]}', heads))).toMatch(/out of range/);
    expect(err(parseWhy('{"summary":"x","headlines":[1.5]}', heads))).toMatch(/whole number/);
    expect(err(parseWhy('{"summary":""}', heads))).toMatch(/no summary/);
    expect(err(parseWhy(`{"summary":"${"x".repeat(1300)}"}`, heads))).toMatch(/longer than/);
    expect(err(parseWhy('{"summary":"x","links":["http://evil"]}', heads))).toMatch(/unknown field/);
  });
  it("caches per symbol for a few minutes", () => {
    const r = { summary: "s", used: [], model: "m", at: 1000 };
    storeWhy("AAPL", r);
    expect(cachedWhy("AAPL", 1000 + WHY_TTL - 1)).toBe(r);
    expect(cachedWhy("AAPL", 1000 + WHY_TTL)).toBeNull();
    expect(cachedWhy("MSFT", 1000)).toBeNull();
  });
});
