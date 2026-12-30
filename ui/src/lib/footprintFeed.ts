import { COINBASE_PAGE, MAX_TRADES, coinbasePages, coinbaseTrades, mergeTrades, nextCursor, type Trade } from "./ticks";

export const OLDER_PAGES = 50;
export const REFRESH_MS = 5000;
const PAGE_MS = 200;
const BUSY_MS = 2000;

export interface FootFeed {
  trades: Trade[];
  loading: boolean;
  error: string | null;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const isMissing = (e: unknown) => /HTTP 404/.test(String(e));

export async function followFootprint(product: string, have: Trade[], get: (url: string) => Promise<unknown>, emit: (f: FootFeed) => void, alive: () => boolean, sleep = wait, now = Date.now): Promise<void> {
  let trades = have;
  let older = OLDER_PAGES;
  let freshAt = -Infinity;
  let error: string | null = null;
  while (alive()) {
    let pause = 0;
    try {
      if (now() - freshAt >= REFRESH_MS) {
        const known = trades.length ? trades.reduce((m, x) => Math.max(m, x.i), 0) : null;
        const got = await coinbasePages(product, known, get, undefined, known == null ? 1 : 5);
        if (!got.joined) older = OLDER_PAGES;
        trades = mergeTrades(got.joined ? trades : [], got.trades);
        freshAt = now();
        error = null;
      } else {
        const rows = coinbaseTrades(await get(`https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/trades?limit=${COINBASE_PAGE}&after=${nextCursor(trades)}`));
        trades = [...rows.reverse(), ...trades];
        older = rows.length < COINBASE_PAGE ? 0 : older - 1;
      }
    } catch (e) {
      if (!alive()) return;
      if (isMissing(e)) return emit({ trades: [], loading: false, error: `Coinbase does not trade ${product}` });
      const message = e instanceof Error ? e.message : String(e);
      error = /HTTP 429/.test(message) ? "Coinbase is busy. Trying again…" : `Coinbase trades: ${message}`;
      older--;
      pause = BUSY_MS;
    }
    if (!alive()) return;
    if (!trades.length || trades.length > MAX_TRADES - COINBASE_PAGE) older = 0;
    emit({ trades, loading: older > 0, error });
    await sleep(Math.max(pause, older > 0 ? PAGE_MS : REFRESH_MS));
  }
}
