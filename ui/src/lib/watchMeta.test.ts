import { describe, expect, it } from "vitest";
import {
  composeRows,
  decomposeRows,
  emptyMeta,
  exportCsv,
  exportText,
  flagRank,
  importMessage,
  mergeImported,
  moveItem,
  nextDividerId,
  parseSymbolList,
  planImport,
  renameList,
  splitCsvLine,
  validSymbol,
  withDividers,
  withFlag,
  withNote,
  type WatchDivider,
} from "./watchMeta";

const div = (id: number, name: string, before: string): WatchDivider => ({ id, name, before });

describe("rows", () => {
  it("places dividers before their symbol and orphans at the end", () => {
    const rows = composeRows(["A", "B", "C"], [div(1, "Tech", "B"), div(2, "Gone", "X"), div(1, "Dup", "A")]);
    expect(rows.map((r) => (r.kind === "symbol" ? r.symbol : r.divider.name))).toEqual(["A", "Tech", "B", "C", "Gone"]);
  });
  it("round trips and re-anchors after a move", () => {
    const rows = composeRows(["A", "B", "C"], [div(1, "S", "B")]);
    expect(decomposeRows(rows)).toEqual({ symbols: ["A", "B", "C"], dividers: [div(1, "S", "B")] });
    const moved = decomposeRows(moveItem(rows, 1, 3));
    expect(moved).toEqual({ symbols: ["A", "B", "C"], dividers: [div(1, "S", "")] });
    const sym = decomposeRows(moveItem(rows, 0, 2));
    expect(sym).toEqual({ symbols: ["B", "A", "C"], dividers: [div(1, "S", "B")] });
  });
  it("moves items and ignores bad indexes", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 0, 9)).toEqual(["b", "a"]);
  });
});

describe("meta edits", () => {
  it("sets and clears flags and notes", () => {
    let m = withFlag(emptyMeta(), "AAPL", "red");
    m = withNote(m, "AAPL", "  watch\n earnings ");
    expect(m.flags.AAPL).toBe("red");
    expect(m.notes.AAPL).toBe("watch earnings");
    m = withNote(withFlag(m, "AAPL", null), "AAPL", " ");
    expect(m).toEqual(emptyMeta());
  });
  it("ranks flags in palette order", () => {
    expect(flagRank("red")! > flagRank("purple")!).toBe(true);
    expect(flagRank(undefined)).toBeUndefined();
  });
  it("manages divider lists", () => {
    let m = withDividers(emptyMeta(), "Tech", [div(3, "A", "")]);
    expect(nextDividerId(m)).toBe(4);
    expect(nextDividerId(emptyMeta())).toBe(1);
    m = renameList(m, "Tech", "Chips");
    expect(Object.keys(m.dividers)).toEqual(["Chips"]);
    expect(renameList(m, "Chips", null).dividers).toEqual({});
    expect(withDividers(m, "Chips", []).dividers).toEqual({});
  });
});

describe("import", () => {
  it("validates symbols", () => {
    for (const s of ["AAPL", "BRK-B", "^GSPC", "EURUSD=X", "7203.T", "BTC-USD"]) expect(validSymbol(s)).toBe(true);
    for (const s of ["", "CSV:QQQ", "A B", "^", "TOO-LONG-SYMBOL-NAME-X1"]) expect(validSymbol(s)).toBe(false);
  });
  it("parses plain text lists", () => {
    expect(parseSymbolList("aapl\nMSFT, nvda;$tsla\n\n bad! ")).toEqual({
      rows: ["AAPL", "MSFT", "NVDA", "TSLA"].map((symbol) => ({ symbol })),
      invalid: 1,
    });
  });
  it("parses CSV with a header and quoted notes", () => {
    const csv = '﻿Name,Ticker,Flag,Note\r\nApple,aapl,RED,"buy, maybe ""soon"""\r\nX,???,,\r\nNvidia,NVDA,pink,\r\n';
    expect(parseSymbolList(csv)).toEqual({
      rows: [{ symbol: "AAPL", flag: "red", note: 'buy, maybe "soon"' }, { symbol: "NVDA" }],
      invalid: 1,
    });
  });
  it("parses semicolon and tab separated files", () => {
    for (const sep of [";", "\t"]) expect(parseSymbolList(`Symbol${sep}Name${sep}Last\nAAPL${sep}Apple Inc${sep}1,5\n`)).toEqual({ rows: [{ symbol: "AAPL" }], invalid: 0 });
  });
  it("skips duplicates and reports counts", () => {
    const plan = planImport(["AAPL"], "AAPL\nMSFT\nmsft\nNVDA\n!!");
    expect(plan.add.map((r) => r.symbol)).toEqual(["MSFT", "NVDA"]);
    expect([plan.duplicates, plan.invalid]).toEqual([2, 1]);
    expect(importMessage(2, 2, 1)).toBe("Added 2 symbols, skipped 2 duplicates and 1 invalid.");
    expect(importMessage(1, 0, 0)).toBe("Added 1 symbol.");
  });
  it("merges imported flags and notes without overwriting", () => {
    const m = mergeImported(withFlag(emptyMeta(), "A", "blue"), [{ symbol: "A", flag: "red", note: "n" }, { symbol: "B", flag: "green" }]);
    expect(m.flags).toEqual({ A: "blue", B: "green" });
    expect(m.notes).toEqual({ A: "n" });
  });
  it("splits CSV lines", () => {
    expect(splitCsvLine('a,"b,c",,"d""e"')).toEqual(["a", "b,c", "", 'd"e']);
  });
});

describe("export", () => {
  it("writes text and CSV that import back", () => {
    const m = withNote(withFlag(emptyMeta(), "AAPL", "red"), "AAPL", 'say "hi", ok');
    expect(exportText(["AAPL", "MSFT"])).toBe("AAPL\nMSFT\n");
    const csv = exportCsv(["AAPL", "MSFT"], m);
    expect(csv).toBe('symbol,flag,note\nAAPL,red,"say ""hi"", ok"\nMSFT,,\n');
    expect(parseSymbolList(csv).rows).toEqual([{ symbol: "AAPL", flag: "red", note: 'say "hi", ok' }, { symbol: "MSFT" }]);
  });
});
