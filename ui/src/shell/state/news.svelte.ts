import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import type { Article, FeedArticle } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

export function createNews(app: Workspace) {
  // undefined while loading with nothing cached for the symbol.
  let news = $state.raw<Article[] | undefined>(undefined);
  let newsError = $state<string | null>(null);
  let newsLoading = $state(false);
  let newsScope = $state("symbol");
  let whyAsk = $state(0);
  let feed = $state.raw<FeedArticle[] | undefined>(undefined);
  let feedError = $state<string | null>(null);
  let feedLoading = $state(false);
  const feedCache = new Map<string, { members: string; articles: FeedArticle[] }>();
  let feedSeq = 0;
  /** Headlines fetched this session, keyed by symbol. */
  const newsCache = new Map<string, Article[]>();
  let newsSeq = 0;

  const feedSymbols = $derived(newsScope === "watchlist" ? app.watch.symbols : app.watch.groups.find((g) => `group:${g.name}` === newsScope)?.symbols ?? []);

  function followScope() {
    const scope = newsScope;
    const symbols = [...feedSymbols];
    if (app.panels.view === "news") {
      untrack(() => {
        if (scope !== "symbol") loadFeed(scope, symbols);
        else ++feedSeq;
      });
    }
  }

  function dropMissingGroup() {
    if (newsScope.startsWith("group:") && !app.watch.groups.some((g) => `group:${g.name}` === newsScope)) newsScope = "symbol";
  }

  async function loadFeed(scope = newsScope, symbols = [...feedSymbols], manual = false) {
    const mine = ++feedSeq;
    const members = JSON.stringify(symbols);
    const cached = feedCache.get(scope);
    if (!manual) feed = cached?.members === members ? cached.articles : undefined;
    feedError = null;
    feedLoading = symbols.length > 0;
    if (!symbols.length) {
      feed = [];
      return;
    }
    try {
      const articles = await invoke<FeedArticle[]>("get_news_feed", { symbols });
      if (mine === feedSeq) {
        feedCache.set(scope, { members, articles });
        feed = articles;
      }
    } catch (e) {
      if ((!manual || !feed) && mine === feedSeq) feedError = String(e);
      return String(e);
    } finally {
      if (mine === feedSeq) feedLoading = false;
    }
  }

  /** Shows cached headlines at once, then refetches. Only runs when News opens. */
  async function loadNews(manual = false) {
    const mine = ++newsSeq;
    const sym = app.nav.symbol;
    if (!manual) news = newsCache.get(sym);
    newsError = null;
    newsLoading = true;
    try {
      const list = await invoke<Article[]>("get_news", { symbol: sym });
      newsCache.set(sym, list);
      if (mine === newsSeq && sym === app.nav.symbol) news = list;
    } catch (e) {
      if ((!manual || !news) && mine === newsSeq && sym === app.nav.symbol) newsError = String(e);
      return String(e);
    } finally {
      if (mine === newsSeq) newsLoading = false;
    }
  }

  return {
    get articles() { return news; },
    set articles(next) { news = next; },
    get error() { return newsError; },
    get loading() { return newsLoading; },
    get scope() { return newsScope; },
    set scope(next) { newsScope = next; },
    get whyAsk() { return whyAsk; },
    set whyAsk(next) { whyAsk = next; },
    get feed() { return feed; },
    get feedError() { return feedError; },
    get feedLoading() { return feedLoading; },
    get feedSymbols() { return feedSymbols; },
    loadFeed,
    load: loadNews,
    followScope,
    dropMissingGroup,
  };
}
