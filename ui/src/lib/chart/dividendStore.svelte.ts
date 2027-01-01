import { invoke } from "@tauri-apps/api/core";
import { cleanDividends, type Dividend } from "./adjust";

export const dividendHistory = $state<Record<string, Dividend[]>>({});
const asked = new Set<string>();

export function wantDividends(symbol: string) {
  if (asked.has(symbol)) return;
  asked.add(symbol);
  invoke<unknown>("get_dividends", { symbol }).then((d) => (dividendHistory[symbol] = cleanDividends(d)), () => asked.delete(symbol));
}
