import type { ScreenRow } from "../types";

export const REGIONS = [
  ["ca", "Canada"],
  ["gb", "United Kingdom"],
  ["de", "Germany"],
  ["fr", "France"],
  ["it", "Italy"],
  ["es", "Spain"],
  ["ch", "Switzerland"],
  ["nl", "Netherlands"],
  ["se", "Sweden"],
  ["jp", "Japan"],
  ["hk", "Hong Kong"],
  ["au", "Australia"],
  ["in", "India"],
  ["br", "Brazil"],
  ["kr", "South Korea"],
  ["tw", "Taiwan"],
  ["sg", "Singapore"],
  ["mx", "Mexico"],
] as const;

export const US_UNIVERSES = [
  { id: "us_all", label: "Whole US market", exchange: "" },
  { id: "us_nasdaq", label: "Nasdaq listed", exchange: "NASDAQ" },
  { id: "us_nyse", label: "NYSE listed", exchange: "NYSE" },
  { id: "us_amex", label: "NYSE American", exchange: "AMEX" },
] as const;

export const MARKET_UNIVERSES = [
  ...US_UNIVERSES.map((u) => ({ id: u.id, label: u.label, group: "US market" })),
  ...REGIONS.map(([code, label]) => ({ id: `region_${code}`, label, group: "Global" })),
] as { id: MarketUniverse; label: string; group: string }[];

export type MarketUniverse = (typeof US_UNIVERSES)[number]["id"] | `region_${(typeof REGIONS)[number][0]}`;

export const REGION_PAGE = 250;
export const REGION_MAX = 2000;

export interface MarketRow extends ScreenRow {
  name?: string | null;
  industry?: string | null;
  country?: string | null;
  exchange?: string | null;
  currency?: string | null;
  ipo_year?: number | null;
  net_change?: number | null;
  market_cap?: number | null;
  sector?: string | null;
  pe?: number | null;
  eps?: number | null;
  dividend_yield?: number | null;
  open?: number | null;
  day_high?: number | null;
  day_low?: number | null;
  prev_close?: number | null;
  high_52w?: number | null;
  low_52w?: number | null;
  avg_volume_3m?: number | null;
  avg_volume_10d?: number | null;
  avg_50d?: number | null;
  avg_200d?: number | null;
  forward_pe?: number | null;
  price_to_book?: number | null;
  book_value?: number | null;
  eps_forward?: number | null;
  shares?: number | null;
  dividend_rate?: number | null;
  analyst_rating?: number | null;
}

export const isMarketUniverse = (id: string): id is MarketUniverse => MARKET_UNIVERSES.some((u) => u.id === id);

export function nasdaqUrl(id: MarketUniverse): string | null {
  const u = US_UNIVERSES.find((x) => x.id === id);
  if (!u) return null;
  return `https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true${u.exchange ? `&exchange=${u.exchange}` : ""}`;
}

export const regionOf = (id: MarketUniverse): string | null => (id.startsWith("region_") ? id.slice(7) : null);

export function blankRow(symbol: string): ScreenRow {
  return {
    symbol,
    price: null,
    change_pct: null,
    rsi: null,
    sma20: null,
    sma50: null,
    sma200: null,
    perf_1w: null,
    perf_1m: null,
    perf_3m: null,
    perf_6m: null,
    perf_ytd: null,
    perf_1y: null,
    volume: null,
    rel_volume: null,
    from_high_52w: null,
    from_low_52w: null,
    atr_pct: null,
    macd_hist: null,
    gap_pct: null,
    score: null,
    bias: null,
    error: null,
  };
}

export function textNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[$,%\s]/g, "");
  if (!s || !/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() && v.trim() !== "NA" ? v.trim() : null);
const positive = (n: number | null) => (n != null && n > 0 ? n : null);

export function parseNasdaq(json: unknown, exchange: string | null = null): MarketRow[] {
  const data = (json as { data?: { rows?: unknown; table?: { rows?: unknown } } } | null)?.data;
  const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.table?.rows) ? data.table.rows : [];
  const seen = new Set<string>();
  const out: MarketRow[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") continue;
    const symbol = text(r.symbol)?.toUpperCase().replace(/\//g, "-");
    if (!symbol || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) || seen.has(symbol)) continue;
    seen.add(symbol);
    const year = textNum(r.ipoyear);
    out.push({
      ...blankRow(symbol),
      name: text(r.name),
      price: positive(textNum(r.lastsale)),
      net_change: textNum(r.netchange),
      change_pct: textNum(r.pctchange),
      market_cap: positive(textNum(r.marketCap)),
      country: text(r.country),
      ipo_year: year != null && year >= 1800 && year <= 2100 ? Math.round(year) : null,
      volume: textNum(r.volume),
      sector: text(r.sector),
      industry: text(r.industry),
      exchange,
    });
  }
  return out;
}

const raw = (v: unknown): number | null => textNum(v && typeof v === "object" ? (v as { raw?: unknown }).raw : v);

export function parseYahooRegion(page: unknown, country: string | null = null): { total: number; rows: MarketRow[] } {
  const p = (page && typeof page === "object" ? page : {}) as { total?: unknown; quotes?: unknown };
  const quotes = Array.isArray(p.quotes) ? (p.quotes as Record<string, unknown>[]) : [];
  const rows: MarketRow[] = [];
  for (const q of quotes) {
    if (!q || typeof q !== "object") continue;
    const symbol = text(q.symbol)?.toUpperCase();
    if (!symbol || symbol.length > 20) continue;
    const rating = text(q.averageAnalystRating);
    rows.push({
      ...blankRow(symbol),
      name: text(q.longName) ?? text(q.shortName),
      price: positive(raw(q.regularMarketPrice)),
      net_change: raw(q.regularMarketChange),
      change_pct: raw(q.regularMarketChangePercent),
      volume: raw(q.regularMarketVolume),
      market_cap: positive(raw(q.marketCap)),
      exchange: text(q.fullExchangeName) ?? text(q.exchange),
      currency: text(q.currency),
      country,
      pe: raw(q.trailingPE),
      eps: raw(q.epsTrailingTwelveMonths),
      dividend_yield: raw(q.dividendYield),
      open: raw(q.regularMarketOpen),
      day_high: raw(q.regularMarketDayHigh),
      day_low: raw(q.regularMarketDayLow),
      prev_close: raw(q.regularMarketPreviousClose),
      high_52w: raw(q.fiftyTwoWeekHigh),
      low_52w: raw(q.fiftyTwoWeekLow),
      avg_volume_3m: raw(q.averageDailyVolume3Month),
      avg_volume_10d: raw(q.averageDailyVolume10Day),
      avg_50d: raw(q.fiftyDayAverage),
      avg_200d: raw(q.twoHundredDayAverage),
      forward_pe: raw(q.forwardPE),
      price_to_book: raw(q.priceToBook),
      book_value: raw(q.bookValue),
      eps_forward: raw(q.epsForward),
      shares: raw(q.sharesOutstanding),
      dividend_rate: raw(q.trailingAnnualDividendRate) ?? raw(q.dividendRate),
      analyst_rating: rating ? textNum(rating.split(" ")[0]) : null,
    });
  }
  const total = raw(p.total);
  return { total: total != null && total >= 0 ? total : rows.length, rows };
}

export async function loadMarketUniverse(
  id: MarketUniverse,
  getJson: (url: string) => Promise<unknown>,
  page: (region: string, offset: number) => Promise<unknown>,
  alive: () => boolean = () => true,
): Promise<{ rows: MarketRow[]; total: number }> {
  const url = nasdaqUrl(id);
  if (url) {
    const rows = parseNasdaq(await getJson(url), US_UNIVERSES.find((u) => u.id === id)?.exchange || null);
    if (!rows.length) throw new Error("Nasdaq returned no rows");
    return { rows, total: rows.length };
  }
  const region = regionOf(id);
  if (!region) throw new Error(`Unknown universe ${id}`);
  const country = REGIONS.find(([c]) => c === region)?.[1] ?? null;
  const rows: MarketRow[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (let offset = 0; offset < REGION_MAX && alive(); offset += REGION_PAGE) {
    const got = parseYahooRegion(await page(region, offset), country);
    total = got.total;
    for (const r of got.rows) if (!seen.has(r.symbol)) (seen.add(r.symbol), rows.push(r));
    if (got.rows.length < REGION_PAGE || offset + REGION_PAGE >= total) break;
  }
  if (!rows.length && alive()) throw new Error("Yahoo returned no rows for this region");
  return { rows, total: Math.max(total, rows.length) };
}
