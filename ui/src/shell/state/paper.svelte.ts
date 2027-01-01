import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import { isCombo } from "../../lib/chart/combo";
import { needsLive } from "../../lib/chart/csvSymbol";
import type { PriceAction } from "../../lib/chart/priceMenu";
import { fullTime } from "../../lib/format";
import { localOffset, quoteTime } from "../../lib/freshness";
import { accountSync, STALE } from "../../lib/paper/accountSync";
import * as Paper from "../../lib/paper/paper";
import { liveRate } from "../../lib/paper/paperFx";
import * as Replay from "../../lib/paper/replay";
import type { PriceAlert, WatchQuote } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

export function createPaper(app: Workspace) {
  let paper = $state.raw<Paper.Account>(Paper.newAccount());
  let paperLoaded = $state(false);
  let paperError = $state<string | null>(null);
  let paperNotice = $state<string | null>(null);
  let paperPrefill = $state<{ side: Paper.Side; kind: Paper.OrderKind; price: number } | null>(null);
  function clearPrefill() {
    if (app.panels.view !== "paper") paperPrefill = null;
  }

  function chartPriceAction(a: PriceAction, price: number) {
    if (a.id === "alert") {
      invoke<PriceAlert[]>("add_alert", { symbol: app.nav.symbol, kind: "price", direction: a.direction, level: price, recurring: false, cooldownMins: 15, regularOnly: false }).then((next) => (app.watch.alerts = next), (e) => app.refresh.showFailure(`Could not add the alert: ${e}`));
    } else if (a.id === "order") {
      app.panels.view = "paper";
      paperPrefill = { side: a.side, kind: a.kind, price };
    }
  }
  let paperBook = $state.raw<Paper.Book | null>(null);
  let paperAlpaca = $state(false);
  let paperList = $state<Paper.AccountList>({ active: 1, accounts: [] });
  let paperFx = $state<{ key: string; rate: number | null }>({ key: "", rate: null });

  function openPaperBook(account = Paper.blank(paper)) {
    paperBook = app.replay.state ? Paper.openBook(account, Replay.settled(app.replay.state)) : null;
    paperError = null;
    paperNotice = null;
  }

  function fillFromReplay() {
    const cursor = app.replay.settled;
    if (cursor < 0) return;
    untrack(() => {
      if (!paperBook || !app.replay.state) return;
      const r = Paper.seekBook(paperBook, app.replay.bars, cursor, app.nav.symbol, paperInstr);
      paperBook = r.book;
      if (r.events.length) paperNotice = paperEventText(r.events);
    });
  }

  const paperAccount = $derived(app.replay.state ? (paperBook ? Paper.bookAccount(paperBook) : null) : paperLoaded ? paper : null);
  const paperMark = $derived(app.replay.state ? (app.replay.chart ? app.replay.chart.candles[app.replay.chart.candles.length - 1].c : null) : (app.quote.current?.price ?? null));
  const liveBlock = $derived(Paper.liveBlock(app.quote.current?.session ?? null, app.quote.reading?.state ?? null, app.quote.current?.price ?? null));
  const paperMarketBlock = $derived(app.replay.state ? (Replay.isAtEnd(app.replay.state) ? "End of replay data, no next bar to fill at" : null) : liveBlock);
  const paperFills = $derived((paperAccount?.fills ?? []).filter((f) => f.symbol === app.nav.symbol).map((f) => ({ t: f.time, side: f.side, price: f.price })));

  const paperAcctCcy = $derived(paperAccount ? Paper.currencyOf(paperAccount) : "USD");
  const paperInstCcy = $derived((app.replay.state ? app.replay.chart : app.chart.data)?.meta.currency ?? app.quote.current?.currency ?? "USD");
  const paperRate = $derived(paperRateFor(paperInstCcy));
  const paperInstr = $derived({ currency: paperInstCcy, fx: paperRate });
  const paperCtx = $derived<Paper.Ctx>({ ...paperInstr, marks: paperMark != null ? { [app.nav.symbol]: paperMark } : {}, rates: paperRate != null ? { [app.nav.symbol]: paperRate } : {} });

  function paperRateFor(ccy: string): number | undefined {
    if (ccy === paperAcctCcy) return 1;
    return paperFx.key === `${ccy}>${paperAcctCcy}` ? (paperFx.rate ?? undefined) : undefined;
  }

  async function fetchFxPairs(pairs: string[]): Promise<Record<string, number>> {
    const got = await invoke<WatchQuote[]>("get_watch_quotes", { symbols: pairs });
    return Object.fromEntries(got.flatMap((w) => (w.quote ? [[w.symbol, w.quote.price]] : [])));
  }

  function followRate() {
    const from = paperInstCcy;
    const to = paperAcctCcy;
    void app.quote.current?.price;
    if (!paperLoaded || from === to) return;
    let live = true;
    const key = `${from}>${to}`;
    liveRate(from, to, fetchFxPairs).then((rate) => {
      if (live && untrack(() => paperFx.key !== key || paperFx.rate !== rate)) paperFx = { key, rate };
    });
    return () => (live = false);
  }

  function paperEventText(events: Paper.BarEvent[]): string {
    return events
      .map((e) => (e.kind === "margin_call" ? `Margin call: closed ${e.fills.map((f) => `${f.qty} ${f.symbol} at ${f.price.toFixed(2)}`).join(", ")}` : e.kind === "fill" ? `Simulated ${e.order.side} ${e.fill.qty} ${e.fill.symbol} filled at ${e.fill.price.toFixed(2)}` : `Simulated ${e.order.side} ${e.order.qty} ${e.order.symbol} rejected: ${e.error}`))
      .join(". ");
  }

  async function loadPaper() {
    try {
      await sync.reload();
      paperList = await invoke<Paper.AccountList>("paper_accounts");
      paperLoaded = true;
    } catch (e) {
      paperError = `Could not load the simulated account: ${e}`;
    }
  }

  let ownEdit: Paper.Account | null = null;
  const sync = accountSync({
    load: () => invoke<Paper.Account>("get_paper"),
    save: (account) => invoke<Paper.Account>("save_paper", { account }),
    show: (account) => (paper = account),
    saved: () => {
      if (!app.replay.state && paperError?.startsWith("Could not save")) paperError = null;
    },
    failed: (error, account) => {
      if (app.replay.state) return;
      if (!error.includes(STALE)) {
        paperError = `Could not save the simulated account: ${error}`;
        return;
      }
      paperNotice = null;
      if (account === ownEdit) paperError = `${STALE}. It is up to date now; try again.`;
    },
  });

  function setPaperAccount(next: Paper.Account) {
    if (app.replay.state) {
      if (paperBook) paperBook = Paper.updateBook(paperBook, next);
    } else {
      ownEdit = next;
      sync.save(next);
    }
  }

  function paperOrder(req: Paper.OrderRequest): boolean {
    const account = paperAccount;
    paperError = null;
    paperNotice = null;
    if (!account) return false;
    const offline = isCombo(req.symbol) || !app.replay.state ? needsLive(req.symbol, "Paper trading needs") : null;
    if (offline) {
      paperError = offline;
      return false;
    }
    let r: Paper.Outcome;
    if (app.replay.state) {
      if (req.kind === "market" && paperMarketBlock) {
        paperError = paperMarketBlock;
        return false;
      }
      const bar = app.replay.bars[app.replay.state.cursor];
      r = Paper.placeOrder(account, req, bar.t, paperMark ?? bar.c, paperCtx);
    } else if (req.kind === "market") {
      if (liveBlock || !app.quote.current) {
        paperError = liveBlock ?? "No live quote yet";
        return false;
      }
      r = Paper.marketOrder(account, req.symbol, req.side, req.qty, app.quote.current.price, quoteTime(app.quote.current) ?? app.quote.current.market_time, req.bracket ?? null, paperCtx);
    } else {
      r = Paper.placeOrder(account, req, app.quote.current ? (quoteTime(app.quote.current) ?? app.quote.current.market_time) : 0, app.quote.current?.price ?? null, paperCtx);
    }
    if (!r.ok) {
      paperError = r.error;
      return false;
    }
    setPaperAccount(r.account);
    if (r.fill) paperNotice = `Simulated ${r.fill.side} ${r.fill.qty} ${r.fill.symbol} filled at ${r.fill.price.toFixed(2)}`;
    else if (r.order) paperNotice = r.order.kind === "market" ? "Simulated market order queued for the next bar's open" : `Simulated ${Paper.KIND_LABEL[r.order.kind].toLowerCase()} order placed`;
    return true;
  }

  const paperLines = $derived(Paper.orderLines(paperAccount, app.nav.symbol));

  function paperMove(id: string, price: number) {
    if (!paperAccount) return;
    const r = Paper.moveOrder(paperAccount, id, price);
    paperNotice = null;
    paperError = r.ok ? null : r.error;
    if (r.ok) {
      setPaperAccount(r.account);
      paperNotice = `Simulated order moved to ${price >= 1 ? price.toFixed(2) : price.toFixed(4)}`;
    }
  }

  function paperCancel(id: number) {
    if (paperAccount) setPaperAccount(Paper.cancelOrder(paperAccount, id));
  }

  function paperCosts(costs: Paper.Costs, margin: { leverage: number; maintenance_pct: number }) {
    if (!paperAccount) return;
    const r = Paper.setCosts(paperAccount, costs);
    const m = r.ok ? Paper.setMargin(r.account, margin.leverage, margin.maintenance_pct) : r;
    if (!m.ok) paperError = m.error;
    else {
      paperError = null;
      setPaperAccount(m.account);
      paperNotice = "Simulation settings saved";
    }
  }

  async function paperAccountOp(command: string, args: Record<string, unknown>, notice: string) {
    paperError = null;
    try {
      await sync.change(async () => {
        paperList = await invoke<Paper.AccountList>(command, args);
        return invoke<Paper.Account>("get_paper");
      });
      paperNotice = notice;
    } catch (e) {
      paperError = `${e}`;
    }
  }

  async function paperReset(startingCash: number) {
    if (!paperAccount) return;
    const { costs, id } = paperAccount;
    const r = Paper.reset(paperAccount, startingCash);
    if (!r.ok) {
      paperError = r.error;
      return;
    }
    paperError = null;
    if (app.replay.state) {
      openPaperBook(r.account);
      paperNotice = "Replay session account reset";
      return;
    }
    try {
      await sync.change((rev) => invoke<Paper.Account>("reset_paper", { id, rev, startingCash, costs }));
      paperNotice = "Simulated account reset";
    } catch (e) {
      if (String(e).includes(STALE)) await loadPaper();
      paperError = `Could not reset the simulated account: ${e}`;
    }
  }

  function fillFromQuote() {
    const q = app.quote.current;
    void paperFx;
    if (!q || liveBlock) return;
    untrack(() => {
      if (!paperLoaded || !(paper.positions.length || paper.orders.some((o) => o.symbol === q.symbol))) return;
      const t = quoteTime(q);
      const rate = paperRateFor(q.currency);
      if (t == null || rate == null) return;
      const r = Paper.processPrice(paper, q.symbol, q.price, t, { currency: q.currency, fx: rate });
      if (r.account === paper) return;
      sync.save(r.account);
      if (!app.replay.state && r.events.length) paperNotice = paperEventText(r.events);
    });
  }

  function paperWhen(t: number): string {
    if (app.replay.state) return app.replay.when(t);
    return fullTime(t, localOffset(t), "1m");
  }

  return {
    get error() { return paperError; },
    set error(next) { paperError = next; },
    get notice() { return paperNotice; },
    set notice(next) { paperNotice = next; },
    get prefill() { return paperPrefill; },
    priceAction: chartPriceAction,
    get book() { return paperBook; },
    set book(next) { paperBook = next; },
    get alpaca() { return paperAlpaca; },
    set alpaca(next) { paperAlpaca = next; },
    get accounts() { return paperList; },
    openBook: openPaperBook,
    get account() { return paperAccount; },
    get mark() { return paperMark; },
    get marketBlock() { return paperMarketBlock; },
    get fills() { return paperFills; },
    get rate() { return paperRate; },
    load: loadPaper,
    setAccount: setPaperAccount,
    order: paperOrder,
    get lines() { return paperLines; },
    move: paperMove,
    cancel: paperCancel,
    saveCosts: paperCosts,
    accountOp: paperAccountOp,
    reset: paperReset,
    when: paperWhen,
    clearPrefill,
    fillFromReplay,
    followRate,
    fillFromQuote,
  };
}
