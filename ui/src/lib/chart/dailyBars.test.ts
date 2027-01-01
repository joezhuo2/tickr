import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let fail = false;

vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (_cmd: string, args: { symbol: string; range: string }) => {
    calls.push(`${args.symbol} ${args.range}`);
    if (fail) throw "offline";
    return { meta: { symbol: args.symbol }, candles: [], dividends: [], splits: [] };
  },
}));

const { cachedChart } = await import("./dailyBars");

beforeEach(() => {
  calls.length = 0;
  fail = false;
});

describe("cachedChart", () => {
  it("fetches once per symbol and range until the entry expires", async () => {
    await cachedChart("aapl", "5y", "1d", 1_000);
    await cachedChart("AAPL", "5y", "1d", 2_000);
    await cachedChart("AAPL", "6mo", "60m", 2_000);
    expect(calls).toEqual(["aapl 5y", "AAPL 6mo"]);
    await cachedChart("AAPL", "5y", "1d", 1_000 + 3_600_000);
    expect(calls).toHaveLength(3);
  });

  it("forgets failures so the next call retries", async () => {
    fail = true;
    await expect(cachedChart("MSFT", "5y", "1d", 0)).rejects.toBe("offline");
    fail = false;
    await cachedChart("MSFT", "5y", "1d", 1);
    expect(calls).toEqual(["MSFT 5y", "MSFT 5y"]);
  });
});
