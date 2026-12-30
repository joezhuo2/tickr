# Market data

- Yahoo is the default; no provider configuration is required.
- To use Alpaca, open Settings > Market data, choose Alpaca, select a feed, enter your key ID and secret, then Save and Test connection.
- Blank key fields keep saved credentials.
- Clear keys removes them and switches back to Yahoo.
- The same keys can route paper-view orders to your Alpaca paper account (see [Replay and trading practice](features.md#replay-and-trading-practice)).

- Free Alpaca keys provide real-time IEX trades for US stocks.
- IEX covers one exchange; the paid SIP feed provides consolidated US market data and requires the appropriate subscription.
- Only symbols of one to five uppercase letters use Alpaca.
- Indices, crypto, foreign listings and symbols such as BRK-B continue to use Yahoo.
- Yahoo also supplies company metadata, sessions, corporate actions and quote volume.
- Alpaca supplies prices for the selected stock, the watchlist and alerts, chart candles, and older intraday candles when you scroll the chart back (split-adjusted, from your selected feed), with automatic Yahoo fallback on failure.
- The footer shows the actual quote source and stream status.

- Watchlist and alert prices take one Alpaca snapshot request per refresh for all their stocks, since free Alpaca keys allow 200 requests per minute.
- With keys saved, Alpaca trades move live prices even while Yahoo is the provider; the provider setting decides where candles, volume and older history come from.
- One Alpaca connection carries the open charts first, then grid charts, alerts and the watchlist, up to 30 symbols (the free plan's limits). The rest stream from Yahoo.
- Crypto pairs that Coinbase lists stream from its public trade feed. Yahoo's crypto candles are averages across exchanges, so the two can differ slightly.
- Everything else, and stocks too, streams from Yahoo's unofficial feed, which runs a few seconds behind; open charts also ask Yahoo once a second.
- Polling continues as a backstop.
- Authentication and subscription errors pause Alpaca until its keys or feed change.

- Keys are stored in `.env.local` in tickr's OS configuration directory, alongside the AI configuration, and are never returned to the page.
- `settings.json` stores only the provider and feed.
- Changing market data settings reloads the chart.

## Data sources

Quotes, charts, news and fundamentals come from Yahoo Finance's public chart,
search and quoteSummary endpoints. They are not an official API and can change
or rate-limit without notice, and quotes may be delayed. Logos come from
[Elbstream](https://elbstream.com/logos)'s logo API (formerly Parqet); the
**Logos by Elbstream** link in the footer is the attribution its free tier
requires. Filings come from SEC EDGAR's public submissions API and are only
requested after you enter a contact email. Market-wide earnings, dividend and
IPO calendars come from Nasdaq's public calendar endpoints. Economic series come from FRED and the World Bank, yield curves from FRED and the ECB, Treasury auctions from TreasuryDirect, crypto screeners and tick data from Coinbase, Kraken, OKX and GeckoTerminal, market-wide symbol lists from Nasdaq, and the Newswire from public Google News and Dow Jones RSS feeds; all are keyless public endpoints. The crypto order book uses Coinbase's public WebSocket feed (`level2_batch`). Analysis and sentiment run on your machine. Not investment advice.
