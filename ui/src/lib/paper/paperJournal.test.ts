import { describe, expect, it } from "vitest";
import { newAccount, type Account } from "./paper";
import { allTags, filterByTag, journalKey, journalPrefix, journalRows, newPositionKeys, tagStats, type Journal } from "./paperJournal";

function account(): Account {
  return {
    ...newAccount(),
    positions: [{ symbol: "MSFT", qty: -5, avg_price: 400, entry_costs: 0, opened: 300 }],
    trades: [
      { id: 1, symbol: "AAPL", direction: "long", qty: 10, entry_price: 100, exit_price: 110, pnl: 100, costs: 0, opened: 100, closed: 150 },
      { id: 2, symbol: "AAPL", direction: "long", qty: 10, entry_price: 110, exit_price: 105, pnl: -50, costs: 0, opened: 200, closed: 250 },
      { id: 3, symbol: "NVDA", direction: "short", qty: 2, entry_price: 150, exit_price: 140, pnl: 20, costs: 0, opened: 210, closed: 260 },
    ],
  };
}

const journal: Journal = {
  entries: [
    { key: "AAPL:100", note: "clean break", tags: ["breakout"], snapshots: [{ file: "1-0.png", at: 100, label: "entry" }] },
    { key: "AAPL:200", note: "", tags: ["breakout", "late"], snapshots: [] },
    { key: "MSFT:300", note: "fade", tags: ["reversal"], snapshots: [] },
    { key: "GONE:1", note: "orphan", tags: ["old"], snapshots: [] },
  ],
};

describe("paper journal", () => {
  it("joins open positions and closed trades with their entries, newest first", () => {
    const rows = journalRows(account(), journal);
    expect(rows.map((r) => r.id)).toEqual(["open:MSFT", "trade:3", "trade:2", "trade:1"]);
    expect(rows[0]).toMatchObject({ key: "MSFT:300", open: true, direction: "short", qty: 5, pnl: null, tags: ["reversal"] });
    expect(rows[3]).toMatchObject({ note: "clean break", snapshots: [{ file: "1-0.png" }] });
    expect(rows[1]).toMatchObject({ note: "", tags: [], snapshots: [] });
    expect(allTags(rows)).toEqual(["breakout", "late", "reversal"]);
  });

  it("filters by tag and computes per-tag stats from closed trades only", () => {
    const rows = journalRows(account(), journal);
    expect(filterByTag(rows, "breakout").map((r) => r.id)).toEqual(["trade:2", "trade:1"]);
    expect(filterByTag(rows, "")).toHaveLength(4);
    expect(tagStats(rows)).toEqual([
      { tag: "breakout", trades: 2, winRate: 0.5, pnl: 50 },
      { tag: "late", trades: 1, winRate: 0, pnl: -50 },
    ]);
  });

  it("finds newly opened positions, but not on the first look", () => {
    const a = account();
    expect(newPositionKeys(null, a)).toEqual([]);
    expect(newPositionKeys([], a)).toEqual(["MSFT:300"]);
    expect(newPositionKeys([journalKey("MSFT", 300)], a)).toEqual([]);
  });
});

describe("account scoped keys", () => {
  it("keeps the first account's keys and prefixes the others", () => {
    expect(journalKey("AAPL", 5)).toBe("AAPL:5");
    expect(journalKey("AAPL", 5, 1)).toBe("AAPL:5");
    expect(journalKey("AAPL", 5, 3)).toBe("a3/AAPL:5");
    expect(journalPrefix("AAPL", 3)).toBe("a3/AAPL:");
  });
});
