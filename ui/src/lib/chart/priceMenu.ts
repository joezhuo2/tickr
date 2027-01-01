import { digitsFor } from "../format";
import type { Side } from "../paper/paper";

export type PriceAction =
  | { id: "alert"; direction: "above" | "below" }
  | { id: "level" }
  | { id: "order"; side: Side; kind: "limit" | "stop" }
  | { id: "copy" };

export interface PriceItem { action: PriceAction; label: string }

export function priceActions(price: number, last: number | null, text: string, trade = true): PriceItem[] {
  const items: PriceItem[] = [];
  if (trade && price > 0) {
    const direction = last != null && price < last ? "below" : "above";
    items.push({ action: { id: "alert", direction }, label: `Add alert ${direction} ${text}` });
  }
  items.push({ action: { id: "level" }, label: `Add level at ${text}` });
  if (trade && price > 0) {
    const orders: { side: Side; kind: "limit" | "stop" }[] = last == null
      ? [{ side: "buy", kind: "limit" }, { side: "buy", kind: "stop" }, { side: "sell", kind: "limit" }, { side: "sell", kind: "stop" }]
      : price < last ? [{ side: "buy", kind: "limit" }, { side: "sell", kind: "stop" }]
      : price > last ? [{ side: "buy", kind: "stop" }, { side: "sell", kind: "limit" }]
      : [{ side: "buy", kind: "limit" }, { side: "sell", kind: "limit" }];
    for (const o of orders) items.push({ action: { id: "order", ...o }, label: `Paper ${o.side} ${o.kind} at ${text}…` });
  }
  items.push({ action: { id: "copy" }, label: `Copy price ${text}` });
  return items;
}

export function roundPrice(price: number, digits: number | undefined): number {
  return Number(price.toFixed(digits ?? digitsFor(price)));
}
