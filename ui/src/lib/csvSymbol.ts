import { isCombo } from "./combo";

export const CSV_PREFIX = "CSV:";

export const isCsvSymbol = (symbol: string | null | undefined) => (symbol ?? "").trim().toUpperCase().startsWith(CSV_PREFIX);

export function needsLive(symbol: string, lead: string): string | null {
  if (isCsvSymbol(symbol)) return `${lead} live data, not an imported CSV`;
  if (isCombo(symbol)) return `${lead} one real symbol, not a spread or ratio`;
  return null;
}
