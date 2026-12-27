import { describe, expect, it } from "vitest";
import { capMessages, cardParams, MAX_USER, parseStrategist, readMessages, riskReward, strategistPrompt, strategistUser, withCardParam, type ChatMsg } from "./strategist";

const CARD = { name: "RSI dip", side: "long", entry: "rsi(14) < 30", exit: "rsi(14) > 70", stop_pct: 2, target_pct: 5, sizing: { mode: "cash", value: 5000 }, rationale: "Buy oversold dips." };

describe("strategist", () => {
  it("prompt describes the expression language", () => {
    expect(strategistPrompt()).toContain("crosses_above");
    expect(strategistPrompt()).toContain('"card"');
  });

  it("restores a stored chat and drops junk", () => {
    const parsed = parseStrategist(JSON.stringify({ reply: "Here", card: CARD }), "AAPL");
    if (!parsed.ok) throw new Error(parsed.error);
    const chat: ChatMsg[] = [{ role: "user", text: "dip" }, { role: "assistant", ...parsed.value }];
    expect(readMessages(JSON.parse(JSON.stringify(chat)))).toEqual(chat);
    expect(readMessages([null, 4, { role: "user" }, { role: "assistant", text: "x", card: { sizing: 1 } }])).toEqual([{ role: "assistant", text: "x", card: null }]);
    expect(readMessages({ length: 2 })).toEqual([]);
  });

  it("parses a card and defaults the instrument to the chart symbol", () => {
    const p = parseStrategist(JSON.stringify({ reply: "Here you go", card: CARD }), "AAPL");
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.value.text).toBe("Here you go");
    expect(p.value.card).toMatchObject({ instrument: "AAPL", entry: "rsi(14) < 30", sizing: { mode: "cash", value: 5000 }, short_entry: "" });
  });

  it("accepts a plain reply with no card", () => {
    const p = parseStrategist('{"reply":"Which timeframe?","card":null}', "AAPL");
    expect(p).toEqual({ ok: true, value: { text: "Which timeframe?", card: null } });
  });

  it("rejects invalid expressions, sizing and fields", () => {
    expect(parseStrategist(JSON.stringify({ card: { ...CARD, entry: "foo(3) > 1" } }), "X")).toMatchObject({ ok: false, error: expect.stringContaining("Entry") });
    expect(parseStrategist(JSON.stringify({ card: { ...CARD, sizing: { mode: "percent", value: 150 } } }), "X").ok).toBe(false);
    expect(parseStrategist(JSON.stringify({ card: { ...CARD, leverage: 3 } }), "X").ok).toBe(false);
    expect(parseStrategist("{}", "X").ok).toBe(false);
  });

  it("derives parameters, risk:reward and edits numbers", () => {
    const p = parseStrategist(JSON.stringify({ card: { ...CARD, instrument: "msft" } }), "AAPL");
    if (!p.ok || !p.value.card) throw new Error("no card");
    const c = p.value.card;
    expect(c.instrument).toBe("MSFT");
    expect(cardParams(c).map((x) => x.value)).toEqual([14, 30, 14, 70]);
    expect(riskReward(c)).toBe("1 : 2.5");
    expect(riskReward({ stop_pct: null, target_pct: 5 })).toBe("–");
    const e = withCardParam(c, "entry:1", 25);
    expect(e.entry).toBe("rsi(14) < 25");
    expect(e.name).toBe("RSI dip");
  });

  it("folds history into the user text and trims oldest turns to fit", () => {
    const hist: ChatMsg[] = Array.from({ length: 40 }, (_, i) => (i % 2 ? { role: "assistant", text: "x".repeat(400), card: null } : { role: "user", text: `q${i}` }));
    const u = strategistUser(hist, "make it tighter", { symbol: "AAPL", interval: "5m" });
    expect(u.length).toBeLessThanOrEqual(MAX_USER);
    expect(u).toContain("Chart symbol: AAPL");
    expect(u).toContain("Chart interval: 5m");
    expect(u.endsWith("User: make it tighter")).toBe(true);
    expect(u).not.toContain("User: q0\n");
    expect(capMessages(hist)).toHaveLength(20);
    const s = strategistUser(hist, "go", { symbol: "AAPL" }, "Saved runs on this symbol");
    expect(s.length).toBeLessThanOrEqual(MAX_USER);
    expect(s).toContain("Chart symbol: AAPL\nSaved runs on this symbol\n");
  });
});
