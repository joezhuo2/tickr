import { describe, expect, it } from "vitest";
import { importText, tickColumns, ticksToBars, tickTime } from "./tickImport";

async function* chunks(text: string, size: number) {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

describe("tick import", () => {
  it("tells tick headers from bar headers", () => {
    expect(tickColumns("timestamp,price,size")).toEqual({ sep: ",", t: 0, p: 1, v: 2 });
    expect(tickColumns('"Time";"Last"')).toEqual({ sep: ";", t: 0, p: 1, v: -1 });
    expect(tickColumns("timestamp,open,high,low,close,volume")).toBeNull();
    expect(tickColumns("symbol,bid,ask")).toBeNull();
  });

  it("reads epoch seconds, milliseconds, microseconds and ISO times", () => {
    expect(tickTime("1451606400")).toBe(1451606400);
    expect(tickTime("1451606400123")).toBeCloseTo(1451606400.123);
    expect(tickTime("1451606400123456")).toBeCloseTo(1451606400.123456);
    expect(tickTime("2016-01-01 00:00:00")).toBe(1451606400);
    expect(tickTime("2015-12-31T19:00:00.250-05:00")).toBe(1451606400);
    expect(tickTime("2016-13-01 00:00:00") ?? tickTime("yesterday")).toBeNull();
  });

  it("streams ticks into one-minute bars across chunk boundaries", async () => {
    const csv = "timestamp,price,size\r\n60,10,1\r\n61.5,12,2\r\n\r\n119,9,1\r\n120,11,5\r\n300,11.25,1\r\n";
    for (const size of [1, 7, 1000]) {
      expect(await ticksToBars(chunks(csv, size))).toBe("t,o,h,l,c,v\n60,10,12,9,9,4\n120,11,11,11,11,5\n300,11.25,11.25,11.25,11.25,1");
    }
    expect(await ticksToBars(chunks("time,last\n0,5\n30,6\n", 4), 300)).toBe("t,o,h,l,c,v\n0,5,6,5,6,0");
  });

  it("rejects bad, unsorted and empty tick files", async () => {
    await expect(ticksToBars(chunks("timestamp,price\n60,10\n61,x\n", 99))).rejects.toThrow("Line 3");
    await expect(ticksToBars(chunks("timestamp,price\n120,10\n60,10\n", 99))).rejects.toThrow("sort the ticks");
    await expect(ticksToBars(chunks("timestamp,price\n", 99))).rejects.toThrow("no ticks");
    await expect(ticksToBars(chunks("a,b\n1,2\n", 99))).rejects.toThrow("header");
  });

  it("passes bar files through untouched", async () => {
    const bars = "timestamp,open,high,low,close\n60,1,1,1,1\n";
    expect(await importText(new Blob([bars]))).toBe(bars);
    expect(await importText(new Blob(["timestamp,price\n60,10\n90,11\n"]))).toBe("t,o,h,l,c,v\n60,10,11,10,11,0");
  });
});
