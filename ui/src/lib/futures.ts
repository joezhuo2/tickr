import type { PositionSizing, Rules } from "./backtest/backtest";

export interface Spec {
  tick: number;
  point: number;
}

export interface Contract extends Spec {
  root: string;
  name: string;
}

const c = (root: string, name: string, tick: number, point: number): Contract => ({ root, name, tick, point });

export const CONTRACTS: readonly Contract[] = [
  c("ES", "E-mini S&P 500", 0.25, 50),
  c("MES", "Micro E-mini S&P 500", 0.25, 5),
  c("NQ", "E-mini Nasdaq-100", 0.25, 20),
  c("MNQ", "Micro E-mini Nasdaq-100", 0.25, 2),
  c("YM", "E-mini Dow", 1, 5),
  c("MYM", "Micro E-mini Dow", 1, 0.5),
  c("RTY", "E-mini Russell 2000", 0.1, 50),
  c("M2K", "Micro E-mini Russell 2000", 0.1, 5),
  c("NKD", "Nikkei 225 (USD)", 5, 5),
  c("CL", "Crude Oil", 0.01, 1000),
  c("MCL", "Micro Crude Oil", 0.01, 100),
  c("QM", "E-mini Crude Oil", 0.025, 500),
  c("NG", "Natural Gas", 0.001, 10_000),
  c("QG", "E-mini Natural Gas", 0.005, 2500),
  c("RB", "RBOB Gasoline", 0.0001, 42_000),
  c("HO", "Heating Oil", 0.0001, 42_000),
  c("GC", "Gold", 0.1, 100),
  c("MGC", "Micro Gold", 0.1, 10),
  c("SI", "Silver", 0.005, 5000),
  c("SIL", "Micro Silver", 0.005, 1000),
  c("HG", "Copper", 0.0005, 25_000),
  c("MHG", "Micro Copper", 0.0005, 2500),
  c("PL", "Platinum", 0.1, 50),
  c("PA", "Palladium", 0.5, 100),
  c("ZB", "30-Year T-Bond", 1 / 32, 1000),
  c("UB", "Ultra T-Bond", 1 / 32, 1000),
  c("ZN", "10-Year T-Note", 1 / 64, 1000),
  c("TN", "Ultra 10-Year T-Note", 1 / 64, 1000),
  c("ZF", "5-Year T-Note", 1 / 128, 1000),
  c("ZT", "2-Year T-Note", 1 / 256, 2000),
  c("6E", "Euro FX", 0.00005, 125_000),
  c("M6E", "Micro Euro FX", 0.0001, 12_500),
  c("6J", "Japanese Yen", 0.0000005, 12_500_000),
  c("6B", "British Pound", 0.0001, 62_500),
  c("6A", "Australian Dollar", 0.00005, 100_000),
  c("6C", "Canadian Dollar", 0.00005, 100_000),
  c("6S", "Swiss Franc", 0.00005, 125_000),
  c("ZC", "Corn (cents)", 0.25, 50),
  c("ZS", "Soybeans (cents)", 0.25, 50),
  c("ZW", "Wheat (cents)", 0.25, 50),
  c("ZL", "Soybean Oil (cents)", 0.01, 600),
  c("ZM", "Soybean Meal", 0.1, 100),
  c("LE", "Live Cattle (cents)", 0.025, 400),
  c("HE", "Lean Hogs (cents)", 0.025, 400),
  c("BTC", "Bitcoin", 5, 5),
  c("MBT", "Micro Bitcoin", 5, 0.1),
  c("ETH", "Ether", 0.5, 50),
  c("MET", "Micro Ether", 0.5, 0.1),
  c("VX", "VIX", 0.05, 1000),
];

const BY_LENGTH = [...CONTRACTS].sort((a, b) => b.root.length - a.root.length);
const CONTRACT_TAIL = /^(?:[FGHJKMNQUVXZ]\d{1,4})?(?:[^A-Z].*)?$/;

export function contractFor(symbol: string | null | undefined): Contract | null {
  let s = (symbol ?? "").trim().toUpperCase();
  if (s.startsWith("CSV:")) s = s.slice(4).trim();
  const yahoo = /^([A-Z0-9]{1,6})=F$/.exec(s);
  if (yahoo) return CONTRACTS.find((k) => k.root === yahoo[1]) ?? null;
  return BY_LENGTH.find((k) => s.startsWith(k.root) && CONTRACT_TAIL.test(s.slice(k.root.length))) ?? null;
}

const clean = (v: number) => Number(v.toFixed(10));

export const tickValue = (s: Spec): number => clean(s.tick * s.point);
export const ticksToPrice = (s: Spec, ticks: number): number => clean(ticks * s.tick);
export const priceToTicks = (s: Spec, move: number): number => Math.round(clean(move / s.tick));
export const roundToTick = (s: Spec, price: number): number => clean(Math.round(clean(price / s.tick)) * s.tick);
export const contractPnl = (s: Spec, entry: number, exit: number, contracts: number, dir: 1 | -1 = 1): number => (exit - entry) * dir * s.point * contracts;

export interface FuturesSetup {
  on: boolean | null;
  tick: number | null;
  point: number | null;
  stop_ticks: number | null;
  target_ticks: number | null;
  sizing: "contracts" | "risk";
  size: number;
}

export const DEFAULT_SETUP: FuturesSetup = { on: null, tick: null, point: null, stop_ticks: null, target_ticks: null, sizing: "contracts", size: 1 };

const pos = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export function readSetup(v: unknown): FuturesSetup {
  if (!v || typeof v !== "object") return { ...DEFAULT_SETUP };
  const o = v as Record<string, unknown>;
  return {
    on: typeof o.on === "boolean" ? o.on : null,
    tick: pos(o.tick),
    point: pos(o.point),
    stop_ticks: pos(o.stop_ticks),
    target_ticks: pos(o.target_ticks),
    sizing: o.sizing === "risk" ? "risk" : "contracts",
    size: pos(o.size) ?? 1,
  };
}

// Bare roots like MET or HE are also stock tickers, so only Yahoo futures and CSV imports switch futures on by themselves.
export const autoContract = (symbol: string | null | undefined): Contract | null => (/=F\s*$|^\s*CSV:/i.test(symbol ?? "") ? contractFor(symbol) : null);

export const isFutures = (symbol: string | null | undefined): boolean => /=F\s*$/i.test(symbol ?? "") || !!autoContract(symbol);

export const futuresOn = (setup: FuturesSetup, symbol: string): boolean => setup.on ?? !!autoContract(symbol);

export function specFor(setup: FuturesSetup, symbol: string): Spec | null {
  if (!futuresOn(setup, symbol)) return null;
  const found = contractFor(symbol);
  const tick = pos(setup.tick) ?? found?.tick;
  const point = pos(setup.point) ?? found?.point;
  return tick && point ? { tick, point } : null;
}

export function setupError(setup: FuturesSetup, symbol: string): string | null {
  if (!futuresOn(setup, symbol)) return null;
  if (!specFor(setup, symbol)) return "Enter the contract's tick size and point value";
  const ticks = (v: number | null) => v == null || (Number.isFinite(v) && v > 0);
  if (!ticks(setup.stop_ticks) || !ticks(setup.target_ticks)) return "Stop and target ticks must be positive";
  if (!(setup.size > 0)) return "Position size must be a positive number";
  if (setup.sizing === "contracts" && !Number.isInteger(setup.size)) return "Contracts must be a whole number";
  if (setup.sizing === "risk" && setup.size > 100) return "Risk per trade must be at most 100%";
  if (setup.sizing === "risk" && setup.stop_ticks == null) return "Risk sizing needs a stop in ticks";
  return null;
}

export function futuresRules(setup: FuturesSetup, symbol: string): Partial<Rules> {
  const contract = specFor(setup, symbol);
  if (!contract) return {};
  const sizing: PositionSizing = { mode: setup.sizing, value: setup.size };
  return { contract, stop_ticks: setup.stop_ticks, target_ticks: setup.target_ticks, stop_pct: null, target_pct: null, sizing };
}
