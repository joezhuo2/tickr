export const EARNINGS_SOON_DAYS = 14;

export function rangePosition(price: number | null | undefined, low: number | null | undefined, high: number | null | undefined): number | null {
  if (price == null || low == null || high == null || !Number.isFinite(price) || !(high > low)) return null;
  return Math.min(1, Math.max(0, (price - low) / (high - low)));
}

export function earningsSoon(days: number | null | undefined): boolean {
  return days != null && days >= 0 && days <= EARNINGS_SOON_DAYS;
}
