export type RefreshView = "chart" | "technicals" | "analysts" | "earnings" | "stats" | "options" | "ownership" | "market" | "events" | "news" | "watchlist" | "paper" | "backtest" | "dashboard" | "portfolio" | "order_book";

export const REFRESH_LABELS: Record<RefreshView, string> = {
  chart: "Chart",
  technicals: "Technicals",
  analysts: "Analysts",
  earnings: "Earnings",
  stats: "Stats",
  options: "Options",
  ownership: "Ownership",
  market: "Market",
  events: "Events",
  news: "News",
  watchlist: "Watchlist",
  paper: "Paper trading",
  backtest: "Strategy backtest",
  dashboard: "Strategy dashboard",
  portfolio: "Portfolio",
  order_book: "Order book",
};

export function refreshOutcome(view: RefreshView, error?: string | null): { text: string; error: boolean } {
  const label = REFRESH_LABELS[view];
  return error ? { text: `Could not refresh ${label}: ${error}`, error: true } : { text: `${label} refreshed`, error: false };
}
