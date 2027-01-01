import { describe, expect, it } from "vitest";
import { decode, parseFeed } from "./rss";

const MW = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:media="http://search.yahoo.com/mrss/" version="2.0"><channel><title>MarketWatch.com - Top Stories</title><link>http://www.marketwatch.com/</link>
<item>
<guid isPermaLink="false">2e745b4e</guid>
<title>Jensen Huang said &#x2018;I do not recall&#x2019; in testimony</title>
<description></description>
<link>https://www.marketwatch.com/bulletins/redirect/go?g=2e745b4e&amp;mod=mw_rss_bulletins</link>
<pubDate>Sat, 05 Dec 2026 00:45:59 GMT</pubDate>
</item></channel></rss>`;

const WSJ = `<rss version="2.0"><channel><title>WSJ.com: Markets</title><atom:link type="application/rss+xml" rel="self" href="http://online.wsj.com"/>
<item><title><![CDATA[Stocks Sink & Bonds <Rally>]]></title><link>https://www.wsj.com/articles/x?mod=rss_markets_main</link>
<description><![CDATA[U.S. stocks were <b>lower</b>]]></description><pubDate>Mon, 27 Jan 2025 14:27:15 -0500</pubDate></item>
<item><title>No date</title><link>https://www.wsj.com/articles/y</link></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Mon, 27 Jan 2025 14:27:15 -0500</pubDate></item>
</channel></rss>`;

const GOOGLE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><rss version="2.0"><channel><title>"site:reuters.com markets when:1d" - Google News</title><item><title>US suffers surprise job losses in November - Reuters</title><link>https://news.google.com/rss/articles/CBMitAF?oc=5</link><guid isPermaLink="false">CBMitAF</guid><pubDate>Fri, 04 Dec 2026 23:14:26 GMT</pubDate><description>&lt;a href="https://news.google.com/rss/articles/CBMitAF"&gt;x&lt;/a&gt;</description><source url="https://www.reuters.com">Reuters</source></item></channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title><link href="https://example.com/"/>
<entry><title type="html">Fed &amp; markets</title><link rel="self" href="https://example.com/self"/><link rel="alternate" href="https://example.com/a"/><updated>2026-12-04T10:00:00Z</updated></entry>
</feed>`;

describe("parseFeed", () => {
  it("reads a MarketWatch item with numeric entities", () => {
    expect(parseFeed(MW)).toEqual([
      { title: "Jensen Huang said ‘I do not recall’ in testimony", link: "https://www.marketwatch.com/bulletins/redirect/go?g=2e745b4e&mod=mw_rss_bulletins", published: Date.UTC(2026, 11, 5, 0, 45, 59) / 1000, source: "" },
    ]);
  });

  it("keeps CDATA text as is and drops undated or non-web items", () => {
    const items = parseFeed(WSJ);
    expect(items.map((i) => i.title)).toEqual(["Stocks Sink & Bonds"]);
    expect(items[0].published).toBe(Date.UTC(2025, 0, 27, 19, 27, 15) / 1000);
  });

  it("reads the Google News source element", () => {
    const [item] = parseFeed(GOOGLE);
    expect(item.title).toBe("US suffers surprise job losses in November - Reuters");
    expect(item.source).toBe("Reuters");
    expect(item.link).toBe("https://news.google.com/rss/articles/CBMitAF?oc=5");
  });

  it("reads Atom entries, preferring the alternate link", () => {
    expect(parseFeed(ATOM)).toEqual([{ title: "Fed & markets", link: "https://example.com/a", published: Date.UTC(2026, 11, 4, 10) / 1000, source: "" }]);
  });

  it("survives garbage", () => {
    expect(parseFeed("<html>not a feed</html>")).toEqual([]);
    expect(parseFeed("")).toEqual([]);
  });
});

describe("decode", () => {
  it("handles named, decimal and hex entities and leaves unknown ones", () => {
    expect(decode("&amp;&lt;&#169;&#x2019;&bogus;")).toBe("&<©’&bogus;");
  });
});
