import { monthlyReturns, thin, type Report, type Rules, type SymbolRow, type Trade } from "./backtest";
import { INTRABAR_HINT } from "../chart/intrabar";
import { amount, num, price, signed } from "../format";
import { moreMetrics } from "./metrics";
import { exchangeOffset, type Clock } from "../session";
import { intervalSpec } from "../types";
import { escapeXml, type Cell, type Sheet } from "../xlsx";

export interface ReportInfo {
  title: string;
  symbol: string;
  interval: string;
  clock: Clock;
  currency: string;
  version: string;
  generated: Date;
  settings: [string, string][];
  intrabar: string | null;
}

export interface Stat {
  label: string;
  value: number | null;
  fmt: "pct" | "num" | "int";
  text: string;
  tone: boolean;
}

export const REASON_LABELS: Record<Trade["reason"], string> = { signal: "Exit signal", stop: "Stop-loss", target: "Take-profit", end: "Open at end" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function strategyTitle(pine: boolean, source: string): string {
  if (!pine) return "Rule-based strategy";
  return /strategy\s*\(\s*(?:title\s*=\s*)?(["'])(.+?)\1/.exec(source)?.[2] ?? "Pine Script strategy";
}

export function settingRows(rules: Rules | null, inputs: Record<string, number | boolean | string>, intrabar: string | null): [string, string][] {
  const rows: [string, string][] = [];
  if (rules) {
    rows.push(["Direction", rules.side === "both" ? "Long and short" : rules.side === "short" ? "Short" : "Long"], ["Entry", rules.entry]);
    if (rules.entry_stop) rows.push(["Entry stop price", rules.entry_stop]);
    if (rules.exit) rows.push(["Exit", rules.exit]);
    if (rules.side === "both") rows.push(["Short entry", rules.short_entry ?? ""], ["Short exit", rules.short_exit ?? ""]);
    if (rules.stop_pct != null) rows.push(["Stop-loss %", String(rules.stop_pct)]);
    if (rules.target_pct != null) rows.push(["Take-profit %", String(rules.target_pct)]);
    if (rules.contract) rows.push(["Futures", `tick ${rules.contract.tick}, point value ${rules.contract.point}`]);
    if (rules.stop_ticks != null) rows.push(["Stop-loss ticks", String(rules.stop_ticks)]);
    if (rules.target_ticks != null) rows.push(["Take-profit ticks", String(rules.target_ticks)]);
    if (rules.capital != null) rows.push(["Starting capital", String(rules.capital)]);
    if (rules.sizing) rows.push(["Position size", `${rules.sizing.value} (${rules.sizing.mode})`]);
    if (rules.costs) rows.push(["Commission", String(rules.costs.commission)], ["Commission bps", String(rules.costs.commission_bps)], ["Slippage bps", String(rules.costs.slippage_bps)]);
  } else {
    rows.push(["Written as", "Pine Script"]);
    for (const [k, v] of Object.entries(inputs)) rows.push([`Input ${k}`, String(v)]);
  }
  rows.push(["Intrabar fills", intrabar ?? "Off"]);
  return rows;
}

export function reportStats(report: Report, currency: string): Stat[] {
  const m = moreMetrics(report);
  const pct = (label: string, v: number | null, signedText = true): Stat => ({ label, value: v, fmt: "pct", text: v == null ? "—" : `${signedText ? signed(v) : num(v, 2)}%`, tone: signedText });
  const ratio = (label: string, v: number | null): Stat => ({ label, value: v != null && Number.isFinite(v) ? v : null, fmt: "num", text: v == null ? "—" : Number.isFinite(v) ? num(v, 2) : "∞", tone: false });
  const int = (label: string, v: number): Stat => ({ label, value: v, fmt: "int", text: num(v, 0), tone: false });
  const held = (s: number | null) => (s == null ? "—" : s >= 86_400 ? `${num(s / 86_400, 1)} d` : s >= 3600 ? `${num(s / 3600, 1)} h` : `${num(s / 60, 0)} min`);
  const stats: Stat[] = [
    pct("Total return", report.total_return),
    pct("Buy and hold", report.buy_hold),
    int("Trades", report.count),
    pct("Win rate", report.win_rate, false),
    pct("Average trade", report.avg_trade),
    { label: "Max drawdown", value: report.max_drawdown, fmt: "pct", text: `${report.max_drawdown > 0 ? "−" : ""}${num(report.max_drawdown, 2)}%`, tone: false },
    ratio("Profit factor", report.profit_factor),
    ratio("Sharpe (per-bar, annualized)", report.sharpe),
    ratio("Sortino", m.sortino),
    pct("Expectancy", m.expectancy),
  ];
  if (m.expectancy_cash != null) stats.push({ label: "Expectancy (cash)", value: m.expectancy_cash, fmt: "num", text: amount(m.expectancy_cash, currency), tone: false });
  stats.push(
    pct("Average win", m.avg_win),
    pct("Average loss", m.avg_loss),
    ratio("Payoff ratio", m.payoff),
    pct("Largest win", m.largest_win),
    pct("Largest loss", m.largest_loss),
    int("Win streak", m.win_streak),
    int("Losing streak", m.loss_streak),
    ratio("Average hold (bars)", m.avg_bars),
    { label: "Average hold", value: null, fmt: "num", text: held(m.avg_seconds), tone: false },
    pct("Exposure", m.exposure, false),
    pct("CAGR", m.cagr),
    ratio("Calmar", m.calmar),
    ratio("Recovery factor", m.recovery),
  );
  return stats;
}

const intraday = (interval: string) => (intervalSpec(interval)?.seconds ?? 86_400) < 86_400;

export function formatTime(t: number, clock: Clock, withTime: boolean): string {
  const iso = shifted(t, clock).toISOString();
  return withTime ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

export function dateRange(report: Report, info: Pick<ReportInfo, "interval" | "clock">): string {
  const c = report.curve;
  if (!c.length) return "";
  const withTime = intraday(info.interval);
  return `${formatTime(c[0].t, info.clock, withTime)} to ${formatTime(c[c.length - 1].t, info.clock, withTime)}`;
}

const shifted = (t: number, clock: Clock) => new Date((t + exchangeOffset(t, clock)) * 1000);

function statCell(s: Stat): Cell {
  if (s.value == null) return s.text;
  return s.fmt === "pct" ? { v: s.value / 100, f: "pct" } : { v: s.value, f: s.fmt === "int" ? "int" : "num" };
}

function tradeRows(runs: readonly { symbol: string; report: Report; clock: Clock }[], withSymbol: boolean): Cell[][] {
  const head: Cell[] = [...(withSymbol ? ["Symbol"] : []), "Side", "Entry", "Entry price", "Exit", "Exit price", "Return", "Reason", "Quantity", "P&L"];
  const rows = runs.flatMap(({ symbol, report, clock }) =>
    report.trades.map((t): Cell[] => [
      ...(withSymbol ? [symbol] : []),
      (t.side ?? report.side) === "short" ? "Short" : "Long",
      shifted(t.entry_time, clock),
      { v: t.entry_price, f: "price" },
      shifted(t.exit_time, clock),
      { v: t.exit_price, f: "price" },
      { v: t.return_pct / 100, f: "pct" },
      REASON_LABELS[t.reason],
      t.qty == null ? null : { v: t.qty, f: "num" },
      t.pnl == null ? null : { v: t.pnl, f: "num" },
    ]),
  );
  return [head, ...rows];
}

const zoneName = (clock: Clock) => clock.timezone || `UTC${clock.gmtoffset >= 0 ? "+" : "−"}${num(Math.abs(clock.gmtoffset) / 3600, 2)}`;

function summaryRows(info: ReportInfo, range: string, stats: Stat[] | null, zones = [zoneName(info.clock)]): Cell[][] {
  return [
    ["Item", "Value"],
    ["Strategy", info.title],
    ["Symbol", info.symbol],
    ["Interval", info.interval],
    ["Date range", range],
    ["Times are", `exchange time (${zones.join(", ")})`],
    ...info.settings.map(([k, v]): Cell[] => [k, v]),
    ["tickr version", info.version],
    ["Generated", info.generated.toISOString()],
    ...(stats ? [[null, null] as Cell[], ["Statistic", "Value"].map((v): Cell => ({ v, f: "bold" })), ...stats.map((s): Cell[] => [s.label, statCell(s)])] : []),
  ];
}

export function reportSheets(report: Report, info: ReportInfo): Sheet[] {
  const range = dateRange(report, info);
  return [
    { name: "Summary", rows: summaryRows(info, range, reportStats(report, info.currency)), widths: [30, 44] },
    { name: "Trades", rows: tradeRows([{ symbol: info.symbol, report, clock: info.clock }], false), widths: [8, 20, 12, 20, 12, 10, 14, 12, 12] },
    {
      name: "Equity",
      rows: [["Time", "Equity (1 = start)", "Drawdown"], ...report.curve.map((p): Cell[] => [shifted(p.t, info.clock), { v: p.equity, f: "price" }, { v: p.drawdown, f: "pct" }])],
      widths: [20, 18, 12],
    },
  ];
}

export function multiSheets(runs: readonly { symbol: string; report: Report | null; error: string | null; clock?: Clock }[], table: { rows: SymbolRow[]; total: SymbolRow }, info: ReportInfo): Sheet[] {
  const row = (r: SymbolRow): Cell[] => [r.symbol, { v: r.total_return / 100, f: "pct" }, r.profit_factor != null && Number.isFinite(r.profit_factor) ? { v: r.profit_factor, f: "num" } : r.profit_factor === Infinity ? "∞" : null, r.sharpe == null ? null : { v: r.sharpe, f: "num" }, { v: r.max_drawdown / 100, f: "pct" }, r.win_rate == null ? null : { v: r.win_rate / 100, f: "pct" }, { v: r.count, f: "int" }, r.error];
  const done = runs.flatMap((r) => (r.report ? [{ symbol: r.symbol, report: r.report, clock: r.clock ?? info.clock }] : []));
  return [
    { name: "Summary", rows: summaryRows({ ...info, symbol: runs.map((r) => r.symbol).join(", ") }, "", null, done.length ? [...new Set(done.map((r) => zoneName(r.clock)))] : undefined), widths: [30, 44] },
    { name: "Symbols", rows: [["Symbol", "Total return", "Profit factor", "Sharpe", "Max drawdown", "Win rate", "Trades", "Error"], ...table.rows.map(row), row(table.total)], widths: [12, 14, 14, 10, 14, 10, 10, 30] },
    { name: "Trades", rows: tradeRows(done, true), widths: [10, 8, 20, 12, 20, 12, 10, 14, 12, 12] },
  ];
}

const CSS = `:root{color-scheme:light dark;--bg:#fff;--text:#1a1d21;--muted:#6b7280;--faint:#e3e6ea;--surface:#f6f7f9;--up:#15803d;--down:#b91c1c;--accent:#2563eb}
@media(prefers-color-scheme:dark){:root{--bg:#14161a;--text:#e6e8eb;--muted:#9097a1;--faint:#2b3036;--surface:#1c1f24;--up:#4ade80;--down:#f87171;--accent:#60a5fa}}
*{box-sizing:border-box}body{margin:0;padding:24px;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
main{max-width:980px;margin:0 auto}h1{margin:0 0 4px;font-size:22px}h2{margin:26px 0 8px;font-size:15px}.sub{color:var(--muted);margin:0}
.stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.stats div{background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 10px}
.stats span{display:block;color:var(--muted);font-size:12px}.stats strong{font-size:16px}
.up{color:var(--up)}.down{color:var(--down)}svg{display:block;width:100%;height:auto;border:1px solid var(--faint);border-radius:8px;background:var(--surface)}
.eq{fill:none;stroke:var(--accent);stroke-width:1.5;vector-effect:non-scaling-stroke}.base{stroke:var(--muted);stroke-dasharray:4 4;stroke-width:1;vector-effect:non-scaling-stroke}.dd{fill:var(--down);fill-opacity:.35;stroke:var(--down);stroke-width:1;vector-effect:non-scaling-stroke}
.axis{display:flex;justify-content:space-between;color:var(--muted);font-size:12px;margin:2px 0 8px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:4px 8px;border-bottom:1px solid var(--faint);text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left}thead th{color:var(--muted);font-weight:600}
.settings td:last-child{text-align:left;white-space:normal;word-break:break-word}.settings td:first-child{color:var(--muted)}.trades td:last-child,.trades th:last-child{text-align:left}
footer{margin-top:28px;color:var(--muted);font-size:12px}
@media print{body{background:#fff;color:#000;padding:0}:root{--bg:#fff;--text:#000;--muted:#555;--faint:#ccc;--surface:#fff;--up:#15803d;--down:#b91c1c;--accent:#2563eb}tr{break-inside:avoid}thead{display:table-header-group}svg,.stats div{break-inside:avoid}}`;

function curves(report: Report): string {
  const points = thin(report.curve, 600).points;
  if (points.length < 2) return "";
  const W = 720;
  const EH = 220;
  const DH = 70;
  const lo = Math.min(1, ...points.map((p) => p.equity));
  const hi = Math.max(1, ...points.map((p) => p.equity));
  const maxDd = Math.max(...points.map((p) => p.drawdown), 1e-9);
  const x = (i: number) => ((i / (points.length - 1)) * W).toFixed(1);
  const y = (e: number) => (6 + (1 - (e - lo) / (hi - lo || 1)) * (EH - 12)).toFixed(1);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(p.equity)}`).join("");
  const area = `M0 0${points.map((p, i) => `L${x(i)} ${((p.drawdown / maxDd) * (DH - 6)).toFixed(1)}`).join("")}L${W} 0Z`;
  return `<h2>Equity curve</h2><svg viewBox="0 0 ${W} ${EH}" preserveAspectRatio="none" role="img" aria-label="Equity curve, starting at 100%"><line class="base" x1="0" x2="${W}" y1="${y(1)}" y2="${y(1)}"/><path class="eq" d="${line}"/></svg><div class="axis"><span>Low ${signed((lo - 1) * 100)}%</span><span>High ${signed((hi - 1) * 100)}%</span></div><h2>Drawdown</h2><svg viewBox="0 0 ${W} ${DH}" preserveAspectRatio="none" role="img" aria-label="Drawdown from the equity peak"><path class="dd" d="${area}"/></svg><div class="axis"><span>0%</span><span>Worst −${num(maxDd * 100, 2)}%</span></div>`;
}

const tone = (v: number) => (v > 0 ? "up" : v < 0 ? "down" : "");

export function reportHtml(report: Report, info: ReportInfo): string {
  const e = escapeXml;
  const range = dateRange(report, info);
  const withTime = intraday(info.interval);
  const mixed = report.trades.some((t) => t.side);
  const stats = reportStats(report, info.currency)
    .map((s) => `<div><span>${e(s.label)}</span><strong class="${s.tone && s.value != null ? tone(s.value) : ""}">${e(s.text)}</strong></div>`)
    .join("");
  const months = monthlyReturns(report.curve, info.clock);
  const monthTable = months.length
    ? `<h2>Monthly returns</h2><table><thead><tr><th>Year</th>${MONTHS.map((m) => `<th>${m}</th>`).join("")}<th>Year</th></tr></thead><tbody>${months
        .map((r) => `<tr><td>${r.year}</td>${r.months.map((v) => `<td class="${v == null ? "" : tone(v)}">${v == null ? "" : `${signed(v)}%`}</td>`).join("")}<td class="${tone(r.total)}"><strong>${signed(r.total)}%</strong></td></tr>`)
        .join("")}</tbody></table>`
    : "";
  const trades = report.trades.length
    ? `<h2>Trades (${num(report.trades.length, 0)})</h2><table class="trades"><thead><tr><th>#</th>${mixed ? "<th>Side</th>" : ""}<th>${report.side === "short" ? "Sell" : "Entry"}</th><th>Price</th><th>${report.side === "short" ? "Buy back" : "Exit"}</th><th>Price</th><th>Return</th><th>Reason</th></tr></thead><tbody>${report.trades
        .map((t, i) => `<tr><td>${i + 1}</td>${mixed ? `<td>${t.side === "short" ? "Short" : "Long"}</td>` : ""}<td>${formatTime(t.entry_time, info.clock, withTime)}</td><td>${e(price(t.entry_price, info.currency))}</td><td>${formatTime(t.exit_time, info.clock, withTime)}</td><td>${e(price(t.exit_price, info.currency))}</td><td class="${tone(t.return_pct)}">${signed(t.return_pct)}%</td><td>${REASON_LABELS[t.reason]}</td></tr>`)
        .join("")}</tbody></table>`
    : `<h2>Trades</h2><p class="sub">No trades: the entry condition never fired.</p>`;
  const hint = report.intrabar && report.intrabar.covered === 0 ? `<p class="sub">${e(INTRABAR_HINT)}</p>` : "";
  const heading = [info.symbol, info.interval, range].filter(Boolean).join(" · ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${e(`${info.title} · ${info.symbol} backtest`)}</title><style>${CSS}</style></head><body><main>
<h1>${e(info.title)}</h1><p class="sub">${e(heading)}</p>
<h2>Results</h2><div class="stats">${stats}</div>
${curves(report)}
${monthTable}
${trades}
<h2>Settings</h2><table class="settings"><tbody>${info.settings.map(([k, v]) => `<tr><td>${e(k)}</td><td>${e(v)}</td></tr>`).join("")}</tbody></table>${hint}
<footer>Generated by tickr v${e(info.version)} on ${e(info.generated.toISOString().replace("T", " ").slice(0, 16))} UTC. Times are exchange time. Past results do not predict future returns.</footer>
</main></body></html>
`;
}
