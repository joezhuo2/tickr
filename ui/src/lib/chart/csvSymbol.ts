import { isCombo } from "./combo";
import { isEconSymbol } from "../market/econSeries";

export const CSV_PREFIX = "CSV:";

export const isCsvSymbol = (symbol: string | null | undefined) => (symbol ?? "").trim().toUpperCase().startsWith(CSV_PREFIX);

export function needsLive(symbol: string, lead: string): string | null {
  if (isCsvSymbol(symbol)) return `${lead} live data, not an imported CSV`;
  if (isEconSymbol(symbol)) return `${lead} live market data, not an economic series`;
  if (isCombo(symbol)) return `${lead} one real symbol, not a spread or ratio`;
  return null;
}
