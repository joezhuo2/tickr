import { num } from "../format";
import { RELEASES } from "../market/econRelease";
import type { AlertKind, PriceAlert } from "../types";

export type WebhookKind = "discord" | "telegram" | "ntfy";
export interface Webhook { id: number; kind: WebhookKind; name: string; chat_id: string }
export interface FiredAlert { at: number; symbol: string; text: string; price: number | null }
export interface GroupAlert {
  id: number;
  group: string;
  kind: AlertKind;
  direction: "above" | "below";
  level: number;
  recurring: boolean;
  cooldown_mins: number;
  regular_only: boolean;
  enabled: boolean;
  children: Record<string, number>;
}
export interface AlertCenter { sound: string; webhooks: Webhook[]; history: FiredAlert[]; groups: GroupAlert[] }

export const WEBHOOK_KINDS: { key: WebhookKind; label: string; target: string; chat: boolean }[] = [
  { key: "discord", label: "Discord", target: "Webhook URL (https://discord.com/api/webhooks/…)", chat: false },
  { key: "telegram", label: "Telegram", target: "Bot token from @BotFather", chat: true },
  { key: "ntfy", label: "ntfy", target: "Topic URL (https://ntfy.sh/your-topic)", chat: false },
];

export function childIds(groups: readonly GroupAlert[]): Set<number> {
  return new Set(groups.flatMap((g) => Object.values(g.children)));
}

export function soloAlerts<T extends Pick<PriceAlert, "id">>(alerts: readonly T[], groups: readonly GroupAlert[]): T[] {
  const kids = childIds(groups);
  return alerts.filter((a) => !kids.has(a.id));
}

export function groupProgress(g: Pick<GroupAlert, "children">, alerts: readonly Pick<PriceAlert, "id" | "enabled" | "triggered_at">[], size: number): { total: number; skipped: number; armed: number; fired: number } {
  const ids = new Set(Object.values(g.children));
  const mine = alerts.filter((a) => ids.has(a.id));
  return { total: Math.max(size, mine.length), skipped: Math.max(0, size - mine.length), armed: mine.filter((a) => a.enabled).length, fired: mine.filter((a) => a.triggered_at != null).length };
}

export function firedRelease(f: Pick<FiredAlert, "symbol" | "text" | "price">): boolean {
  return f.price == null && f.text.includes(" is released ") && RELEASES.some((r) => r.key === f.symbol);
}

export function historyPrice(f: Pick<FiredAlert, "price">): string {
  return f.price != null && Number.isFinite(f.price) && f.price > 0 ? num(f.price) : "—";
}
