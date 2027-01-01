import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import { DEFAULT_EVENT_FILTER, type EventsTab, localDay, weekRange } from "../../lib/market/calendar";
import type { EventFilter, EventsReport, Market, WatchDates } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

const EVENTS_TTL = 15 * 60;

export function createMarket(app: Workspace) {
  let market = $state.raw<Market | undefined>(undefined);
  let marketError = $state<string | null>(null);
  let marketLoading = $state(false);
  let events = $state.raw<EventsReport | undefined>(undefined);
  let eventsError = $state<string | null>(null);
  let eventsLoading = $state(false);
  let eventsSeq = 0;
  let eventsTried = 0;
  let eventsTab = $state<EventsTab>("economic");
  let eventsWeek = $state(0);
  const eventsCache = new Map<string, EventsReport>();
  let eventFilter = $state<EventFilter>(DEFAULT_EVENT_FILTER);
  let savedEventFilter = DEFAULT_EVENT_FILTER;
  let eventFilterWrite = Promise.resolve();
  let watchCal = $state.raw<WatchDates[] | undefined>(undefined);
  let watchCalError = $state<string | null>(null);
  let watchCalLoading = $state(false);
  let watchCalAt = $state(0);
  let watchCalSeq = 0;

  function followWatchlist() {
    void app.watch.symbols;
    untrack(() => {
      if (app.panels.view === "events" && eventsTab !== "economic" && watchCal) loadWatchCalendar();
    });
  }

  async function loadMarket(manual = false) {
    marketError = null;
    marketLoading = true;
    try {
      market = await invoke<Market>("get_market");
    } catch (e) {
      if (!manual || !market) marketError = String(e);
      return String(e);
    } finally {
      marketLoading = false;
    }
  }

  const today = $derived(localDay(new Date(app.quote.now * 1000)));
  const eventsRange = $derived(weekRange(today, eventsWeek));
  const shownEvents = $derived(events?.start === eventsRange.start ? events : undefined);

  async function loadEvents(force = false, manual = false) {
    const mine = ++eventsSeq;
    const start = eventsRange.start;
    eventsTried = Date.now() / 1000;
    eventsError = null;
    eventsLoading = true;
    try {
      const r = await invoke<EventsReport>("get_events", { force, start });
      eventsCache.set(r.start, r);
      if (mine === eventsSeq) events = r;
    } catch (e) {
      if ((!manual || !events) && mine === eventsSeq) eventsError = String(e);
      return String(e);
    } finally {
      if (mine === eventsSeq) eventsLoading = false;
    }
  }

  function showEventsWeek(offset: number) {
    eventsWeek = offset;
    events = eventsCache.get(weekRange(today, offset).start);
  }

  function followWeek() {
    void eventsRange.start;
    untrack(() => {
      if (app.panels.view === "events" && eventsTab !== "watchlist") loadEvents();
    });
  }

  function keepFresh() {
    if (app.panels.view !== "events" || eventsTab === "watchlist" || eventsLoading || !shownEvents) return;
    if (app.quote.now - Math.max(shownEvents.fetched, eventsTried) >= EVENTS_TTL) untrack(() => void loadEvents());
  }

  async function loadWatchCalendar(force = false, manual = false) {
    const mine = ++watchCalSeq;
    watchCalError = null;
    watchCalLoading = true;
    try {
      const r = await invoke<WatchDates[]>("get_watch_calendar", { force });
      if (mine === watchCalSeq) {
        watchCal = r;
        watchCalAt = Date.now() / 1000;
      }
    } catch (e) {
      if ((!manual || !watchCal) && mine === watchCalSeq) watchCalError = String(e);
      return String(e);
    } finally {
      if (mine === watchCalSeq) watchCalLoading = false;
    }
  }

  function loadEventsView() {
    if (eventsTab !== "economic") loadWatchCalendar();
    if (eventsTab !== "watchlist") loadEvents();
  }

  function showEventsTab(tab: EventsTab) {
    eventsTab = tab;
    loadEventsView();
  }

  function saveEventFilter(next: EventFilter) {
    eventFilter = next;
    eventFilterWrite = eventFilterWrite
      .then(() => invoke<EventFilter>("set_event_filter", { filter: next }))
      .then((saved) => {
        savedEventFilter = saved;
      })
      .catch((e) => {
        console.warn(e);
        eventFilter = savedEventFilter;
      });
  }

  return {
    get overview() { return market; },
    get error() { return marketError; },
    get loading() { return marketLoading; },
    load: loadMarket,
    get eventsError() { return eventsError; },
    get eventsLoading() { return eventsLoading; },
    get eventsTab() { return eventsTab; },
    get eventsWeek() { return eventsWeek; },
    get eventFilter() { return eventFilter; },
    set eventFilter(next) { eventFilter = next; },
    get savedEventFilter() { return savedEventFilter; },
    set savedEventFilter(next) { savedEventFilter = next; },
    get watchCal() { return watchCal; },
    get watchCalError() { return watchCalError; },
    get watchCalLoading() { return watchCalLoading; },
    get watchCalAt() { return watchCalAt; },
    get today() { return today; },
    get eventsRange() { return eventsRange; },
    get shownEvents() { return shownEvents; },
    loadEvents,
    showEventsWeek,
    loadWatchCalendar,
    loadEventsView,
    showEventsTab,
    saveEventFilter,
    followWatchlist,
    followWeek,
    keepFresh,
  };
}
