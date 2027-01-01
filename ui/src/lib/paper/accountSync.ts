import type { Account } from "./paper";

export const STALE = "The simulated account changed in another window";

export interface AccountIo {
  load(): Promise<Account>;
  save(account: Account): Promise<Account>;
  show(account: Account): void;
  saved(): void;
  failed(error: string, account: Account): void;
}

export function accountSync(io: AccountIo) {
  let rev = 0;
  let waiting = 0;
  let epoch = 0;
  let queue: Promise<unknown> = Promise.resolve();

  function adopt(account: Account) {
    rev = account.rev ?? 0;
    epoch++;
    io.show(account);
  }

  function queued<T>(work: () => Promise<T>): Promise<T> {
    const run = queue.then(work);
    queue = run.catch(() => {});
    return run;
  }

  async function write(next: Account, from: number) {
    if (from !== epoch) return io.failed(STALE, next);
    try {
      rev = (await io.save({ ...next, rev })).rev ?? 0;
      io.saved();
    } catch (e) {
      if (String(e).includes(STALE)) await io.load().then(adopt, () => {});
      io.failed(String(e), next);
    }
  }

  return {
    reload: () =>
      queued(async () => {
        const account = await io.load();
        if (!waiting) adopt(account);
      }),
    save(next: Account) {
      waiting++;
      io.show(next);
      const from = epoch;
      void queued(() => write(next, from).finally(() => waiting--));
    },
    change: (work: (rev: number) => Promise<Account>) => queued(async () => adopt(await work(rev))),
  };
}

export function sameAccount(a: Account | null, b: Account | null): boolean {
  const plain = (x: Account | null) => JSON.stringify(x && { ...x, rev: 0 });
  return plain(a) === plain(b);
}
