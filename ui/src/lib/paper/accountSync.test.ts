import { expect, it } from "vitest";
import { accountSync, sameAccount, STALE } from "./accountSync";
import { type Account, newAccount } from "./paper";

const settle = () => new Promise((r) => setTimeout(r, 5));

function backend() {
  const disk = { account: { ...newAccount(1000), id: 1, rev: 1 } as Account };
  function open() {
    const seen: { account: Account | null; errors: string[] } = { account: null, errors: [] };
    const sync = accountSync({
      load: async () => disk.account,
      save: async (a) => {
        if (a.rev !== disk.account.rev) throw STALE;
        return (disk.account = { ...a, rev: (a.rev ?? 0) + 1 });
      },
      show: (a) => (seen.account = a),
      saved: () => {},
      failed: (e) => seen.errors.push(e),
    });
    return { sync, seen };
  }
  return { disk, open };
}

it("keeps another window's trade when an outdated window saves", async () => {
  const { disk, open } = backend();
  const a = open();
  const b = open();
  await Promise.all([a.sync.reload(), b.sync.reload()]);
  a.sync.save({ ...a.seen.account!, cash: 400 });
  await settle();
  b.sync.save({ ...b.seen.account!, cash: 999 });
  await settle();
  expect(disk.account.cash).toBe(400);
  expect(b.seen.account!.cash).toBe(400);
  expect(b.seen.errors).toEqual([STALE]);
  b.sync.save({ ...b.seen.account!, cash: 300 });
  await settle();
  expect(disk.account.cash).toBe(300);
});

it("saves quick edits in one window in order, and drops those built on a refused one", async () => {
  const { disk, open } = backend();
  const a = open();
  await a.sync.reload();
  a.sync.save({ ...a.seen.account!, cash: 900 });
  a.sync.save({ ...a.seen.account!, cash: 800 });
  await settle();
  expect(disk.account.cash).toBe(800);
  expect(a.seen.errors).toEqual([]);
  disk.account = { ...disk.account, cash: 50, rev: 9 };
  a.sync.save({ ...a.seen.account!, cash: 700 });
  a.sync.save({ ...a.seen.account!, cash: 600 });
  await settle();
  expect([disk.account.cash, a.seen.account!.cash]).toEqual([50, 50]);
});

it("does not let a reload drop an edit that is waiting to be saved", async () => {
  const { disk, open } = backend();
  const a = open();
  await a.sync.reload();
  const loading = a.sync.reload();
  a.sync.save({ ...a.seen.account!, cash: 700 });
  await loading;
  await settle();
  expect([disk.account.cash, a.seen.account!.cash]).toEqual([700, 700]);
  expect(a.seen.errors).toEqual([]);
});

it("compares accounts without their revision", () => {
  const a = newAccount(1000);
  expect(sameAccount({ ...a, rev: 1 }, { ...a, rev: 2 })).toBe(true);
  expect(sameAccount(a, { ...a, cash: 1 })).toBe(false);
  expect(sameAccount(a, null)).toBe(false);
});
