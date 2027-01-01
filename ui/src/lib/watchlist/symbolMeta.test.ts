import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { symbolClock } from "./symbolMeta";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const at = (iso: string) => Date.parse(iso) / 1000;
const london = { gmtoffset: 0, timezone: "Europe/London", periods: { regular: { start: at("2026-01-05T08:00:00Z"), end: at("2026-01-05T16:30:00Z") } } };
const chart = { gmtoffset: -18_000, timezone: "America/New_York", open: 34_200, close: 57_600 };
const rules = { entry: "time >= 930", exit: "", stop_pct: null, target_pct: null };

beforeEach(() => vi.mocked(invoke).mockReset());

describe("symbolClock", () => {
  it("gives a symbol its own hours and loads them once", async () => {
    vi.mocked(invoke).mockResolvedValue({ meta: london });
    const want = { gmtoffset: 0, timezone: "Europe/London", open: 8 * 3600, close: 16.5 * 3600 };
    expect(await symbolClock("VOD.L", rules, chart)).toEqual(want);
    expect(await symbolClock("VOD.L", rules, chart)).toEqual(want);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("fails a session strategy when the hours do not load, runs others, and tries again", async () => {
    vi.mocked(invoke).mockRejectedValue("offline");
    await expect(symbolClock("BP.L", rules, chart)).rejects.toThrow("trading hours of BP.L");
    await expect(symbolClock("BP.L", "strategy('x')", chart)).rejects.toThrow("trading hours of BP.L");
    expect(await symbolClock("BP.L", { ...rules, entry: "close > sma(20)" }, chart)).toBe(chart);
    vi.mocked(invoke).mockResolvedValue({ meta: london });
    expect((await symbolClock("BP.L", rules, chart)).open).toBe(8 * 3600);
  });
});
