import { describe, expect, it } from "vitest";
import { cleanWirePrefs, companyName, filterWire, googleReuters, mentions, mergeWire, wireItems, type WireItem } from "./newswire";

const item = (title: string, published: number, source: WireItem["source"] = "wsj", link = `https://x.test/${published}`): WireItem => ({ title, link, published, source, publisher: source, key: title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() });

describe("wireItems", () => {
  it("strips the Reuters suffix and keeps the publisher", () => {
    const xml = `<rss><channel><item><title>Wall St drops - Reuters</title><link>https://news.google.com/rss/articles/a</link><pubDate>Fri, 04 Dec 2026 23:14:26 GMT</pubDate><source url="https://www.reuters.com">Reuters</source></item></channel></rss>`;
    const [it] = wireItems("reuters", xml);
    expect(it.title).toBe("Wall St drops");
    expect(it.publisher).toBe("Reuters");
    expect(it.source).toBe("reuters");
  });

  it("falls back to the source badge as publisher", () => {
    const xml = `<item><title>Top - Reuters story</title><link>https://www.marketwatch.com/a</link><pubDate>Fri, 04 Dec 2026 23:14:26 GMT</pubDate></item>`;
    expect(wireItems("marketwatch", xml)[0]).toMatchObject({ title: "Top - Reuters story", publisher: "MarketWatch" });
  });
});

describe("mergeWire", () => {
  it("sorts newest first and drops repeats by title or link", () => {
    const a = [item("Fed holds rates", 100), item("Oil jumps", 300)];
    const b = [item("Fed Holds Rates!", 200, "reuters"), item("Other", 50, "reuters", "https://x.test/300")];
    expect(mergeWire([a, b]).map((i) => [i.title, i.published])).toEqual([["Oil jumps", 300], ["Fed Holds Rates!", 200]]);
  });

  it("caps the list", () => {
    expect(mergeWire([[item("a", 1), item("b", 2), item("c", 3)]], 2).map((i) => i.title)).toEqual(["c", "b"]);
  });
});

describe("mentions", () => {
  const names = { NVDA: "NVIDIA Corporation", AAPL: "Apple Inc.", A: "Agilent Technologies, Inc.", GOOGL: "Alphabet Inc. Class A" };
  it("matches tickers as whole words and company names case-insensitively", () => {
    expect(mentions("Nvidia shares slide", ["NVDA", "AAPL"], names)).toEqual(["NVDA"]);
    expect(mentions("AAPL and $NVDA up", ["NVDA", "AAPL"], names)).toEqual(["NVDA", "AAPL"]);
    expect(mentions("Pineapple prices", ["AAPL"], names)).toEqual([]);
    expect(mentions("Alphabet beats", ["GOOGL"], names)).toEqual(["GOOGL"]);
  });

  it("matches one-letter tickers only with a cashtag", () => {
    expect(mentions("A rally in bonds", ["A"], {})).toEqual([]);
    expect(mentions("$A beats", ["A"], {})).toEqual(["A"]);
  });

  it("cleans company names", () => {
    expect(companyName("Alphabet Inc. Class A")).toBe("Alphabet");
    expect(companyName("Bank of America Corp")).toBe("Bank of America");
  });
});

describe("filterWire", () => {
  const items = [item("Nvidia slides", 3, "wsj"), item("Oil jumps", 2, "reuters"), item("Fed holds", 1, "marketwatch")];
  it("filters by source, text and my symbols", () => {
    expect(filterWire(items, ["reuters"], "", null, {}).map((i) => i.title)).toEqual(["Nvidia slides", "Fed holds"]);
    expect(filterWire(items, [], "OIL", null, {}).map((i) => i.title)).toEqual(["Oil jumps"]);
    expect(filterWire(items, [], "", ["NVDA"], { NVDA: "NVIDIA Corporation" })).toEqual([{ ...items[0], symbols: ["NVDA"] }]);
  });
});

describe("prefs and urls", () => {
  it("cleans stored prefs", () => {
    expect(cleanWirePrefs(null)).toEqual({ open: false, off: [], every: 60, paused: false });
    expect(cleanWirePrefs({ open: true, off: ["wsj", "bogus"], every: 7, paused: true })).toEqual({ open: true, off: ["wsj"], every: 60, paused: true });
  });

  it("builds a Google News query restricted to reuters.com", () => {
    const u = new URL(googleReuters("markets"));
    expect(u.host).toBe("news.google.com");
    expect(u.searchParams.get("q")).toBe("site:reuters.com markets when:1d");
  });
});
