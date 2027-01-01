import { MIN_BARS, flipCandles, gapZone } from "./chartPatterns";
import type { ChartPatternKind } from "./patternInfo";
import type { Candle } from "../types";

export const MIN_TESTS = 20;
export const GAP_RATE_HELP =
  "A gap is tested when price comes back into it. It held if a candle then closed at least the gap's own height back out the side price came from, and failed if one closed out the far side first. A coin flip is about 50%. Past gaps on this chart's symbol and interval, both directions together; the newest candle and undecided gaps are left out.";

export interface GapVerdict { kind: ChartPatternKind; formed: number; at: number; held: boolean }
export interface GapRate { label: string; held: number; tested: number }

function judge(cs: readonly Candle[], from: number, near: number, far: number): { i: number; held: boolean } | null {
  const support = near > far;
  let tested = false;
  for (let i = from; i < cs.length; i++) {
    const c = cs[i];
    tested ||= support ? c.l < near : c.h > near;
    if (!tested) continue;
    if (support ? c.c < far : c.c > far) return { i, held: false };
    if (support ? c.c >= 2 * near - far : c.c <= 2 * near - far) return { i, held: true };
  }
  return null;
}

export function gapVerdicts(candles: readonly Candle[]): GapVerdict[] {
  const out: GapVerdict[] = [];
  const scan = (cs: readonly Candle[], gap: ChartPatternKind, inverse: ChartPatternKind) => {
    let sum = 0;
    cs.forEach((c, i) => {
      sum += c.h - c.l;
      const zone = i + 1 >= MIN_BARS && sum > 0 ? gapZone(cs, i, sum / (i + 1)) : null;
      if (!zone) return;
      const { lo, hi } = zone;
      const add = (kind: ChartPatternKind, v: ReturnType<typeof judge>) => v && out.push({ kind, formed: c.t, at: cs[v.i].t, held: v.held });
      add(gap, judge(cs, i + 1, hi, lo));
      const flip = cs.findIndex((d, j) => j > i && d.c < lo);
      if (flip >= 0) add(inverse, judge(cs, flip + 1, lo, hi));
    });
  };
  scan(candles, "bullish_fvg", "bearish_ifvg");
  scan(flipCandles(candles), "bearish_fvg", "bullish_ifvg");
  return out.sort((a, b) => a.at - b.at || a.formed - b.formed);
}

export function gapRatesFor(candles: readonly Candle[], kinds: readonly ChartPatternKind[]): GapRate[] {
  const groups = [
    { label: "Fair value gaps", of: ["bullish_fvg", "bearish_fvg"] as ChartPatternKind[] },
    { label: "Inverse gaps", of: ["bullish_ifvg", "bearish_ifvg"] as ChartPatternKind[] },
  ].filter((g) => g.of.some((k) => kinds.includes(k)));
  if (!groups.length) return [];
  const verdicts = gapVerdicts(candles.slice(0, -1));
  return groups.map(({ label, of }) => {
    const mine = verdicts.filter((v) => of.includes(v.kind));
    return { label, held: mine.filter((v) => v.held).length, tested: mine.length };
  });
}

export function gapRateText({ held, tested }: GapRate): string {
  if (tested < MIN_TESTS) return `too few gaps to judge (${tested} tested, needs ${MIN_TESTS})`;
  const pct = Math.round((held / tested) * 100);
  return `held ${pct}%, failed ${100 - pct}% of ${tested} tested`;
}
