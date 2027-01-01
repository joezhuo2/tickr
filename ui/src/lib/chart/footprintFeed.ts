import { firstTradeAt } from "./footprint";
import { onLiveTrades } from "../live";
import { COINBASE_PAGE, MAX_TRADES, coinbasePages, coinbaseTrades, mergeTrades, nextCursor, type Trade } from "./ticks";

const OLDER_PAGES = 50;
const REFRESH_MS = 5000;
const LIVE_REFRESH_MS = 30_000;
const LIVE_QUIET_MS = 10_000;
const PAGE_MS = 200;
const BUSY_MS = 2000;
const SHOW_MS = 250;
const RESUME_BACK_MS = 60_000;

export interface FootFeed {
  trades: Trade[];
  loading: boolean;
  error: string | null;
}

export interface FootOptions {
  get: (url: string) => Promise<unknown>;
  live?: (symbol: string, take: (trades: Trade[]) => void) => () => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const isMissing = (e: unknown) => /HTTP 404/.test(String(e));

function resumeFrom(have: readonly Trade[]): number | null {
  const last = have[have.length - 1];
  return last ? have[firstTradeAt(have, last.t - RESUME_BACK_MS)].i : null;
}

export function followFootprint(product: string, have: Trade[], emit: (f: FootFeed) => void, { get, live = onLiveTrades, sleep = wait, now = Date.now }: FootOptions): () => void {
  let trades = have;
  let solid = resumeFrom(have);
  let older = OLDER_PAGES;
  let freshAt = -Infinity;
  let liveAt = -Infinity;
  let liveFrom = Infinity;
  let error: string | null = null;
  let on = true;
  let waiting: Trade[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const show = () => emit({ trades, loading: older > 0, error });
  const stopLive = live(product, (add) => {
    waiting = waiting.concat(add);
    if (now() - liveAt > LIVE_QUIET_MS) liveFrom = now();
    liveAt = now();
    timer ??= setTimeout(() => {
      timer = undefined;
      trades = mergeTrades(trades, waiting);
      waiting = [];
      if (solid != null) show();
    }, SHOW_MS);
  });
  const stop = () => {
    on = false;
    clearTimeout(timer);
    stopLive();
  };

  void (async () => {
    while (on) {
      let pause = 0;
      const flowing = now() - liveAt < LIVE_QUIET_MS && freshAt > liveFrom;
      try {
        if (now() - freshAt >= (flowing ? LIVE_REFRESH_MS : REFRESH_MS)) {
          const got = await coinbasePages(product, solid, get, undefined, solid == null ? 1 : 5);
          if (!on) return;
          if (!got.joined || solid == null) older = OLDER_PAGES;
          if (!got.trades.length && !trades.length) older = 0;
          const from = got.trades.reduce((m, x) => Math.min(m, x.t), Infinity);
          trades = mergeTrades(got.joined ? trades : trades.filter((x) => x.t >= from), got.trades);
          if (got.trades.length) solid = got.trades.reduce((m, x) => Math.max(m, x.i), 0);
          freshAt = now();
          error = null;
        } else if (older > 0) {
          const rows = coinbaseTrades(await get(`https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/trades?limit=${COINBASE_PAGE}&after=${nextCursor(trades)}`));
          if (!on) return;
          trades = [...rows.reverse(), ...trades];
          older = rows.length < COINBASE_PAGE ? 0 : older - 1;
        }
      } catch (e) {
        if (!on) return;
        if (isMissing(e)) {
          stop();
          return emit({ trades: [], loading: false, error: `Coinbase does not trade ${product}` });
        }
        const message = e instanceof Error ? e.message : String(e);
        error = /HTTP 429/.test(message) ? "Coinbase is busy. Trying again…" : `Coinbase trades: ${message}`;
        older--;
        pause = BUSY_MS;
      }
      if (trades.length > MAX_TRADES - COINBASE_PAGE) older = 0;
      show();
      await sleep(Math.max(pause, older > 0 ? PAGE_MS : REFRESH_MS));
    }
  })();
  return stop;
}
