import { describe, expect, it } from "vitest";
import { buildIcs, foldLine, icsText, macroIcs, watchIcs } from "./ics";
import type { MarketEvent } from "../types";

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("icsText", () => {
  it("escapes backslashes, semicolons, commas and newlines", () => {
    expect(icsText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });
});

describe("foldLine", () => {
  it("keeps short lines as they are", () => {
    expect(foldLine("SUMMARY:short")).toBe("SUMMARY:short");
  });

  it("folds at 75 octets with a leading space on continuations", () => {
    const line = `DESCRIPTION:${"x".repeat(200)}`;
    const parts = foldLine(line).split("\r\n");
    expect(parts.length).toBeGreaterThan(2);
    expect(bytes(parts[0])).toBe(75);
    for (const p of parts.slice(1)) {
      expect(p.startsWith(" ")).toBe(true);
      expect(bytes(p)).toBeLessThanOrEqual(75);
    }
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });

  it("never splits a multi-byte character", () => {
    const line = `SUMMARY:${"€😀é".repeat(30)}`;
    const parts = foldLine(line).split("\r\n");
    for (const p of parts) {
      expect(bytes(p)).toBeLessThanOrEqual(75);
      expect(p).not.toMatch(/�/);
    }
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
});

describe("buildIcs", () => {
  const now = Date.UTC(2026, 11, 1, 12, 0, 0) / 1000;

  it("writes a calendar with timed and all-day events and CRLF endings", () => {
    const text = buildIcs(
      [
        { uid: "a@x", title: "US CPI, core", start: Date.UTC(2026, 11, 10, 13, 30) / 1000, description: "Prior 3.1%" },
        { uid: "b@x", title: "NVDA earnings", start: "2026-12-15" },
      ],
      now,
    );
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    const lines = text.split("\r\n");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("DTSTART:20261210T133000Z");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261215");
    expect(lines).toContain("SUMMARY:US CPI\\, core");
    expect(lines.filter((l) => l === "DTSTAMP:20261201T120000Z")).toHaveLength(2);
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(2);
    expect(lines.at(-2)).toBe("END:VCALENDAR");
  });

  it("skips events with bad dates", () => {
    const text = buildIcs([{ uid: "a", title: "x", start: "2026-02-30" }, { uid: "b", title: "y", start: NaN }], now);
    expect(text).not.toContain("BEGIN:VEVENT");
  });
});

describe("UIDs", () => {
  const ev: MarketEvent = { id: "1765373400-us-cpi", name: "CPI", country: "US", at: 1765373400, period: "Nov", actual: null, expected: "0.3%", prior: "0.2%", revised: null };

  it("keeps a macro event's UID when its figures change", () => {
    expect(macroIcs(ev).uid).toBe(macroIcs({ ...ev, actual: "0.4%" }).uid);
    expect(macroIcs({ ...ev, at: Date.UTC(2026, 10, 5) / 1000 }).start).toBe("2026-11-05");
  });

  it("keeps an earnings UID when the date moves within the quarter", () => {
    const base = { symbol: "NVDA", kind: "earnings" as const, estimated: true, eps: 1.2 };
    const a = watchIcs({ ...base, id: "x", date: "2026-11-18" });
    const b = watchIcs({ ...base, id: "y", date: "2026-11-25", estimated: false });
    expect(a.uid).toBe(b.uid);
    expect(a.uid).toBe("NVDA-earnings-2026Q4@watchlist.tickr");
    expect(a.start).toBe("2026-11-18");
  });

  it("gives an ex-dividend date a month UID", () => {
    expect(watchIcs({ id: "x", symbol: "KO", kind: "dividend", date: "2026-12-01", estimated: false, eps: null }).uid).toBe("KO-dividend-2026-12@watchlist.tickr");
  });
});
