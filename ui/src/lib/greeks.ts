export const RISK_FREE = 0.04;
export const MIN_IV = 0.01;
export const MIN_YEARS = 1 / 365 / 24;

export interface Greeks {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export function cdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

const NY_HOUR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" });

export function expiryClose(expiry: number): number {
  return expiry % 86400 ? expiry : expiry + (28 - Number(NY_HOUR.format((expiry + 43200) * 1000))) * 3600;
}

export function yearsTo(expiry: number | null, now = Date.now() / 1000): number {
  return Math.max(MIN_YEARS, expiry == null ? 0 : (expiryClose(expiry) - now) / 86400 / 365);
}

export function greeks(kind: "call" | "put", spot: number | null, strike: number, years: number, iv: number | null, rate = RISK_FREE): Greeks | null {
  if (spot == null || iv == null || !(iv > 0) || !(spot > 0) || !(strike > 0)) return null;
  const t = Math.max(MIN_YEARS, years);
  const root = Math.sqrt(t);
  const d1 = (Math.log(spot / strike) + (rate + (iv * iv) / 2) * t) / (iv * root);
  const d2 = d1 - iv * root;
  const pdf = 0.3989422804014327 * Math.exp((-d1 * d1) / 2);
  const decay = rate * strike * Math.exp(-rate * t);
  const theta = -(spot * pdf * iv) / (2 * root) + (kind === "call" ? -decay * cdf(d2) : decay * cdf(-d2));
  return {
    delta: kind === "call" ? cdf(d1) : cdf(d1) - 1,
    gamma: pdf / (spot * iv * root),
    theta: theta / 365,
    vega: (spot * pdf * root) / 100,
  };
}

export function bsPrice(kind: "call" | "put", spot: number, strike: number, years: number, iv: number, rate = RISK_FREE): number {
  if (!(spot > 0)) return kind === "put" ? strike * Math.exp(-rate * Math.max(0, years)) : 0;
  if (!(years > 0) || !(iv > 0) || !(strike > 0)) return Math.max(kind === "call" ? spot - strike : strike - spot, 0);
  const root = Math.sqrt(years);
  const d1 = (Math.log(spot / strike) + (rate + (iv * iv) / 2) * years) / (iv * root);
  const d2 = d1 - iv * root;
  const disc = strike * Math.exp(-rate * years);
  return kind === "call" ? spot * cdf(d1) - disc * cdf(d2) : disc * cdf(-d2) - spot * cdf(-d1);
}
