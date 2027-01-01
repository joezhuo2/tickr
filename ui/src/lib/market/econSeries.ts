import { fetchJson, fetchPublic } from "../webFetch";
import type { Candle, Chart, SearchHit } from "../types";

export type FredTable = { ids: string[]; rows: { t: number; v: (number | null)[] }[] };
export type EconSymbol = { kind: "fred"; id: string } | { kind: "wb"; country: string; indicator: string };

export const FRED_SERIES: [id: string, name: string, unit: string][] = [
  ["FEDFUNDS", "Effective federal funds rate (monthly)", "%"],
  ["DFF", "Effective federal funds rate (daily)", "%"],
  ["SOFR", "Secured overnight financing rate", "%"],
  ["DPRIME", "Bank prime loan rate", "%"],
  ["MORTGAGE30US", "30-year fixed mortgage rate", "%"],
  ["MORTGAGE15US", "15-year fixed mortgage rate", "%"],
  ["DGS1MO", "1-month Treasury yield", "%"],
  ["DGS3MO", "3-month Treasury yield", "%"],
  ["DGS6MO", "6-month Treasury yield", "%"],
  ["DGS1", "1-year Treasury yield", "%"],
  ["DGS2", "2-year Treasury yield", "%"],
  ["DGS5", "5-year Treasury yield", "%"],
  ["DGS10", "10-year Treasury yield", "%"],
  ["DGS30", "30-year Treasury yield", "%"],
  ["DFII10", "10-year TIPS real yield", "%"],
  ["T10YIE", "10-year breakeven inflation", "%"],
  ["T5YIE", "5-year breakeven inflation", "%"],
  ["T10Y2Y", "10-year minus 2-year Treasury spread", "%"],
  ["T10Y3M", "10-year minus 3-month Treasury spread", "%"],
  ["BAMLH0A0HYM2", "High yield corporate bond spread (OAS)", "%"],
  ["BAMLC0A0CM", "Investment grade corporate bond spread (OAS)", "%"],
  ["CPIAUCSL", "Consumer price index (CPI)", "idx"],
  ["CPILFESL", "Core CPI (ex food and energy)", "idx"],
  ["PCEPI", "PCE price index", "idx"],
  ["PCEPILFE", "Core PCE price index", "idx"],
  ["PPIACO", "Producer price index, all commodities", "idx"],
  ["MICH", "UMich 1-year inflation expectations", "%"],
  ["UNRATE", "Unemployment rate", "%"],
  ["U6RATE", "U-6 underemployment rate", "%"],
  ["PAYEMS", "Nonfarm payrolls (thousands)", "K"],
  ["ICSA", "Initial jobless claims", "claims"],
  ["CCSA", "Continuing jobless claims", "claims"],
  ["CIVPART", "Labor force participation rate", "%"],
  ["JTSJOL", "Job openings (JOLTS, thousands)", "K"],
  ["CES0500000003", "Average hourly earnings", "USD"],
  ["GDP", "Gross domestic product (billions)", "USD"],
  ["GDPC1", "Real GDP (billions of 2017 dollars)", "USD"],
  ["A191RL1Q225SBEA", "Real GDP growth (annualized)", "%"],
  ["INDPRO", "Industrial production index", "idx"],
  ["TCU", "Capacity utilization", "%"],
  ["RSAFS", "Retail sales (millions)", "USD"],
  ["PCE", "Personal consumption expenditures (billions)", "USD"],
  ["M2SL", "M2 money supply (billions)", "USD"],
  ["M1SL", "M1 money supply (billions)", "USD"],
  ["WALCL", "Fed balance sheet, total assets (millions)", "USD"],
  ["BOGMBASE", "Monetary base (millions)", "USD"],
  ["RRPONTSYD", "Overnight reverse repo (billions)", "USD"],
  ["HOUST", "Housing starts (thousands)", "K"],
  ["PERMIT", "Building permits (thousands)", "K"],
  ["CSUSHPINSA", "Case-Shiller US home price index", "idx"],
  ["EXHOSLUSM495S", "Existing home sales", "homes"],
  ["HSN1F", "New home sales (thousands)", "K"],
  ["MSPUS", "Median home sale price", "USD"],
  ["UMCSENT", "UMich consumer sentiment", "idx"],
  ["STLFSI4", "St. Louis Fed financial stress index", "idx"],
  ["NFCI", "Chicago Fed financial conditions index", "idx"],
  ["VIXCLS", "CBOE VIX", "idx"],
  ["DCOILWTICO", "WTI crude oil", "USD"],
  ["DCOILBRENTEU", "Brent crude oil", "USD"],
  ["DHHNGSP", "Henry Hub natural gas", "USD"],
  ["DTWEXBGS", "Broad trade-weighted US dollar index", "idx"],
  ["DEXUSEU", "US dollars per euro", "USD"],
  ["DEXJPUS", "Japanese yen per US dollar", "JPY"],
  ["DEXCHUS", "Chinese yuan per US dollar", "CNY"],
  ["GFDEBTN", "Federal debt, total public (millions)", "USD"],
  ["GFDEGDQ188S", "Federal debt as % of GDP", "%"],
  ["FYFSD", "Federal surplus or deficit (millions)", "USD"],
];

const FRED_RE = /^FRED:([A-Z0-9_]{1,30})$/;
const WB_RE = /^WB:([A-Z]{3}):([A-Z0-9_.]{2,30})$/;

export function parseEconSymbol(symbol: string | null | undefined): EconSymbol | null {
  const s = (symbol ?? "").trim().toUpperCase();
  const f = FRED_RE.exec(s);
  if (f) return { kind: "fred", id: f[1] };
  const w = WB_RE.exec(s);
  return w ? { kind: "wb", country: w[1], indicator: w[2] } : null;
}

export const isEconSymbol = (symbol: string | null | undefined) => parseEconSymbol(symbol) != null;

const hit = (symbol: string, name: string, exchange: string): SearchHit => ({ symbol, name, exchange, kind: "Economic series", quote_type: "ECONOMIC", currency: "" });

export function econHits(query: string): SearchHit[] {
  const q = query.trim().toUpperCase();
  const typed = parseEconSymbol(q);
  if (typed?.kind === "wb") return [hit(q, `World Bank ${typed.indicator} for ${typed.country}`, "World Bank")];
  const prefixed = q.startsWith("FRED:");
  const term = prefixed ? q.slice(5) : q;
  if (!prefixed && term.length < 3) return [];
  const found = FRED_SERIES.filter(([id, name]) => id.startsWith(term) || (term.length >= 3 && name.toUpperCase().includes(term))).map(([id, name]) => hit(`FRED:${id}`, name, "FRED"));
  const out = found.slice(0, prefixed ? 20 : 5);
  if (typed && !out.some((h) => h.symbol === q)) out.push(hit(q, typed.id, "FRED"));
  return out;
}

const day = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000 : NaN;
};

export function parseFredCsv(text: string): FredTable {
  const lines = text.trim().split(/\r?\n/);
  const head = (lines[0] ?? "").split(",").map((c) => c.trim().replace(/"/g, ""));
  if (head.length < 2 || !/date/i.test(head[0])) throw new Error("FRED returned no data");
  const ids = head.slice(1);
  const rows = lines.slice(1).flatMap((line) => {
    const cells = line.split(",");
    const t = day(cells[0] ?? "");
    if (!Number.isFinite(t)) return [];
    return [{ t, v: ids.map((_, i) => { const raw = (cells[i + 1] ?? "").trim(); const n = raw === "" || raw === "." ? NaN : Number(raw); return Number.isFinite(n) ? n : null; }) }];
  });
  return { ids, rows };
}

export const fredUrl = (ids: string[], start?: string) => `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${ids.join(",")}${start ? `&cosd=${ids.map(() => start).join(",")}` : ""}`;

export type WbPoint = { year: number; value: number };

export function parseWbSeries(json: unknown): { points: WbPoint[]; indicator: string; country: string } {
  if (!Array.isArray(json) || json.length < 2 || !Array.isArray(json[1])) {
    const msg = Array.isArray(json) ? (json[0] as { message?: { value?: string }[] })?.message?.[0]?.value : null;
    throw new Error(msg ? `World Bank: ${msg}` : "World Bank returned no data");
  }
  const rows = json[1] as { date?: string; value?: number | null; indicator?: { value?: string }; country?: { value?: string } }[];
  const points = rows
    .map((r) => ({ year: Number(r.date), value: r.value }))
    .filter((p): p is WbPoint => Number.isInteger(p.year) && typeof p.value === "number" && Number.isFinite(p.value))
    .sort((a, b) => a.year - b.year);
  return { points, indicator: rows[0]?.indicator?.value ?? "", country: rows[0]?.country?.value ?? "" };
}

export const wbSeriesUrl = (country: string, indicator: string, from = 1960) =>
  `https://api.worldbank.org/v2/country/${country}/indicator/${indicator}?format=json&per_page=100&date=${from}:2030`;

const YEAR = 365.25 * 86_400;
const SPAN: Record<string, number> = { "1d": 86_400, "5d": 5 * 86_400, "1mo": YEAR / 12, "3mo": YEAR / 4, "6mo": YEAR / 2, "1y": YEAR, "2y": 2 * YEAR, "5y": 5 * YEAR, "10y": 10 * YEAR };

export function rangeFrom(range: string, now: number): number | null {
  if (range === "ytd") return Date.UTC(new Date(now * 1000).getUTCFullYear(), 0, 1) / 1000;
  return SPAN[range] != null ? now - SPAN[range] : null;
}

export function econCandles(points: { t: number; value: number }[], from: number | null): Candle[] {
  const all = points.map((p) => ({ t: p.t, o: p.value, h: p.value, l: p.value, c: p.value, v: 0 }));
  const kept = from == null ? all : all.filter((c) => c.t >= from);
  return kept.length >= 2 ? kept : all.slice(-2);
}

const isoDate = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

export async function fetchEconChart(symbol: string, args: { range: string; interval: string }): Promise<Chart> {
  const s = parseEconSymbol(symbol);
  if (!s) throw new Error(`${symbol} is not an economic series`);
  const now = Date.now() / 1000;
  const from = rangeFrom(args.range, now);
  let points: { t: number; value: number }[];
  let name: string;
  let exchange: string;
  let unit: string;
  if (s.kind === "fred") {
    const table = parseFredCsv(await fetchPublic(fredUrl([s.id], from == null ? undefined : isoDate(from - 400 * 86_400))));
    points = table.rows.flatMap((r) => (r.v[0] == null ? [] : [{ t: r.t, value: r.v[0] }]));
    const known = FRED_SERIES.find(([id]) => id === s.id);
    name = known?.[1] ?? s.id;
    unit = known?.[2] ?? "";
    exchange = "FRED";
  } else {
    const wb = parseWbSeries(await fetchJson(wbSeriesUrl(s.country, s.indicator)));
    points = wb.points.map((p) => ({ t: Date.UTC(p.year, 0, 1) / 1000, value: p.value }));
    name = [wb.indicator || s.indicator, wb.country || s.country].join(" · ");
    unit = wb.indicator.includes("%") ? "%" : "";
    exchange = "World Bank";
  }
  if (!points.length) throw new Error(`No observations for ${symbol}`);
  const candles = econCandles(points, from);
  const last = candles[candles.length - 1];
  const prev = candles.length > 1 ? candles[candles.length - 2].c : null;
  return {
    source: exchange,
    meta: { symbol: symbol.trim().toUpperCase(), name, exchange, currency: unit, price: last.c, prev_close: prev, market_time: last.t, gmtoffset: 0, timezone: "UTC", periods: null },
    range: args.range,
    interval: args.interval,
    candles,
    dividends: [],
    splits: [],
  };
}
