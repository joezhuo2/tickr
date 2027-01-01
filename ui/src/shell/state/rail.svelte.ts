import { indicatorsPanel, openIndicators } from "../../lib/studies/indicatorStore.svelte";
import { keyLabel, keyTip } from "../../lib/ui/keybinds";
import { RAIL_GROUPS, type RailId } from "../../lib/ui/rail";
import type { Workspace } from "./workspace.svelte";

export function createRail(app: Workspace) {
  const RAIL_PICK: Record<RailId, () => void> = {
    technicals: () => app.panels.flip("technicals"),
    indicators: () => openIndicators(),
    analysts: () => app.panels.flip("analysts"),
    earnings: () => app.panels.flip("earnings"),
    stats: app.panels.toggleStats,
    ownership: () => app.panels.flip("ownership"),
    options: app.panels.toggleOptions,
    order_book: () => app.panels.flip("order_book"),
    news: app.panels.toggleNews,
    market: app.panels.toggleMarket,
    events: app.panels.toggleEvents,
    screener: () => (app.panels.view === "watchlist" ? app.panels.flip("watchlist") : void app.panels.open("screener")),
    watchlist: app.sides.toggleWatchRail,
    portfolio: () => app.panels.flip("portfolio"),
    paper: () => app.panels.flip("paper"),
    backtest: () => (app.backtest.open = !app.backtest.open),
    dashboard: () => app.panels.flip("dashboard"),
    replay: app.replay.toggle,
    practice: app.practice.toggle,
    search: () => (app.panels.searchOpen = true),
  };

  function railOn(id: RailId): boolean {
    if (id === "screener") return app.panels.view === "watchlist";
    if (id === "watchlist") return app.sides.shown.watch;
    if (id === "replay") return !!app.replay.state && !app.practice.exercise;
    if (id === "practice") return !!app.practice.exercise || app.practice.open;
    if (id === "backtest") return app.backtest.open;
    if (id === "search") return app.panels.searchOpen;
    if (id === "indicators") return indicatorsPanel.open;
    return app.panels.view === id;
  }

  function railDisabled(id: RailId): boolean {
    if (id === "technicals" || id === "practice") return false;
    if (id === "search" || id === "indicators") return !!app.practice.exercise;
    if (id === "paper" || id === "watchlist") return !!app.practice.exercise;
    if (id === "replay") return !!app.practice.exercise || (!app.replay.state && !app.replay.canStart);
    if (id === "screener") return !!app.replay.state || !!app.practice.exercise;
    return !!app.replay.state;
  }

  function railTitle(id: RailId, title: string, key: string): string {
    if (id === "replay") return app.practice.exercise ? "Exit practice first" : app.replay.state ? `Exit bar replay (${keyLabel(app.settings.keybinds.chart_replay)} or Esc)` : app.replay.canStart ? keyTip(title, key) : "Bar replay needs more candles";
    if (id === "practice" && app.practice.exercise) return `Exit practice (${keyLabel(app.settings.keybinds.practice)} or Esc)`;
    if (id === "watchlist") return keyTip(app.sides.shown.watch ? "Hide watchlist" : "Show watchlist", key);
    if (id === "search") return `${title} (${key ? `${keyLabel(key)} or ` : ""}${navigator.platform.startsWith("Mac") ? "Cmd" : "Ctrl"}+K)`;
    return keyTip(title, key);
  }

  const railGroups = $derived(
    RAIL_GROUPS.map((g) => ({
      label: g.label,
      items: g.items.map((it) => ({ ...it, on: railOn(it.id), disabled: railDisabled(it.id), title: railTitle(it.id, it.title, it.key ? app.settings.keybinds[it.key] : "") })),
    })),
  );

  return {
    pick: RAIL_PICK,
    get groups() { return railGroups; },
  };
}
