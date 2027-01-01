import { invoke } from "@tauri-apps/api/core";
import { needsLive } from "../../lib/chart/csvSymbol";
import type { Group, PriceAlert, SavedScreen, ScreenRule, WatchlistColumns, WatchlistSort, WatchlistView } from "../../lib/types";
import { DEFAULT_WATCHLIST_COLUMNS, DEFAULT_WATCHLIST_SORT } from "../../lib/watchlist/watchlistSort";
import type { Workspace } from "./workspace.svelte";

export function createWatch(app: Workspace) {
  let watchlist = $state<string[]>([]);
  let groups = $state<Group[]>([]);
  let watchlistSort = $state<WatchlistSort>(DEFAULT_WATCHLIST_SORT);
  let watchlistLayout = $state<WatchlistView>("cards");
  let watchlistColumns = $state<WatchlistColumns>(DEFAULT_WATCHLIST_COLUMNS);
  let screens = $state<SavedScreen[]>([]);
  let screenColumns = $state<string[]>([]);
  let groupTab = $state<string | null>(null);
  let alerts = $state<PriceAlert[]>([]);

  async function saveWatchlist(next: string[]) {
    watchlist = next;
    watchlist = await invoke<string[]>("set_watchlist", { symbols: next }).catch(() => next);
    groups = groups.map((g) => ({ ...g, symbols: g.symbols.filter((s) => watchlist.includes(s)) }));
  }

  async function saveGroups(next: Group[]) {
    groups = next;
    groups = await invoke<Group[]>("set_groups", { groups: next }).catch(() => next);
  }

  function saveSort(next: WatchlistSort) {
    watchlistSort = next;
    invoke("set_watchlist_sort", { sort: next }).catch(console.warn);
  }

  function saveWatchlistLayout(next: WatchlistView) {
    watchlistLayout = next;
    invoke("set_watchlist_view", { view: next }).catch(console.warn);
  }

  function saveWatchlistColumns(next: WatchlistColumns) {
    watchlistColumns = next;
    invoke("set_watchlist_columns", { columns: next }).catch(console.warn);
  }

  function saveScreenColumns(next: string[]) {
    screenColumns = next;
    invoke("set_screen_columns", { columns: next }).catch(console.warn);
  }

  async function saveScreen(name: string, rules: ScreenRule[]): Promise<string | undefined> {
    try {
      screens = await invoke<SavedScreen[]>("save_screen", { name, rules });
    } catch (e) {
      return String(e);
    }
  }

  async function deleteScreen(name: string) {
    screens = await invoke<SavedScreen[]>("delete_screen", { name }).catch(() => screens);
  }

  function toggleStar() {
    toggleWatched(app.nav.symbol);
  }

  function toggleWatched(next: string) {
    if (needsLive(next, "") && !watchlist.includes(next)) return;
    saveWatchlist(watchlist.includes(next) ? watchlist.filter((s) => s !== next) : [...watchlist, next]);
  }

  function watchSnapshot() {
    const saved = { watchlist: [...watchlist], groups: groups.map((g) => ({ ...g, symbols: [...g.symbols] })) };
    return async () => {
      await saveWatchlist(saved.watchlist);
      await saveGroups(saved.groups);
    };
  }

  return {
    get symbols() { return watchlist; },
    set symbols(next) { watchlist = next; },
    get groups() { return groups; },
    set groups(next) { groups = next; },
    get sort() { return watchlistSort; },
    set sort(next) { watchlistSort = next; },
    get view() { return watchlistLayout; },
    set view(next) { watchlistLayout = next; },
    get columns() { return watchlistColumns; },
    set columns(next) { watchlistColumns = next; },
    get screens() { return screens; },
    set screens(next) { screens = next; },
    get screenColumns() { return screenColumns; },
    set screenColumns(next) { screenColumns = next; },
    get groupTab() { return groupTab; },
    set groupTab(next) { groupTab = next; },
    get alerts() { return alerts; },
    set alerts(next) { alerts = next; },
    save: saveWatchlist,
    saveGroups,
    saveSort,
    saveView: saveWatchlistLayout,
    saveColumns: saveWatchlistColumns,
    saveScreenColumns,
    saveScreen,
    deleteScreen,
    toggleStar,
    toggle: toggleWatched,
    snapshot: watchSnapshot,
  };
}
