import { describe, expect, it } from "vitest";
import { backtest, symbolRows, type Rules } from "./backtest";
import { multiSheets, reportHtml, reportSheets, reportStats, settingRows, strategyTitle, type ReportInfo } from "./report";
import { sheetXml } from "../xlsx";
import type { Candle } from "../types";

const DAY = 86_400;
const t0 = Date.UTC(2026, 0, 5, 14, 30) / 1000;
const candles: Candle[] = Array.from({ length: 80 }, (_, i) => {
  const c = 100 + Math.sin(i / 4) * 8 + i * 0.1;
  return { t: t0 + i * DAY, o: c - 0.5, h: c + 2, l: c - 2, c, v: 10 };
});
const rules: Rules = { entry: "close > sma(5)", exit: "close < sma(5)", stop_pct: 3, target_pct: 6, capital: 10_000, costs: { commission: 1, commission_bps: 0, slippage_bps: 2 }, sizing: { mode: "percent", value: 100 } };
const report = backtest(candles, rules);

const info = (over: Partial<ReportInfo> = {}): ReportInfo => ({
  title: "Evil <b>name</b> & co",
  symbol: "AAPL",
  interval: "1d",
  clock: { gmtoffset: -18_000 },
  currency: "USD",
  version: "0.12.16",
  generated: new Date(Date.UTC(2026, 11, 4, 12, 30)),
  settings: settingRows(rules, {}, "Intrabar fills: 5m, 83% of bars covered"),
  intrabar: "Intrabar fills: 5m, 83% of bars covered",
  ...over,
});

describe("report html", () => {
  const html = reportHtml(report, info());

  it("is self-contained with no scripts or external requests", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toMatch(/<script|<link|@import|url\(|https?:|src=/i);
    expect(html).toContain("prefers-color-scheme:dark");
    expect(html).toContain("@media print");
    expect((html.match(/<svg/g) ?? []).length).toBe(2);
    expect(html).toContain("<title>Evil &lt;b&gt;name&lt;/b&gt; &amp; co · AAPL backtest</title>");
  });

  it("escapes user text and lists every trade, the settings, version and time", () => {
    expect(html).not.toContain("<b>name</b>");
    expect(html).toContain("Evil &lt;b&gt;name&lt;/b&gt; &amp; co");
    expect((html.match(/<tr><td>\d+<\/td><td>2026/g) ?? []).length).toBe(report.trades.length);
    expect(html).toContain("2026-01-05 to 2026-03-25");
    expect(html).toContain("close &gt; sma(5)");
    expect(html).toContain("Intrabar fills: 5m, 83% of bars covered");
    expect(html).toContain("tickr v0.12.16 on 2026-12-04 12:30 UTC");
    expect(html).toContain("<h2>Monthly returns</h2>");
  });

  it("shows the empty-trades message and the zero-coverage hint", () => {
    const none = backtest(candles, { ...rules, entry: "close > 1000" });
    expect(reportHtml(none, info())).toContain("No trades");
    const zero = { ...report, intrabar: { covered: 0, total: 80 } };
    expect(reportHtml(zero, info())).toContain("No lower-timeframe candles cover these dates");
  });
});

describe("exchange time across a clock change", () => {
  const ny = { timezone: "America/New_York", gmtoffset: -14_400 };
  const at = (iso: string) => Date.parse(iso) / 1000;
  const trade = { ...report.trades[0], entry_time: at("2026-01-05T14:30:00Z"), exit_time: at("2026-07-06T13:30:00Z") };
  const both = { ...report, trades: [trade], curve: [{ t: trade.entry_time, equity: 1, drawdown: 0 }, { t: trade.exit_time, equity: 1.1, drawdown: 0 }] };

  it("shows 09:30 in winter and in summer", () => {
    const html = reportHtml(both, info({ interval: "5m", clock: ny }));
    expect(html).toContain("2026-01-05 09:30 to 2026-07-06 09:30");
    expect(html).toContain("<td>2026-01-05 09:30</td>");
    expect(html).toContain("<td>2026-07-06 09:30</td>");
    const sheets = reportSheets(both, info({ interval: "5m", clock: ny }));
    expect(sheets[1].rows[1][1]).toEqual(new Date("2026-01-05T09:30:00Z"));
    expect(sheets[2].rows[2][0]).toEqual(new Date("2026-07-06T09:30:00Z"));
    expect(sheets[0].rows).toContainEqual(["Times are", "exchange time (America/New_York)"]);
  });

  it("keeps the offset when the zone is unknown", () => {
    expect(reportSheets(both, info({ interval: "5m" }))[0].rows).toContainEqual(["Times are", "exchange time (UTC−5.00)"]);
  });
});

describe("symbols on several exchanges", () => {
  it("writes each symbol's trades in its own time", () => {
    const t = Date.parse("2026-07-06T13:30:00Z") / 1000;
    const one = { ...report, trades: [{ ...report.trades[0], entry_time: t, exit_time: t }] };
    const runs = [
      { symbol: "AAPL", report: one, error: null, clock: { timezone: "America/New_York", gmtoffset: -14_400 } },
      { symbol: "VOD.L", report: one, error: null, clock: { timezone: "Europe/London", gmtoffset: 3600 } },
    ];
    const out = multiSheets(runs, symbolRows(runs), info({ interval: "5m" }));
    expect(out[2].rows.slice(1).map((r) => r[2])).toEqual([new Date("2026-07-06T09:30:00Z"), new Date("2026-07-06T14:30:00Z")]);
    expect(out[0].rows).toContainEqual(["Times are", "exchange time (America/New_York, Europe/London)"]);
  });
});

describe("report workbook", () => {
  const sheets = reportSheets(report, info());

  it("has Summary, Trades and Equity with numeric and date cells", () => {
    expect(sheets.map((s) => s.name)).toEqual(["Summary", "Trades", "Equity"]);
    const trades = sheetXml(sheets[1]);
    expect(trades).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Side</t></is></c>');
    const first = report.trades[0];
    expect(trades).toContain(`<c r="C2" s="5"><v>${first.entry_price}</v></c>`);
    expect(trades).toMatch(/<c r="B2" s="7"><v>\d+\.?\d*<\/v><\/c>/);
    expect(trades).toContain(`<c r="F2" s="4"><v>${first.return_pct / 100}</v></c>`);
    expect(sheets[1].rows).toHaveLength(report.trades.length + 1);
    expect(sheets[2].rows).toHaveLength(report.curve.length + 1);
  });

  it("puts every headline stat, the settings and the intrabar setting on Summary", () => {
    const text = sheetXml(sheets[0]);
    for (const s of reportStats(report, "USD")) expect(text).toContain(`>${s.label.replace(/&/g, "&amp;")}<`);
    expect(text).toContain("Evil &lt;b&gt;name&lt;/b&gt; &amp; co");
    expect(text).toContain("Intrabar fills: 5m, 83% of bars covered");
    expect(text).toContain(">Slippage bps<");
    expect(text).toContain(`<c r="B22" s="4"`);
  });

  it("builds a per-symbol sheet for multi-symbol runs", () => {
    const runs = [
      { symbol: "AAPL", report, error: null },
      { symbol: "ZZZ", report: null, error: "No candles in that range" },
    ];
    const out = multiSheets(runs, symbolRows(runs), info());
    expect(out.map((s) => s.name)).toEqual(["Summary", "Symbols", "Trades"]);
    expect(out[1].rows).toHaveLength(4);
    expect(out[2].rows[0][0]).toBe("Symbol");
    expect(strategyTitle(true, 'strategy("My SMA", overlay=true)')).toBe("My SMA");
  });
});
