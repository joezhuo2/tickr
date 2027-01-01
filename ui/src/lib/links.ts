import { isCombo } from "./chart/combo";
import { instrumentOf } from "./instrument";

export type LinkSite = "yahoo" | "tradingview" | "sec";

export interface SiteLink {
  site: LinkSite;
  label: string;
  url: string;
}

const TV_INDEX: Record<string, string> = { "^GSPC": "SP:SPX", "^DJI": "DJ:DJI", "^IXIC": "NASDAQ:IXIC", "^NDX": "NASDAQ:NDX", "^RUT": "TVC:RUT", "^VIX": "CBOE:VIX", "^FTSE": "TVC:UKX", "^N225": "TVC:NI225", "^GDAXI": "XETR:DAX", "^HSI": "TVC:HSI" };
const TV_SUFFIX: Record<string, string> = { TO: "TSX", V: "TSXV", NE: "NEO", L: "LSE", HK: "HKEX", AX: "ASX", DE: "XETR", F: "FWB", PA: "EURONEXT", AS: "EURONEXT", BR: "EURONEXT", MI: "MIL", MC: "BME", SW: "SIX", ST: "OMXSTO", CO: "OMXCOP", OL: "OSL", T: "TSE", KS: "KRX", NS: "NSE", BO: "BSE", SA: "BMFBOVESPA", MX: "BMV" };
const CRYPTO = /^([A-Z0-9]{2,10})-(USD|USDT|USDC|EUR|GBP|BTC|ETH)$/;

const clean = (symbol: string) => symbol.trim().toUpperCase();

export function isCrypto(symbol: string): boolean {
  return CRYPTO.test(clean(symbol));
}

export function isUsEquity(symbol: string, currency?: string | null): boolean {
  const s = clean(symbol);
  if (!s || isCombo(s) || instrumentOf(s) !== "other" || s.startsWith("^") || isCrypto(s) || s.includes(".")) return false;
  return !currency || currency === "USD";
}

export function tradingViewSymbol(symbol: string): string {
  const s = clean(symbol);
  if (TV_INDEX[s]) return TV_INDEX[s];
  if (s.startsWith("^")) return s.slice(1);
  const fx = /^([A-Z]{3})([A-Z]{3})?=X$/.exec(s);
  if (fx) return `FX:${fx[2] ? fx[1] + fx[2] : `USD${fx[1]}`}`;
  const fut = /^([A-Z0-9]{1,6})=F$/.exec(s);
  if (fut) return `${fut[1]}1!`;
  const crypto = CRYPTO.exec(s);
  if (crypto) return `${crypto[1]}${crypto[2]}`;
  const listed = /^(.+)\.([A-Z]{1,2})$/.exec(s);
  if (listed && TV_SUFFIX[listed[2]]) return `${TV_SUFFIX[listed[2]]}:${listed[1].replace(/-/g, ".")}`;
  return s.replace(/-/g, ".");
}

export function siteLinks(symbol: string, currency?: string | null): SiteLink[] {
  const s = clean(symbol);
  if (!s || isCombo(s)) return [];
  const links: SiteLink[] = [
    { site: "yahoo", label: "Yahoo Finance", url: `https://finance.yahoo.com/quote/${encodeURIComponent(s)}/` },
    { site: "tradingview", label: "TradingView", url: `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tradingViewSymbol(s))}` },
  ];
  if (isUsEquity(s, currency)) links.push({ site: "sec", label: "SEC EDGAR", url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(s)}&type=&dateb=&owner=include&count=40` });
  return links;
}
