import { fetchJson } from "../webFetch";

export type AssetKind = "etf" | "bond" | "cex" | "dex";
export type ScreenKind = "stocks" | AssetKind;

export const SCREEN_KINDS: { id: ScreenKind; label: string }[] = [
  { id: "stocks", label: "Stocks" },
  { id: "etf", label: "ETFs" },
  { id: "bond", label: "Bonds" },
  { id: "cex", label: "CEX" },
  { id: "dex", label: "DEX" },
];

export type Cell = string | number | null;

export interface AssetRow {
  id: string;
  v: Record<string, Cell>;
  symbol?: string;
  url?: string;
  source?: string;
}

export type Fmt = "text" | "price" | "pct" | "num" | "vol" | "date" | "years" | "age";

export interface Col {
  key: string;
  label: string;
  fmt: Fmt;
  signed?: boolean;
}

export interface Choice {
  value: string;
  label: string;
}

export interface Select {
  key: string;
  label: string;
  options: Choice[];
  source?: boolean;
  test?: (row: AssetRow, value: string) => boolean;
}

export interface Range {
  key: string;
  label: string;
  unit?: string;
}

export interface AssetFilter {
  q: string;
  sel: Record<string, string>;
  min: Record<string, string>;
  max: Record<string, string>;
}

export interface Spec {
  title: string;
  note: string;
  search: string;
  cols: Col[];
  selects: Select[];
  ranges: Range[];
}

const all = (label: string): Choice => ({ value: "", label });

export const NETWORKS: Choice[] = [
  { value: "eth", label: "Ethereum" },
  { value: "solana", label: "Solana" },
  { value: "base", label: "Base" },
  { value: "bsc", label: "BSC" },
  { value: "arbitrum", label: "Arbitrum" },
  { value: "polygon_pos", label: "Polygon" },
  { value: "avax", label: "Avalanche" },
  { value: "optimism", label: "Optimism" },
];

export const ISSUERS = ["iShares", "Vanguard", "SPDR", "Invesco", "Schwab", "First Trust", "ProShares", "Direxion", "Global X", "WisdomTree", "VanEck", "JPMorgan", "Fidelity", "ARK", "Franklin", "Goldman Sachs", "Pacer", "Dimensional", "Avantis", "Xtrackers", "Amplify", "Janus Henderson", "PIMCO", "GraniteShares", "Defiance", "Roundhill", "YieldMax", "Simplify", "Capital Group", "T. Rowe Price", "Nuveen", "Grayscale", "Bitwise", "Innovator", "FlexShares", "Sprott", "KraneShares", "BlackRock", "Columbia", "Principal"];

export const SPECS: Record<AssetKind, Spec> = {
  etf: {
    title: "US-listed ETFs",
    note: "Nasdaq screener data, delayed.",
    search: "Symbol, name or issuer",
    cols: [
      { key: "symbol", label: "Symbol", fmt: "text" },
      { key: "name", label: "Name", fmt: "text" },
      { key: "issuer", label: "Issuer", fmt: "text" },
      { key: "lev", label: "Lev/Inv", fmt: "text" },
      { key: "price", label: "Price", fmt: "price" },
      { key: "change", label: "Chg %", fmt: "pct", signed: true },
      { key: "y1", label: "1Y %", fmt: "pct", signed: true },
    ],
    selects: [
      { key: "issuer", label: "Issuer", options: [all("All issuers"), ...ISSUERS.map((i) => ({ value: i, label: i })), { value: "Other", label: "Other" }] },
      {
        key: "lev",
        label: "Leveraged or inverse",
        options: [all("Any structure"), { value: "exclude", label: "Plain only" }, { value: "only", label: "Leveraged or inverse" }],
        test: (r, v) => (v === "only") === Boolean(r.v.lev),
      },
    ],
    ranges: [
      { key: "price", label: "Price", unit: "$" },
      { key: "change", label: "Chg", unit: "%" },
      { key: "y1", label: "1Y", unit: "%" },
    ],
  },
  bond: {
    title: "US Treasuries (auction data)",
    note: "TreasuryDirect auction results for outstanding securities. Corporate and foreign bonds have no free feed.",
    search: "CUSIP or term",
    cols: [
      { key: "cusip", label: "CUSIP", fmt: "text" },
      { key: "type", label: "Type", fmt: "text" },
      { key: "term", label: "Term", fmt: "text" },
      { key: "coupon", label: "Coupon %", fmt: "num" },
      { key: "yield", label: "Auction yield %", fmt: "num" },
      { key: "price", label: "Price/100", fmt: "num" },
      { key: "issued", label: "Issued", fmt: "date" },
      { key: "maturity", label: "Matures", fmt: "date" },
      { key: "years", label: "Years left", fmt: "years" },
    ],
    selects: [{ key: "type", label: "Type", options: [all("All types"), ...["Bill", "Note", "Bond", "TIPS", "FRN"].map((t) => ({ value: t, label: t }))] }],
    ranges: [
      { key: "years", label: "Years left" },
      { key: "coupon", label: "Coupon", unit: "%" },
      { key: "yield", label: "Yield", unit: "%" },
    ],
  },
  cex: {
    title: "Centralised exchange spot markets",
    note: "Public tickers from Coinbase, Kraken and OKX. Kraken change is since 00:00 UTC.",
    search: "Pair",
    cols: [
      { key: "pair", label: "Pair", fmt: "text" },
      { key: "exchange", label: "Exchange", fmt: "text" },
      { key: "last", label: "Last", fmt: "num" },
      { key: "change", label: "24h %", fmt: "pct", signed: true },
      { key: "high", label: "24h high", fmt: "num" },
      { key: "low", label: "24h low", fmt: "num" },
      { key: "volume", label: "24h vol (quote)", fmt: "vol" },
      { key: "range", label: "Range pos %", fmt: "num" },
    ],
    selects: [
      { key: "exchange", label: "Exchange", source: true, options: [all("All exchanges"), { value: "Coinbase", label: "Coinbase" }, { value: "Kraken", label: "Kraken" }, { value: "OKX", label: "OKX" }] },
      { key: "quote", label: "Quote currency", options: [all("Any quote"), ...["USD", "USDT", "USDC", "BTC", "EUR"].map((q) => ({ value: q, label: q }))] },
    ],
    ranges: [
      { key: "change", label: "24h", unit: "%" },
      { key: "volume", label: "Volume", unit: "quote" },
      { key: "range", label: "Range pos", unit: "%" },
    ],
  },
  dex: {
    title: "On-chain DEX pools",
    note: "GeckoTerminal data. On-chain tokens are unvetted: anyone can list one.",
    search: "Search pools, then Enter",
    cols: [
      { key: "pair", label: "Pair", fmt: "text" },
      { key: "network", label: "Network", fmt: "text" },
      { key: "dex", label: "DEX", fmt: "text" },
      { key: "price", label: "Price $", fmt: "num" },
      { key: "m5", label: "5m %", fmt: "pct", signed: true },
      { key: "h1", label: "1h %", fmt: "pct", signed: true },
      { key: "h24", label: "24h %", fmt: "pct", signed: true },
      { key: "volume", label: "24h vol $", fmt: "vol" },
      { key: "liquidity", label: "Liquidity $", fmt: "vol" },
      { key: "fdv", label: "FDV $", fmt: "vol" },
      { key: "age", label: "Age", fmt: "age" },
      { key: "buys", label: "Buys", fmt: "vol" },
      { key: "sells", label: "Sells", fmt: "vol" },
    ],
    selects: [
      { key: "network", label: "Network", source: true, options: NETWORKS },
      { key: "list", label: "List", source: true, options: [{ value: "trending", label: "Trending" }, { value: "top", label: "Top" }, { value: "new", label: "New" }] },
    ],
    ranges: [
      { key: "liquidity", label: "Liquidity", unit: "$" },
      { key: "volume", label: "Volume", unit: "$" },
      { key: "age", label: "Age", unit: "h" },
      { key: "m5", label: "5m", unit: "%" },
      { key: "h1", label: "1h", unit: "%" },
      { key: "h24", label: "24h", unit: "%" },
    ],
  },
};

export const filterKey = (kind: AssetKind) => `tickr.assetScreen.${kind}`;

export function cleanFilter(kind: AssetKind, raw: unknown): AssetFilter {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof AssetFilter, unknown>>;
  const map = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const spec = SPECS[kind];
  const sel = Object.fromEntries(spec.selects.map((s) => {
    const v = map(o.sel)[s.key];
    return [s.key, s.options.some((c) => c.value === v) ? (v as string) : s.options[0].value];
  }));
  const nums = (v: unknown) => Object.fromEntries(spec.ranges.flatMap((r) => {
    const x = map(v)[r.key];
    return typeof x === "string" && x.length <= 16 ? [[r.key, x]] : [];
  }));
  return { q: typeof o.q === "string" ? o.q.slice(0, 60) : "", sel, min: nums(o.min), max: nums(o.max) };
}

export function toNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[$,%+\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!s || !/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return null;
  return Number(s);
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function issuerOf(name: string): string {
  let best: string | null = null;
  let at = Infinity;
  for (const i of ISSUERS) {
    const m = new RegExp(`\\b${i.replace(/[.]/g, "\\.")}\\b`, "i").exec(name);
    if (m && m.index < at) [best, at] = [i, m.index];
  }
  return best ?? "Other";
}

const LEVERAGED = /\b[1-9](?:\.\d+)?x\b|\bultra(?:pro)?(?:short)?\b(?!-)|\bleveraged\b/i;
const INVERSE = /\binverse\b|\bbear\b|ultra(?:pro)?short|(?<!ultra[- ])\bshort\b(?![- ](?:term|duration|maturity|dated))/i;

export function leverageOf(name: string): string | null {
  const lev = LEVERAGED.test(name);
  const inv = INVERSE.test(name);
  return lev && inv ? "Lev inverse" : lev ? "Leveraged" : inv ? "Inverse" : null;
}

export function parseEtfs(json: unknown): AssetRow[] {
  const d = obj(obj(json).data);
  const rows = list(obj(d.data).rows ?? d.rows ?? obj(d.table).rows);
  return rows.flatMap((raw) => {
    const r = obj(raw);
    const symbol = str(r.symbol)?.toUpperCase();
    if (!symbol) return [];
    const name = str(r.companyName) ?? "";
    return [{
      id: symbol,
      symbol,
      v: { symbol, name, issuer: issuerOf(name), lev: leverageOf(name), price: toNum(r.lastSalePrice), change: toNum(r.percentageChange), y1: toNum(r.oneYearPercentage) },
    }];
  });
}

const day = (v: unknown) => {
  const s = str(v);
  const t = s ? Date.parse(s.length === 10 ? `${s}T00:00:00Z` : /Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`) : NaN;
  return Number.isFinite(t) ? t : null;
};
const yes = (v: unknown) => str(v)?.toLowerCase() === "yes" || v === true;

export function parseTreasuries(json: unknown, now: number): AssetRow[] {
  const best = new Map<string, { auction: number; row: AssetRow }>();
  for (const raw of list(json)) {
    const r = obj(raw);
    const cusip = str(r.cusip);
    const maturity = day(r.maturityDate);
    if (!cusip || maturity == null || maturity <= now) continue;
    const auction = day(r.auctionDate) ?? 0;
    const prev = best.get(cusip);
    if (prev && prev.auction >= auction) continue;
    const type = yes(r.tips) ? "TIPS" : yes(r.floatingRate) ? "FRN" : (str(r.securityType) ?? "—");
    const yld = [r.highYield, r.highInvestmentRate, r.highDiscountRate].map(toNum).find((x) => x != null) ?? null;
    best.set(cusip, {
      auction,
      row: {
        id: cusip,
        v: { cusip, type, term: str(r.securityTerm), coupon: toNum(r.interestRate), yield: yld, price: toNum(r.pricePer100), issued: day(r.issueDate), maturity, years: (maturity - now) / (365.25 * 86400_000) },
      },
    });
  }
  return [...best.values()].map((b) => b.row).sort((a, b) => Number(a.v.maturity) - Number(b.v.maturity));
}

const ALIAS: Record<string, string> = { XBT: "BTC", XDG: "DOGE" };
const asset = (s: string) => ALIAS[s] ?? s;

function cex(exchange: string, base: string, quote: string, last: number | null, open: number | null, high: number | null, low: number | null, volume: number | null): AssetRow {
  const [b, q] = [asset(base.toUpperCase()), asset(quote.toUpperCase())];
  const range = last != null && high != null && low != null && high > low ? ((last - low) / (high - low)) * 100 : null;
  return {
    id: `${exchange}:${b}/${q}`,
    symbol: q === "USD" && /^[A-Z0-9]{2,10}$/.test(b) ? `${b}-USD` : undefined,
    v: { pair: `${b}/${q}`, exchange, quote: q, last, change: last != null && open ? (last / open - 1) * 100 : null, high, low, volume, range },
  };
}

export function parseCoinbaseStats(json: unknown): AssetRow[] {
  return Object.entries(obj(json)).flatMap(([id, raw]) => {
    const [base, quote] = id.split("-");
    const s = obj(obj(raw).stats_24hour);
    const last = toNum(s.last);
    if (!base || !quote || last == null) return [];
    const vol = toNum(s.volume);
    return [cex("Coinbase", base, quote, last, toNum(s.open), toNum(s.high), toNum(s.low), vol == null ? null : vol * last)];
  });
}

export function parseKraken(ticker: unknown, pairs: unknown): AssetRow[] {
  const names = obj(obj(pairs).result);
  return Object.entries(obj(obj(ticker).result)).flatMap(([id, raw]) => {
    const t = obj(raw);
    const ws = str(obj(names[id]).wsname)?.split("/");
    const last = toNum(list(t.c)[0]);
    if (!ws || ws.length !== 2 || last == null) return [];
    const vol = toNum(list(t.v)[1]);
    const vwap = toNum(list(t.p)[1]);
    return [cex("Kraken", ws[0], ws[1], last, toNum(t.o), toNum(list(t.h)[1]), toNum(list(t.l)[1]), vol != null && vwap != null ? vol * vwap : null)];
  });
}

export function parseOkx(json: unknown): AssetRow[] {
  return list(obj(json).data).flatMap((raw) => {
    const r = obj(raw);
    const [base, quote] = (str(r.instId) ?? "").split("-");
    const last = toNum(r.last);
    if (!base || !quote || last == null) return [];
    return [cex("OKX", base, quote, last, toNum(r.open24h), toNum(r.high24h), toNum(r.low24h), toNum(r.volCcy24h))];
  });
}

export function parsePools(json: unknown, network: string, now: number): AssetRow[] {
  const label = NETWORKS.find((n) => n.value === network)?.label ?? network;
  return list(obj(json).data).flatMap((raw) => {
    const p = obj(raw);
    const a = obj(p.attributes);
    const rel = obj(p.relationships);
    const id = str(p.id);
    if (!id) return [];
    const net = str(obj(obj(rel.network).data).id) ?? network;
    const chg = obj(a.price_change_percentage);
    const tx = obj(obj(a.transactions).h24);
    const created = day(a.pool_created_at);
    const address = str(a.address);
    return [{
      id,
      url: address ? `https://www.geckoterminal.com/${encodeURIComponent(net)}/pools/${encodeURIComponent(address)}` : undefined,
      v: {
        pair: str(a.name) ?? id,
        network: net === network ? label : net,
        dex: str(obj(obj(rel.dex).data).id),
        price: toNum(a.base_token_price_usd),
        m5: toNum(chg.m5),
        h1: toNum(chg.h1),
        h24: toNum(chg.h24),
        volume: toNum(obj(a.volume_usd).h24),
        liquidity: toNum(a.reserve_in_usd),
        fdv: toNum(a.fdv_usd) ?? toNum(a.market_cap_usd),
        age: created == null ? null : Math.max(0, (now - created) / 3600_000),
        buys: toNum(tx.buys),
        sells: toNum(tx.sells),
      },
    }];
  });
}

export function parseBound(text: string | undefined): number {
  const s = (text ?? "").trim();
  if (!s) return NaN;
  return Number(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, "") : s.replace(",", "."));
}

export function filterRows(kind: AssetKind, rows: AssetRow[], f: AssetFilter): AssetRow[] {
  const spec = SPECS[kind];
  const q = kind === "dex" ? "" : f.q.trim().toLowerCase();
  const text = spec.cols.filter((c) => c.fmt === "text").map((c) => c.key);
  const bounds = spec.ranges.flatMap((r) => {
    const [lo, hi] = [f.min[r.key], f.max[r.key]].map(parseBound);
    return Number.isFinite(lo) || Number.isFinite(hi) ? [{ key: r.key, lo, hi }] : [];
  });
  const sels = spec.selects.filter((s) => !s.source && f.sel[s.key]);
  return rows.filter((r) => {
    if (q && !text.some((k) => String(r.v[k] ?? "").toLowerCase().includes(q))) return false;
    if (!sels.every((s) => (s.test ? s.test(r, f.sel[s.key]) : r.v[s.key] === f.sel[s.key]))) return false;
    return bounds.every(({ key, lo, hi }) => {
      const v = r.v[key];
      return typeof v === "number" && !(v < lo) && !(v > hi);
    });
  });
}

export function sortRows(rows: AssetRow[], key: string | null, dir: "asc" | "desc"): AssetRow[] {
  if (!key) return rows;
  const sign = dir === "asc" ? 1 : -1;
  const known = (v: Cell) => v != null && v !== "";
  return [...rows].sort((a, b) => {
    const [x, y] = [a.v[key], b.v[key]];
    if (!known(x) || !known(y)) return known(x) === known(y) ? 0 : known(x) ? -1 : 1;
    if (typeof x === "number" && typeof y === "number") return sign * (x - y);
    return sign * String(x).localeCompare(String(y));
  });
}

const TTL = 60_000;
const cache = new Map<string, { at: number; data: Promise<unknown> }>();

export function getJson(url: string, fresh = false, now = Date.now()): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && !fresh && now - hit.at < TTL) return hit.data;
  const data = fetchJson(url);
  cache.set(url, { at: now, data });
  data.catch(() => cache.get(url)?.data === data && cache.delete(url));
  return data;
}

const GT = "https://api.geckoterminal.com/api/v2";

export function poolsUrl(network: string, listName: string, query: string): string {
  const net = encodeURIComponent(network);
  if (query.trim()) return `${GT}/search/pools?query=${encodeURIComponent(query.trim())}&network=${net}`;
  if (listName === "top") return `${GT}/networks/${net}/pools?page=1`;
  if (listName === "new") return `${GT}/networks/${net}/new_pools`;
  return `${GT}/networks/${net}/trending_pools`;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface Loaded {
  rows: AssetRow[];
  errors: string[];
  failed: string[];
}

export function keepFailed(old: AssetRow[], got: Loaded): AssetRow[] {
  const has = new Set(got.rows.map((r) => r.id));
  const kept = old.filter((r) => !has.has(r.id) && got.failed.includes(r.source ?? ""));
  return [...got.rows, ...kept];
}

export async function loadAssets(kind: AssetKind, f: AssetFilter, fresh: boolean, now = Date.now()): Promise<Loaded> {
  const get = (url: string) => getJson(url, fresh, now);
  const jobs: [string, () => Promise<AssetRow[]>][] = [];
  if (kind === "etf") jobs.push(["Nasdaq", async () => parseEtfs(await get("https://api.nasdaq.com/api/screener/etf?tableonly=true&download=true"))]);
  if (kind === "bond") jobs.push(["TreasuryDirect", async () => parseTreasuries(await get(`https://www.treasurydirect.gov/TA_WS/securities/search?format=json&dateFieldName=maturityDate&startDate=${isoDay(now)}`), now)]);
  if (kind === "dex") jobs.push(["GeckoTerminal", async () => parsePools(await get(poolsUrl(f.sel.network, f.sel.list, f.q)), f.sel.network, now)]);
  if (kind === "cex") {
    const want = (x: string) => !f.sel.exchange || f.sel.exchange === x;
    if (want("Coinbase")) jobs.push(["Coinbase", async () => parseCoinbaseStats(await get("https://api.exchange.coinbase.com/products/stats"))]);
    if (want("Kraken")) jobs.push(["Kraken", async () => {
      const [t, p] = await Promise.all([get("https://api.kraken.com/0/public/Ticker"), get("https://api.kraken.com/0/public/AssetPairs")]);
      return parseKraken(t, p);
    }]);
    if (want("OKX")) jobs.push(["OKX", async () => parseOkx(await get("https://www.okx.com/api/v5/market/tickers?instType=SPOT"))]);
  }
  const done = await Promise.allSettled(jobs.map(async ([name, run]) => {
    const rows = (await run()).map((r) => ({ ...r, source: name }));
    if (!rows.length && kind !== "dex") throw new Error("no rows in the response");
    return rows;
  }));
  const rows = done.flatMap((d) => (d.status === "fulfilled" ? d.value : []));
  return {
    rows: [...new Map(rows.map((r) => [r.id, r])).values()],
    failed: jobs.flatMap(([name], i) => (done[i].status === "rejected" ? [name] : [])),
    errors: done.flatMap((d, i) => (d.status === "rejected" ? [`${jobs[i][0]}: ${String(d.reason)}`] : [])),
  };
}
