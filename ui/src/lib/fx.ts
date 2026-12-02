const MINOR: Record<string, [string, number]> = { GBp: ["GBP", 100], GBX: ["GBP", 100], ILA: ["ILS", 100], ZAc: ["ZAR", 100], ZAC: ["ZAR", 100] };

export function majorUnit(currency: string): { code: string; div: number } | null {
  const m = MINOR[currency];
  if (m) return { code: m[0], div: m[1] };
  return /^[A-Z]{3}$/.test(currency) ? { code: currency, div: 1 } : null;
}

export function fxPairs(from: string, to: string): string[] {
  if (from === to) return [];
  return [...new Set([`${from}${to}=X`, ...[from, to].filter((c) => c !== "USD").map((c) => `${c}USD=X`)])];
}

const positive = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export function fxRate(from: string, to: string, rates: Record<string, number>): number | null {
  if (from === to) return 1;
  const direct = positive(rates[`${from}${to}=X`]);
  if (direct) return direct;
  const leg = (c: string) => (c === "USD" ? 1 : positive(rates[`${c}USD=X`]));
  const a = leg(from);
  const b = leg(to);
  return a && b ? a / b : null;
}

export function converts(currency: string, home: string, symbol?: string | null): boolean {
  return !!home && !!currency && currency !== home && !symbol?.startsWith("^") && !symbol?.toUpperCase().endsWith("=X") && majorUnit(currency) !== null;
}

export function convertPrice(value: number, currency: string, home: string, rates: Record<string, number>): number | null {
  const unit = majorUnit(currency);
  if (!unit || !Number.isFinite(value)) return null;
  const rate = fxRate(unit.code, home, rates);
  return rate == null ? null : (value / unit.div) * rate;
}
