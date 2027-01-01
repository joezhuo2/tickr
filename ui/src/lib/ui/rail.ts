import type { Action } from "./keybinds";

export type RailId =
  | "technicals"
  | "indicators"
  | "analysts"
  | "earnings"
  | "stats"
  | "ownership"
  | "options"
  | "order_book"
  | "news"
  | "market"
  | "events"
  | "screener"
  | "watchlist"
  | "portfolio"
  | "paper"
  | "backtest"
  | "dashboard"
  | "replay"
  | "practice"
  | "search";

export type RailItem = { id: RailId; label: string; title: string; key: Action | null; icon: string };

export const RAIL_GROUPS: { label: string; items: RailItem[] }[] = [
  {
    label: "Symbol",
    items: [
      { id: "technicals", label: "Technicals", title: "Technicals", key: "technicals", icon: '<path d="M3 20h18M4 16l4-6 4 3 4-7 4 4" />' },
      { id: "indicators", label: "Indicators", title: "Indicators", key: "indicators", icon: '<path d="M7 20c2 0 2.5-1.5 3-4l1.6-8.5C12 5 13 4 15 4M7 11h7M14 13l6 6M20 13l-6 6" />' },
      { id: "analysts", label: "Analysts", title: "Analysts", key: "analysts", icon: '<circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /><path d="M12 12l8-8" />' },
      { id: "earnings", label: "Earnings", title: "Earnings", key: "earnings", icon: '<circle cx="12" cy="12" r="9" /><path d="M15 9.5c0-1.4-1.3-2.5-3-2.5s-3 1-3 2.3c0 3 6 1.7 6 4.7 0 1.4-1.3 2.5-3 2.5s-3-1.1-3-2.5M12 5.5v13" />' },
      { id: "stats", label: "Stats", title: "Stats and financials", key: "stats", icon: '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />' },
      { id: "ownership", label: "Ownership", title: "Ownership", key: "ownership", icon: '<circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M16.5 14.2c2.6.5 4.5 2.9 4.5 5.8" />' },
      { id: "options", label: "Options", title: "Options", key: "options", icon: '<rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M3 14.5h18M12 5v14" />' },
      { id: "order_book", label: "Order book", title: "Order book", key: "order_book", icon: '<path d="M4 6h10M4 10h6M14 14h6M10 18h10" /><path d="M3 12h18" stroke-dasharray="2 2" />' },
      { id: "news", label: "News", title: "News", key: "news", icon: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z" /><path d="M17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5M8 17h3" />' },
    ],
  },
  {
    label: "Market",
    items: [
      { id: "market", label: "Market", title: "Market", key: "market", icon: '<circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" />' },
      { id: "events", label: "Events", title: "Events", key: "events", icon: '<rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />' },
      { id: "screener", label: "Screener", title: "Screener", key: "screener", icon: '<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z" />' },
      { id: "watchlist", label: "Watchlist", title: "Watchlist", key: "toggle_watchlist", icon: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />' },
      { id: "portfolio", label: "Portfolio", title: "Portfolio", key: "portfolio", icon: '<rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18" />' },
    ],
  },
  {
    label: "Tools",
    items: [
      { id: "search", label: "Search and commands", title: "Search and commands", key: "search", icon: '<circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" />' },
      { id: "paper", label: "Paper", title: "Simulated paper trading", key: "paper", icon: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" />' },
      { id: "backtest", label: "Backtest", title: "Backtest a rule-based strategy", key: "backtest", icon: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />' },
      { id: "dashboard", label: "Strategy dashboard", title: "Strategy dashboard", key: "dashboard", icon: '<rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><path d="M3 18l3-3 2 2 3-4" />' },
      { id: "replay", label: "Replay", title: "Bar replay", key: "chart_replay", icon: '<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4" /><path d="M10 9l5 3-5 3z" />' },
      { id: "practice", label: "Practice", title: "Practice on a random historical setup", key: "practice", icon: '<path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v6" />' },
    ],
  },
];

export function railMove(enabled: boolean[], from: number, key: string): number | null {
  const n = enabled.length;
  const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  const scan = (start: number, dir: number) => {
    for (let k = 0, i = start; k < n; k++, i = (i + dir + n) % n) if (enabled[i]) return i;
    return null;
  };
  if (key === "Home") return scan(0, 1);
  if (key === "End") return scan(n - 1, -1);
  if (!step || !n) return null;
  return scan((from + step + n) % n, step);
}

export function railKey(e: KeyboardEvent & { currentTarget: HTMLElement }) {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".rail-group button:not([tabindex='-1'])")];
  const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (from < 0) return;
  const next = railMove(buttons.map((b) => !b.disabled), from, e.key);
  if (next == null) return;
  e.preventDefault();
  e.stopPropagation();
  buttons[next].focus();
}
