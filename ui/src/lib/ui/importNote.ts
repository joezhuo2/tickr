const KEY = "tickr-import-note";
const SHOWN = 5;

const NAMES: Record<string, string> = {
  ai_news: "AI settings",
  alert_center: "alert history",
  alerts: "price alerts",
  auto_update: "automatic updates",
  dots: "chart event markers",
  event_filter: "calendar filter",
  groups: "watchlist groups",
  hotkey: "the show/hide hotkey",
  keybinds: "keyboard shortcuts",
  palette: "color palette",
  paper: "paper accounts",
  quiet: "quiet hours",
  quote_hotkey: "the quick quote hotkey",
  screens: "saved screens",
  sec_email: "SEC contact email",
  stream_ms: "streaming speed",
  watch_meta: "watchlist flags and notes",
};

export function skippedNote(skipped: readonly string[] | null | undefined): string {
  if (!skipped?.length) return "";
  const names = skipped.map((k) => NAMES[k] ?? k.replaceAll("_", " "));
  const listed = names.length > SHOWN ? [...names.slice(0, SHOWN), `${names.length - SHOWN} more`] : names;
  const text = listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}` : listed[0];
  return `Backup imported, but part of it could not be used: ${text}. Check these in tickr.`;
}

export function keepImportNote(text: string) {
  try { if (text) sessionStorage.setItem(KEY, text); } catch { /* storage unavailable */ }
}

function take(): string {
  try {
    const text = sessionStorage.getItem(KEY) ?? "";
    sessionStorage.removeItem(KEY);
    return text;
  } catch { return ""; }
}

export const importNote = take();
