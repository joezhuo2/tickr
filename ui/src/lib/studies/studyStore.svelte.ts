import { STUDIES, type StudyId } from "./studies";
import { CHAINABLE, cleanSettings, instanceLabel, nextKey, studyInstances, type SettingGroup, type StudySettings } from "./studySettings";

const KEY = "tickr.studies";
const SETTINGS_KEY = "tickr.studySettings";

function load(): Record<StudyId, boolean> {
  let saved: Record<string, unknown> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { /* storage unavailable */ }
  return Object.fromEntries(STUDIES.map((s) => [s.id, saved[s.id] === true])) as Record<StudyId, boolean>;
}

function loadSettings(): StudySettings {
  try { return cleanSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null")); } catch { return cleanSettings(null); }
}

export const studies = $state(load());
export const studySettings = $state(loadSettings());

addEventListener("storage", (e) => {
  if (e.key === SETTINGS_KEY) Object.assign(studySettings, loadSettings());
});

export function toggleStudy(id: StudyId, on: boolean) {
  studies[id] = on;
  try { localStorage.setItem(KEY, JSON.stringify({ ...load(), [id]: on })); } catch { /* storage unavailable */ }
}

export function changeSettings(edit: (s: StudySettings) => void) {
  const next = cleanSettings($state.snapshot(studySettings));
  edit(next);
  Object.assign(studySettings, cleanSettings(next));
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(studySettings)); } catch { /* storage unavailable */ }
}

export function setStudies(on: Record<StudyId, boolean>, settings: StudySettings) {
  Object.assign(studies, on);
  Object.assign(studySettings, cleanSettings(settings));
  try {
    localStorage.setItem(KEY, JSON.stringify(studies));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(studySettings));
  } catch { /* storage unavailable */ }
}

export function addInstance(study: SettingGroup) {
  if (!studies[study]) toggleStudy(study, true);
  else changeSettings((s) => s.extras.push({ key: nextKey(study, s), study, params: {}, tf: "chart" }));
}

export function removeInstance(key: string) {
  if (key in studies) toggleStudy(key as StudyId, false);
  else changeSettings((s) => (s.extras = s.extras.filter((x) => x.key !== key)));
}

export function setSource(group: SettingGroup, key: string, value: string) {
  const input = value.startsWith("study:") ? value.slice(6) : undefined;
  changeSettings((s) => {
    const extra = s.extras.find((x) => x.key === key);
    const params = (extra ? extra.params : s[group]) as Record<string, number>;
    if (!input) params.source = Number(value);
    if (extra) extra.input = input;
    else if (input) s.inputs[group] = input;
    else delete s.inputs[group];
  });
}

export function chainTargets(group: SettingGroup, key: string): { value: string; label: string }[] {
  if (!CHAINABLE.includes(group)) return [];
  return studyInstances(studies, studySettings).filter((x) => x.key !== key && !x.input).map((x) => ({ value: `study:${x.key}`, label: instanceLabel(x.key) }));
}
