import { describe, expect, it, vi } from "vitest";
import { FX_TTL_MS, liveRate } from "./paperFx";

describe("live paper FX rates", () => {
  it("is 1 for the same currency and scales minor units", async () => {
    const fetch = vi.fn();
    expect(await liveRate("USD", "USD", fetch, 0, new Map())).toBe(1);
    expect(await liveRate("GBp", "GBP", fetch, 0, new Map())).toBe(0.01);
    expect(await liveRate("XX", "USD", fetch, 0, new Map())).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks for the provider forex pair and caches it briefly", async () => {
    const cache = new Map();
    const fetch = vi.fn().mockResolvedValue({ "CADUSD=X": 0.74 });
    expect(await liveRate("CAD", "USD", fetch, 1_000, cache)).toBe(0.74);
    expect(fetch).toHaveBeenCalledWith(["CADUSD=X"]);
    expect(await liveRate("CAD", "USD", fetch, 1_000 + FX_TTL_MS - 1, cache)).toBe(0.74);
    expect(fetch).toHaveBeenCalledTimes(1);
    await liveRate("CAD", "USD", fetch, 1_000 + FX_TTL_MS, cache);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("crosses through USD legs and divides pence", async () => {
    const fetch = vi.fn().mockResolvedValue({ "GBPUSD=X": 1.25, "EURUSD=X": 1.1 });
    expect(await liveRate("GBP", "EUR", fetch, 0, new Map())).toBeCloseTo(1.25 / 1.1, 9);
    expect(await liveRate("GBp", "USD", vi.fn().mockResolvedValue({ "GBPUSD=X": 1.25 }), 0, new Map())).toBeCloseTo(0.0125, 9);
  });

  it("returns null without a usable rate, never 1", async () => {
    expect(await liveRate("CAD", "USD", vi.fn().mockRejectedValue(new Error("offline")), 0, new Map())).toBeNull();
    expect(await liveRate("CAD", "USD", vi.fn().mockResolvedValue({}), 0, new Map())).toBeNull();
  });
});
