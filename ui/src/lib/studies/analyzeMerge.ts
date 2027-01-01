import type { StudyId } from "./studies";
import { MAX_EXTRAS, cleanSettings, nextKey, studyInstances, type SettingGroup, type StudySettings } from "./studySettings";
import type { IndicatorConfig } from "../types";

export function hasAnalyzeLines(c: IndicatorConfig): boolean {
  return [...c.sma, ...c.ema].some((l) => l.visible) || c.rsi.visible || c.macd.visible;
}

/** Moves the Analyze moving averages, RSI and MACD that are on into the studies, and turns them off in the config. */
export function mergeAnalyze(c: IndicatorConfig, on: Record<StudyId, boolean>, s: StudySettings): { config: IndicatorConfig; on: Record<StudyId, boolean>; settings: StudySettings } {
  const next = { ...on };
  const settings = cleanSettings(JSON.parse(JSON.stringify(s)));
  const add = (group: SettingGroup, params: Record<string, number>) => {
    const same = studyInstances(next, settings).some((x) => x.study === group && !x.input && x.tf === "chart" && Object.entries(params).every(([k, v]) => x.params[k] === v));
    if (same) return;
    if (!next[group]) {
      next[group] = true;
      Object.assign(settings[group], params);
      delete settings.inputs[group];
      delete settings.timeframes[group];
    } else if (settings.extras.length < MAX_EXTRAS) settings.extras.push({ key: nextKey(group, settings), study: group, params, tf: "chart" });
  };
  for (const l of c.sma) if (l.visible) add("sma", { length: l.length, source: 0 });
  for (const l of c.ema) if (l.visible) add("ema", { length: l.length, source: 0 });
  if (c.rsi.visible) add("rsi_study", { length: c.rsi.length, source: 0 });
  if (c.macd.visible) add("macd_study", { fast: c.macd.fast, slow: c.macd.slow, signal: c.macd.signal, source: 0 });
  const off = <T extends { visible: boolean }>(l: T): T => ({ ...l, visible: false });
  return { config: { ...c, sma: c.sma.map(off), ema: c.ema.map(off), rsi: off(c.rsi), macd: off(c.macd) }, on: next, settings: cleanSettings(settings) };
}
