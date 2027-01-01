import { exprSyntax, extractJson, parseStrategy, STRATEGY_SIDES, type AiStrategy, type Parsed } from "../aiAssist";
import { parameters, sizingError, withParam, type Param, type PositionSizing } from "./backtest";

export const MAX_USER = 6_000;
export const MAX_MESSAGE = 1_000;
export const MAX_MESSAGES = 20;
export const SIZING_MODES = ["percent", "cash", "qty"] as const;

export interface StrategyCard extends AiStrategy {
  name: string;
  instrument: string;
  sizing: PositionSizing & { mode: (typeof SIZING_MODES)[number] };
  rationale: string;
}

export type ChatMsg = { role: "user"; text: string } | { role: "assistant"; text: string; card: StrategyCard | null; error?: string; thinking?: string };

export function strategistPrompt(): string {
  return `You are a trading strategy assistant in a backtester. Talk with the user and turn their plain-English ideas into strategy cards. Reply with only JSON, no prose outside it:
{"reply":"<short plain text, optional>","card":<card or null>}
A card is {"name":"<short name>","instrument":"<ticker, omit for the chart symbol>","side":"${STRATEGY_SIDES.join('"|"')}","entry":"<condition>","exit":"<condition or empty>","entry_stop":"<price expression or empty>","short_entry":"<condition, only with both>","short_exit":"<condition, only with both>","stop_pct":<number between 0 and 100 or null>,"target_pct":<number between 0 and 100 or null>,"sizing":{"mode":"${SIZING_MODES.join('"|"')}","value":<positive number>},"rationale":"<one sentence>"}
sizing: percent = % of equity (at most 100), cash = cash per trade, qty = shares per trade. Default {"mode":"percent","value":100}.
Conditions are true/false expressions checked on each bar; signals fill at the next bar's open. entry_stop is an optional price, such as or_high(15), to buy through instead.
${exprSyntax()}
When the user asks a question, or the idea is unclear, reply with text and "card":null. When the user asks to change a card, send the whole updated card. If your previous card was rejected, fix the error.`;
}

function turn(m: ChatMsg): string {
  if (m.role === "user") return `User: ${m.text}`;
  const card = m.card ? ` Card: ${JSON.stringify(m.card)}` : "";
  const err = m.error ? ` (Your reply was rejected: ${m.error})` : "";
  return `Assistant: ${m.text}${card}${err}`;
}

export function strategistUser(history: readonly ChatMsg[], message: string, chart: { symbol?: string; interval?: string }, saved = ""): string {
  const head = [`Chart symbol: ${chart.symbol || "unknown"}`, chart.interval ? `Chart interval: ${chart.interval}` : "", saved].filter(Boolean).join("\n");
  const last = `User: ${message.trim().slice(0, MAX_MESSAGE)}`;
  const turns = history.map(turn);
  const build = (t: string[]) => (t.length ? `${head}\nConversation so far:\n${t.join("\n")}\n${last}` : `${head}\n${last}`);
  let start = 0;
  while (start < turns.length && build(turns.slice(start)).length > MAX_USER) start++;
  return build(turns.slice(start)).slice(0, MAX_USER);
}

export function readMessages(v: unknown): ChatMsg[] {
  if (!Array.isArray(v)) return [];
  return capMessages(v.flatMap((m): ChatMsg[] => {
    if (!isObj(m) || typeof m.text !== "string") return [];
    if (m.role === "user") return [{ role: "user", text: m.text }];
    if (m.role !== "assistant") return [];
    const parsed = isObj(m.card) ? parseStrategist(JSON.stringify({ card: m.card }), "") : null;
    return [{ role: "assistant", text: m.text, card: parsed?.ok ? parsed.value.card : null, ...(typeof m.error === "string" ? { error: m.error } : {}), ...(typeof m.thinking === "string" ? { thinking: m.thinking } : {}) }];
  }));
}

export function capMessages(list: readonly ChatMsg[]): ChatMsg[] {
  return list.slice(-MAX_MESSAGES);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const RULE_KEYS = ["entry", "exit", "entry_stop", "side", "short_entry", "short_exit", "stop_pct", "target_pct"];
const CARD_KEYS = [...RULE_KEYS, "name", "instrument", "sizing", "rationale"];

function card(raw: Record<string, unknown>, chartSymbol: string): StrategyCard {
  const extra = Object.keys(raw).filter((k) => !CARD_KEYS.includes(k));
  if (extra.length) throw new Error(`The card has unknown field${extra.length > 1 ? "s" : ""} ${extra.join(", ")}`);
  const rules = parseStrategy(JSON.stringify(Object.fromEntries(RULE_KEYS.map((k) => [k, raw[k]]))));
  if (!rules.ok) throw new Error(rules.error);
  const inst = raw.instrument == null || raw.instrument === "" ? chartSymbol : typeof raw.instrument === "string" ? raw.instrument.trim().toUpperCase() : null;
  if (inst == null || (inst && !/^[A-Z0-9^][A-Z0-9.^=-]{0,14}$/.test(inst))) throw new Error(`${JSON.stringify(raw.instrument)} is not a ticker symbol`);
  let sizing: StrategyCard["sizing"] = { mode: "percent", value: 100 };
  if (raw.sizing != null) {
    const s = raw.sizing;
    const mode = isObj(s) ? SIZING_MODES.find((m) => m === s.mode) : undefined;
    if (!isObj(s) || !mode || typeof s.value !== "number") throw new Error(`Sizing must be {"mode":"${SIZING_MODES.join('"|"')}","value":<number>}`);
    sizing = { mode, value: s.value };
    const bad = sizingError(sizing);
    if (bad) throw new Error(bad);
  }
  return { ...rules.value, name: text(raw.name, 80) || "AI strategy", instrument: inst, sizing, rationale: text(raw.rationale, 300) };
}

export function parseStrategist(reply: string, chartSymbol: string): Parsed<{ text: string; card: StrategyCard | null }> {
  try {
    const root = extractJson(reply);
    if (!isObj(root)) throw new Error("The reply must be a JSON object");
    const t = text(root.reply, 2_000);
    const c = isObj(root.card) ? card(root.card, chartSymbol) : null;
    if (root.card != null && !c) throw new Error("The card must be a JSON object");
    if (!t && !c) throw new Error("The reply had no text and no card");
    return { ok: true, value: { text: t, card: c } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export function cardParams(c: StrategyCard): Param[] {
  return parameters(c).filter((p) => p.id.includes(":"));
}

export function withCardParam(c: StrategyCard, id: string, value: number): StrategyCard {
  return { ...c, ...withParam(c, id, value) } as StrategyCard;
}

export function riskReward(c: Pick<StrategyCard, "stop_pct" | "target_pct">): string {
  const { stop_pct: s, target_pct: t } = c;
  if (s == null || t == null || !(s > 0) || !(t > 0)) return "–";
  return `1 : ${Number((t / s).toFixed(2))}`;
}

export function sizeText(s: StrategyCard["sizing"]): string {
  return s.mode === "percent" ? `${s.value}% of equity` : s.mode === "cash" ? `${s.value} per trade` : `${s.value} shares per trade`;
}
