export const RELEASES: { key: string; name: string }[] = [
  { key: "CPI", name: "CPI" },
  { key: "PPI", name: "PPI" },
  { key: "NFP", name: "Nonfarm payrolls" },
  { key: "FOMC", name: "FOMC rate decision" },
  { key: "GDP", name: "GDP" },
  { key: "PCE", name: "PCE prices" },
  { key: "RETAIL", name: "Retail sales" },
  { key: "JOBLESS", name: "Jobless claims" },
];

export const MAX_LEAD_MINS = 1440;

export function releaseName(key: string): string {
  return RELEASES.find((r) => r.key === key)?.name ?? key;
}

export function leadError(level: number | undefined | null): string | null {
  return level != null && Number.isInteger(level) && level >= 1 && level <= MAX_LEAD_MINS ? null : `Enter a whole number of minutes from 1 to ${MAX_LEAD_MINS}.`;
}
