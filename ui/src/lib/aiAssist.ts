import { kindLevelError, usesLevel } from "./alerts/alerts";
import { FIELDS, MAX_RULES, PATTERN_CHOICES, SECTORS, fieldOf, opsFor, ruleLabel, ruleValid } from "./market/screener";
import { DERIVED, FIELDS as PRICE_FIELDS, FUNCTIONS, INDICATORS, MAX_PERIOD, check } from "./options/strategy";
import type { AiFeature, AlertKind, ScreenOp, ScreenRule } from "./types";

export const AI_OFF_HINT = "AI not configured — set it in Settings";
export const MAX_ASK = 300;
const MAX_REPLY = 20_000;

export type AiConfigLike = { provider?: string; base_url: string; model: string } & Partial<Record<`${AiFeature}_model`, string>>;

export type AiReply = { content: string; model: string; thinking: string };

export const hasFixedUrl = (provider: string | undefined) => provider === "claude" || provider === "chatgpt";

export function aiReady(c: AiConfigLike | null | undefined, feature: AiFeature): boolean {
  return !!c && (hasFixedUrl(c.provider) || c.base_url.trim() !== "") && ((c[`${feature}_model`] ?? "").trim() !== "" || c.model.trim() !== "");
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function attempt<T>(f: () => T): Parsed<T> {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export function extractJson(text: string): unknown {
  if (text.length > MAX_REPLY) throw new Error("The AI reply was too long");
  const end = text.lastIndexOf("}");
  let start = text.indexOf("{");
  if (start < 0 || end <= start) throw new Error("The AI reply had no JSON object");
  for (let tries = 0; start >= 0 && start < end && tries < 20; tries++) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      start = text.indexOf("{", start + 1);
    }
  }
  throw new Error("The AI reply was not valid JSON");
}

const quote = (v: unknown) => JSON.stringify(v) ?? String(v);

function obj(v: unknown, what: string, allowed: readonly string[]): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`${what} must be a JSON object`);
  const extra = Object.keys(v).filter((k) => !allowed.includes(k));
  if (extra.length) throw new Error(`${what} has unknown field${extra.length > 1 ? "s" : ""} ${extra.map(quote).join(", ")}`);
  return v as Record<string, unknown>;
}

function num(v: unknown, what: string, lo: number, hi: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${what} must be a number`);
  if (v < lo || v > hi) throw new Error(`${what} ${v} is out of range (${lo} to ${hi})`);
  return v;
}

function str(v: unknown, what: string, max: number): string {
  if (v == null) return "";
  if (typeof v !== "string") throw new Error(`${what} must be text`);
  const s = v.trim();
  if (s.length > max) throw new Error(`${what} is longer than ${max} characters`);
  return s;
}

const absent = (v: unknown) => v === undefined || v === null;

export function exprSyntax(): string {
  const fns = Object.entries(FUNCTIONS).map(([n, f]) => `${n}(${f.defs.join(", ")})`).join(", ");
  return [
    `Expression syntax: values ${PRICE_FIELDS.join(", ")}, ${DERIVED.join(", ")} (time is HHMM exchange time);`,
    `indicators ${INDICATORS.map((i) => `${i}(period)`).join(", ")} with whole-number periods 1 to ${MAX_PERIOD};`,
    `functions ${fns} (arguments optional, defaults shown);`,
    `crosses_above(a, b), crosses_below(a, b); comparisons > < >= <= ==; math + - * /; and, or, not; parentheses. No other names.`,
  ].join("\n");
}

const NUM_LIMIT = 1_000_000;

export function screenPrompt(): string {
  const fields = FIELDS.map((f) => `${f.key}: ${f.label}${f.unit ? ` (${f.unit})` : ""}; ops ${opsFor(f).join("|")}`).join("\n");
  return `You turn a stock screen request into JSON for a screener. Reply with only JSON, no prose:
{"rules":[{"kind":"<field>","op":"<op>","value":<number>,"value2":<number, only with between>,"values":[<sector names, only for sector>]}]}
All rules must match. At most ${MAX_RULES} rules. Percent fields take percent numbers (3 means 3%). Volume is in millions, market cap in billions. Large caps means market_cap above 10.
Fields:
${fields}
Sectors: ${SECTORS.join(", ")}
Patterns (values for pattern): ${PATTERN_CHOICES.map((c) => c.value).join(", ")}
Use only these fields, ops, sectors and patterns. If the request cannot be expressed, reply {"rules":[]}.`;
}

export function parseScreen(reply: string): Parsed<ScreenRule[]> {
  return attempt(() => {
    const root = obj(extractJson(reply), "The reply", ["rules"]);
    if (!Array.isArray(root.rules)) throw new Error("The reply has no rules list");
    if (!root.rules.length) throw new Error("The AI could not express that as screener rules");
    if (root.rules.length > MAX_RULES) throw new Error(`At most ${MAX_RULES} rules`);
    return root.rules.map((raw, i): ScreenRule => {
      const what = `Rule ${i + 1}`;
      const r = obj(raw, what, ["kind", "op", "value", "value2", "values"]);
      const def = typeof r.kind === "string" ? fieldOf(r.kind) : undefined;
      if (!def) throw new Error(`${what}: unknown field ${quote(r.kind)}`);
      if (typeof r.op !== "string" || !opsFor(def).includes(r.op as ScreenOp)) throw new Error(`${what}: ${def.label} cannot use ${quote(r.op)}`);
      const op = r.op as ScreenOp;
      let rule: ScreenRule;
      if (def.text) {
        if (!(absent(r.value) || r.value === 0) || !absent(r.value2)) throw new Error(`${what}: ${def.label} takes sector names, not numbers`);
        if (!Array.isArray(r.values) || !r.values.length) throw new Error(`${what}: ${def.label} needs a list of sectors`);
        const values = r.values.map((v) => {
          const s = typeof v === "string" ? def.options?.find((x) => x.value.toLowerCase() === v.trim().toLowerCase())?.value : undefined;
          if (!s) throw new Error(`${what}: unknown ${def.label.toLowerCase()} ${quote(v)}`);
          return s;
        });
        rule = { kind: def.key, op, value: 0, values: [...new Set(values)] };
      } else {
        if (!absent(r.values)) throw new Error(`${what}: ${def.label} takes numbers, not a list`);
        const value = num(r.value, `${what} value`, -NUM_LIMIT, NUM_LIMIT);
        if (op === "between") rule = { kind: def.key, op, value, value2: num(r.value2, `${what} second value`, -NUM_LIMIT, NUM_LIMIT) };
        else if (!absent(r.value2)) throw new Error(`${what}: only "between" takes a second value`);
        else rule = { kind: def.key, op, value };
      }
      if (!ruleValid(rule)) throw new Error(`${what}: ${ruleLabel(rule)} is not a valid rule`);
      return rule;
    });
  });
}

export const ALERT_KINDS = ["price", "day_percent", "armed_percent", "trail_percent", "trail_amount", "earnings_days", "dividend_days", "market_open", "market_close", "rel_volume", "news"] as const satisfies readonly AlertKind[];
export const MAX_AI_ALERTS = 5;
export const MAX_CONDITION = 200;
const LEVEL_MAX: Partial<Record<AlertKind, number>> = { day_percent: 100, armed_percent: 1000, trail_percent: 100, rel_volume: 1000 };

export type AiAlert =
  | { type: "quote"; symbol: string | null; kind: AlertKind; direction: "above" | "below"; level: number }
  | { type: "condition"; symbol: string | null; expr: string };

function symbolOf(v: unknown, what: string): string | null {
  if (absent(v) || v === "") return null;
  if (typeof v !== "string") throw new Error(`${what}: symbol must be text`);
  const s = v.trim().toUpperCase();
  if (!/^[A-Z0-9^][A-Z0-9.^=-]{0,14}$/.test(s)) throw new Error(`${what}: ${quote(v)} is not a ticker symbol`);
  return s;
}

export function alertPrompt(): string {
  return `You turn an alert request into JSON for a stock app. Reply with only JSON, no prose:
{"alerts":[<alert>, ...]}
An alert is either a quote alert {"symbol":"<ticker, omit for the current symbol>","kind":"<kind>","direction":"above"|"below","level":<number>}
or an indicator alert {"symbol":"<ticker, omit for the current symbol>","condition":"<expression>"}.
Kinds: ${ALERT_KINDS.join(", ")}.
price: level is a price, above fires at or above it. day_percent: % move today, above = up, below = down. armed_percent: % move since the alert was set. trail_percent / trail_amount: below = falls that much from the high, above = rises from the low. earnings_days / dividend_days: level is whole days (0-365), no direction. rel_volume: level is a multiple of normal volume. market_open, market_close, news: no level and no direction.
Use an indicator alert for RSI, moving averages and other studies, for example crosses_below(rsi(14), 30).
${exprSyntax()}
At most ${MAX_AI_ALERTS} alerts. If the request cannot be expressed, reply {"alerts":[]}.`;
}

export function parseAlerts(reply: string): Parsed<AiAlert[]> {
  return attempt(() => {
    const root = obj(extractJson(reply), "The reply", ["alerts"]);
    if (!Array.isArray(root.alerts)) throw new Error("The reply has no alerts list");
    if (!root.alerts.length) throw new Error("The AI could not express that as alerts");
    if (root.alerts.length > MAX_AI_ALERTS) throw new Error(`At most ${MAX_AI_ALERTS} alerts`);
    return root.alerts.map((raw, i): AiAlert => {
      const what = `Alert ${i + 1}`;
      if (raw && typeof raw === "object" && "condition" in raw) {
        const a = obj(raw, what, ["symbol", "condition"]);
        const expr = str(a.condition, `${what} condition`, MAX_CONDITION);
        const bad = expr ? check(expr) : "Enter a condition";
        if (bad) throw new Error(`${what} condition: ${bad}`);
        return { type: "condition", symbol: symbolOf(a.symbol, what), expr };
      }
      const a = obj(raw, what, ["symbol", "kind", "direction", "level"]);
      const kind = ALERT_KINDS.find((k) => k === a.kind);
      if (!kind) throw new Error(`${what}: unknown kind ${quote(a.kind)}`);
      const level = usesLevel(kind) ? num(a.level, `${what} level`, 0, LEVEL_MAX[kind] ?? 10_000_000) : 0;
      if (!usesLevel(kind) && !(absent(a.level) || a.level === 0)) throw new Error(`${what}: ${kind} takes no level`);
      const bad = kindLevelError(kind, level);
      if (bad) throw new Error(`${what}: ${bad}`);
      if (!(absent(a.direction) || a.direction === "above" || a.direction === "below")) throw new Error(`${what}: direction must be "above" or "below"`);
      return { type: "quote", symbol: symbolOf(a.symbol, what), kind, direction: a.direction === "below" ? "below" : "above", level };
    });
  });
}

export const MAX_EXPR = 500;
export const STRATEGY_SIDES = ["long", "short", "both"] as const;

export interface AiStrategy {
  entry: string;
  exit: string;
  entry_stop: string;
  side: (typeof STRATEGY_SIDES)[number];
  short_entry: string;
  short_exit: string;
  stop_pct: number | null;
  target_pct: number | null;
}

export function strategyPrompt(): string {
  return `You turn a trading strategy description into JSON rules for a backtester. Reply with only JSON, no prose:
{"entry":"<condition>","exit":"<condition or empty>","entry_stop":"<price expression or empty>","side":"${STRATEGY_SIDES.join('"|"')}","short_entry":"<condition, only with both>","short_exit":"<condition, only with both>","stop_pct":<number between 0 and 100 or null>,"target_pct":<number between 0 and 100 or null>}
Conditions are true/false expressions checked on each bar; signals fill at the next bar's open. entry_stop is an optional price, such as or_high(15), to buy through instead.
${exprSyntax()}
If the request cannot be expressed, reply {"entry":""}.`;
}

function expr(v: unknown, what: string, kind: "bool" | "num" = "bool"): string {
  const s = str(v, what, MAX_EXPR);
  const bad = s ? check(s, kind) : null;
  if (bad) throw new Error(`${what}: ${bad}`);
  return s;
}

function pct(v: unknown, what: string): number | null {
  if (absent(v)) return null;
  const n = num(v, what, 0, 100);
  if (n <= 0 || n >= 100) throw new Error(`${what} must be between 0 and 100%`);
  return n;
}

export function parseStrategy(reply: string): Parsed<AiStrategy> {
  return attempt(() => {
    const r = obj(extractJson(reply), "The reply", ["entry", "exit", "entry_stop", "side", "short_entry", "short_exit", "stop_pct", "target_pct"]);
    const entry = expr(r.entry, "Entry");
    if (!entry) throw new Error("The AI could not express that as strategy rules");
    const side = absent(r.side) ? "long" : STRATEGY_SIDES.find((s) => s === r.side);
    if (!side) throw new Error(`Unknown side ${quote(r.side)}`);
    const shortEntry = expr(r.short_entry, "Short entry");
    const shortExit = expr(r.short_exit, "Short exit");
    if (side !== "both" && (shortEntry || shortExit)) throw new Error('Short entry and exit need side "both"');
    if (side === "both" && !shortEntry) throw new Error('Side "both" needs a short entry');
    return {
      entry,
      exit: expr(r.exit, "Exit"),
      entry_stop: expr(r.entry_stop, "Entry stop price", "num"),
      side,
      short_entry: shortEntry,
      short_exit: shortExit,
      stop_pct: pct(r.stop_pct, "Stop-loss"),
      target_pct: pct(r.target_pct, "Take-profit"),
    };
  });
}

export interface WhyHeadline {
  title: string;
  publisher: string;
  published: number;
  link: string;
}

export interface WhyResult {
  summary: string;
  used: WhyHeadline[];
  model: string;
  at: number;
}

export const WHY_TTL = 300;
export const WHY_MAX_HEADLINES = 15;
export const MAX_SUMMARY = 1200;

export const WHY_SYSTEM = `You explain why a stock is moving today using only the numbered headlines given. Reply with only JSON, no prose:
{"summary":"<two or three plain-English sentences>","headlines":[<numbers of the headlines you relied on>]}
Do not invent facts or numbers. If the headlines do not explain the move, say so in the summary and return an empty list.`;

export function whyUser(symbol: string, changePct: number | null, heads: readonly WhyHeadline[]): string {
  const move = changePct == null || !Number.isFinite(changePct) ? "unknown" : `${changePct > 0 ? "+" : ""}${changePct.toFixed(2)}%`;
  const list = heads
    .slice(0, WHY_MAX_HEADLINES)
    .map((h, i) => `${i + 1}. [${h.publisher || "unknown source"}, ${new Date(h.published * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC] ${h.title}`)
    .join("\n");
  return `Stock: ${symbol}\nToday's move: ${move}\nHeadlines, newest first:\n${list}`;
}

export function parseWhy(reply: string, heads: readonly WhyHeadline[]): Parsed<{ summary: string; used: WhyHeadline[] }> {
  return attempt(() => {
    const r = obj(extractJson(reply), "The reply", ["summary", "headlines"]);
    const summary = str(r.summary, "The summary", MAX_SUMMARY);
    if (!summary) throw new Error("The AI reply had no summary");
    const shown = heads.slice(0, WHY_MAX_HEADLINES);
    if (!absent(r.headlines) && !Array.isArray(r.headlines)) throw new Error("The headline list must be a list of numbers");
    const nums = (r.headlines ?? []) as unknown[];
    const used = [...new Set(nums.map((n) => num(n, "A headline number", 1, shown.length)))].map((n) => {
      if (!Number.isInteger(n)) throw new Error(`Headline number ${n} is not a whole number`);
      return shown[n - 1];
    });
    return { summary, used };
  });
}

const whyCache = new Map<string, WhyResult>();

export function cachedWhy(symbol: string, now: number): WhyResult | null {
  const hit = whyCache.get(symbol);
  return hit && now - hit.at < WHY_TTL ? hit : null;
}

export function storeWhy(symbol: string, r: WhyResult): void {
  whyCache.set(symbol, r);
}
