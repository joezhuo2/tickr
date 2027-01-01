export interface TourStep {
  id: string;
  selector: string | null;
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  { id: "tray", selector: null, title: "Welcome to tickr", body: "tickr lives in your tray or menu bar. Use the global hotkey to show or hide this window from anywhere; you can change it in Settings > Hotkeys." },
  { id: "search", selector: "nav.rail button[aria-label=\"Search and commands\"]", title: "Search and commands", body: "Click the magnifier in the rail's Tools section or press Ctrl/Cmd+K or S to find a symbol or run a command such as \"nvda 1y\", \"alert nvda >= 170\" or \"tour\"." },
  { id: "chart", selector: "select[aria-label=\"Chart type\"]", title: "Chart types and drawings", body: "Switch between line, candles and other chart types here. The bar on the left of the chart holds the drawing tools, indicators, compare and image export." },
  { id: "panels", selector: "nav.rail", title: "Panels and tools", body: "The rail on the right groups Symbol research, Market and Tools. Research opens in the right dock, tools such as Paper and Backtest open in a drawer under the chart, and Alerts opens from the bell next to Settings at the bottom left. Date ranges sit above the chart, next to the interval and chart type." },
  { id: "star", selector: ".title .star", title: "Watchlist", body: "The star adds this symbol to the watchlist on the right; hide or show it with the star in the rail." },
  { id: "settings", selector: "button.gear", title: "Settings", body: "Themes, keybinds, data sources, backup and the Show tour action live in Settings." },
];

export function availableSteps(steps: readonly TourStep[], has: (selector: string) => boolean): TourStep[] {
  return steps.filter((s) => s.selector === null || has(s.selector));
}

export function move(index: number, delta: number, count: number): number {
  return Math.min(count - 1, Math.max(0, index + delta));
}
