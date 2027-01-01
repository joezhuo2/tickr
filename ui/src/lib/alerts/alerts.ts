import { leadError } from "../market/econRelease";
import { num, stamp } from "../format";
import type { AlertKind, PriceAlert } from "../types";

export type AlertStatus = "armed" | "triggered" | "paused";
export type AlertFilter = "all" | AlertStatus;

export const ALERT_FILTERS: { key: AlertFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "armed", label: "Armed" },
  { key: "triggered", label: "Triggered" },
  { key: "paused", label: "Paused" },
];

type StatusFields = Pick<PriceAlert, "enabled" | "recurring" | "triggered_at">;

export function alertStatus(a: StatusFields): AlertStatus {
  if (a.enabled) return "armed";
  return a.recurring || a.triggered_at == null ? "paused" : "triggered";
}

export function filterAlerts<T extends StatusFields>(alerts: T[], filter: AlertFilter): T[] {
  return filter === "all" ? alerts : alerts.filter((a) => alertStatus(a) === filter);
}

export function sortAlerts<T extends Pick<PriceAlert, "id" | "triggered_at">>(alerts: T[], filter: AlertFilter): T[] {
  if (filter !== "triggered") return [...alerts];
  return [...alerts].sort((a, b) => (b.triggered_at ?? 0) - (a.triggered_at ?? 0) || a.id - b.id);
}

export function visibleAlerts<T extends StatusFields & Pick<PriceAlert, "id">>(alerts: T[], filter: AlertFilter): T[] {
  return sortAlerts(filterAlerts(alerts, filter), filter);
}

export function alertCounts(alerts: StatusFields[]): Record<AlertFilter, number> {
  const counts: Record<AlertFilter, number> = { all: alerts.length, armed: 0, triggered: 0, paused: 0 };
  for (const a of alerts) counts[alertStatus(a)]++;
  return counts;
}

export function emptyMessage(filter: AlertFilter): string {
  return filter === "all" ? "No price alerts yet." : `No ${filter} alerts.`;
}

export function fireTime(t: number, locale?: string, timeZone?: string): string {
  return stamp(t * 1000, { dateStyle: "medium", timeStyle: "short", timeZone }, locale)
    .replace(/\u202f/g, " ");
}

export interface TriggerInfo {
  label: "Triggered" | "Last fired";
  price: string | null;
  time: string;
}

export function triggerInfo(a: StatusFields & Pick<PriceAlert, "triggered_price">, locale?: string, timeZone?: string): TriggerInfo | null {
  if (a.triggered_at == null) return null;
  const price = a.triggered_price != null && Number.isFinite(a.triggered_price) && a.triggered_price > 0 ? num(a.triggered_price) : null;
  return {
    label: alertStatus(a) === "triggered" ? "Triggered" : "Last fired",
    price,
    time: fireTime(a.triggered_at, locale, timeZone),
  };
}

export function toggleLabel(status: AlertStatus): string {
  return status === "armed" ? "Pause" : status === "paused" ? "Resume" : "Rearm";
}

export function levelError(level: number | undefined | null, noun: string): string | null {
  if (level == null || !Number.isFinite(level) || level <= 0) return `Enter a ${noun.toLowerCase()} greater than zero.`;
  return null;
}

export function addedAlert<T extends { id: number }>(before: T[], after: T[]): T | undefined {
  const known = new Set(before.map((a) => a.id));
  return after.find((a) => !known.has(a.id));
}

const EVENT_KINDS: AlertKind[] = ["earnings_days", "dividend_days", "market_open", "market_close", "rel_volume", "news", "econ_release"];

export const isEventKind = (kind: AlertKind): boolean => EVENT_KINDS.includes(kind);
export const usesLevel = (kind: AlertKind): boolean => kind !== "market_open" && kind !== "market_close" && kind !== "news";
const usesDays = (kind: AlertKind): boolean => kind === "earnings_days" || kind === "dividend_days";
export const canRecur = (kind: AlertKind): boolean => !usesDays(kind);

export function levelNoun(kind: AlertKind): string {
  if (kind === "price") return "Price";
  if (kind === "trail_amount") return "Amount";
  if (kind === "rel_volume") return "Relative volume";
  if (kind === "econ_release") return "Minutes";
  return usesDays(kind) ? "Days" : "Percent";
}

export function levelUnit(kind: AlertKind): string {
  if (kind === "price" || kind === "trail_amount") return "";
  if (kind === "rel_volume") return "x";
  if (kind === "econ_release") return "min before";
  return usesDays(kind) ? "days" : "%";
}

export function kindLevelError(kind: AlertKind, level: number | undefined | null): string | null {
  if (!usesLevel(kind)) return null;
  if (kind === "econ_release") return leadError(level);
  if (usesDays(kind)) return level != null && Number.isInteger(level) && level >= 0 && level <= 365 ? null : "Enter a whole number of days from 0 to 365.";
  return levelError(level, levelNoun(kind));
}

export function nextWake(alerts: readonly Pick<PriceAlert, "snooze_until" | "expires_at">[], now: number): number | null {
  const next = Math.min(...alerts.flatMap((a) => [a.snooze_until, a.expires_at]).filter((t) => t != null && t > now) as number[]);
  return Number.isFinite(next) ? next : null;
}

export function dormancy(a: Pick<PriceAlert, "enabled" | "snooze_until" | "expires_at">, now: number): "snoozed" | "expired" | null {
  if (a.expires_at != null && a.expires_at <= now) return "expired";
  return a.enabled && a.snooze_until != null && a.snooze_until > now ? "snoozed" : null;
}
