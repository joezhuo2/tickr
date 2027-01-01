# Changelog

All notable changes to tickr are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.12.35] - 2027-01-01

### Changed

- **Scheduled backups** now carry the computer's name, such as
  `tickr-auto-MY-PC-2027-01-01-090000.json`, so two computers can share a
  folder. Older scheduled backups are left in place and are no longer deleted
  for you.

### Fixed

Your data:

- A window with an older copy of the simulated account can no longer overwrite
  trades made in another window.
- A settings, account or journal file that cannot be opened at launch is left
  as it was, instead of being replaced by defaults on the next save, and tickr
  says so.
- tickr now tells you when a change could not be saved, such as on a full disk.
- A damaged simulated trading journal is no longer reset without notice.
- Backups include drawing groups, allow up to 40 MB of window data, and say so
  when that data is out of date.
- A backup folder path can be pasted with quotes.
- Importing a backup tells you when a hotkey could not be used, and swapped
  hotkeys now work.
- A practice note that cannot be saved stays open instead of being lost, and
  notes may contain tabs.

Alerts:

- Snoozed, recurring and paused alerts, and alerts on a renamed group, now keep
  working as set. The alert form, history and group alerts show the right state.
- "Alert set" in Technicals clears when you switch symbols.

Charts and data:

- Analyze works on ratio, spread, economic and imported charts.
- Alpaca hourly charts keep 9:30 to 10:00 when extended hours are off, and 5Y
  and Max keep the older candles that Alpaca does not have.
- After a stock split, old and new prices are no longer mixed in one chart.
- The last trade after the close no longer adds an extra flat candle.
- Session times, opening range and key levels stay right after a clock change,
  including on London and Frankfurt charts, and prior-day levels stay on 1D
  with Overnight on.
- Daily charts scroll back past 1970.
- Futures show their delay, and the tray shows futures and forex breaks as
  closed.
- A CSV with more than one symbol is refused instead of merged.
- Reopening the window shows the last chart at once for custom intervals too.
- Refresh on an imported or economic chart no longer waits 15 seconds.

Backtests:

- A backtest says when part of its history could not be loaded.
- Setting only an end date, a start before 1970, or dates from a monthly chart
  now works.

Analysis:

- Fibonacci swings use the chart's real high and low, and say "confirmed" only
  once they are. Downside targets stay above zero.
- Engulfing and three methods patterns need a real pullback or a real body.
- The confidence label matches the percent shown.
- "Name the pattern" no longer gives the answer in Signals.

Events:

- Releases without a set time say so and stay on the right day, also in the
  calendar export. All of today's events show in every time zone.
- The Events panel updates while open, reports a failed refresh, and covers
  watchlists of more than 100 symbols.
- The calendar export follows the Earnings filter, and "Regenerate" uses the
  latest figures.

Windows and tray:

- "Open in tickr" from quick quote switches the main window, even when it was
  hidden.
- The floating ticker keeps the last price of a symbol that fails to update.
- Switching symbols from the tray shows a notification when it fails.
- The main window picks up sort, column and session settings changed in a chart
  window, and the watchlist table keeps Score and RSI up to date.

## [0.12.34] - 2026-12-31

### Changed

- Reorganized the code into smaller files grouped by area, and merged repeated
  code. Nothing looks or works differently.

### Fixed

- Loading a saved chart layout now also restores its study settings, panes and
  split charts, and shows a message if it cannot load.
- The chart layouts hotkey now opens the list when the toolbar is too narrow to
  show its button.
- tickr now opens when the browser storage it uses is blocked.

## [0.12.33] - 2026-12-31

### Changed

- **Signed Windows builds:** the installer, the app and the uninstaller are now
  code-signed with Azure Artifact Signing, so Windows can show who made them.

## [0.12.32] - 2026-12-30

### Added

- **Live prices everywhere:** open charts now check Yahoo every second and also
  follow a live stream: Alpaca for US stocks when keys are saved, Coinbase for
  crypto, Yahoo's own stream for the rest. The watchlist, grid charts, chart
  windows and price alerts stream too.
- Seconds candles follow every trade, take any length under a minute (such as
  45s), work on 5D, and load older trades when you scroll back.
- **Volume footprint:** a crypto chart type with buy and sell volume at each
  price inside a candle, from Coinbase trades.
- **Order book:** a view-only crypto panel with live bids, asks and spread from
  Coinbase. It connects only while the panel is open.
- Technicals shows how often past fair value gaps and inverse gaps held on the
  symbol and interval you are viewing.

### Changed

- Saved Alpaca keys move live prices while Yahoo stays the provider, so candles
  and volume keep covering the whole market.
- Volume on the forming candle grows between chart refreshes.
- Draw on liquidity was backtested: it does not reliably beat picking the
  nearest level. Its description now says so.
- **Pine backtests can change:** without lookahead, `request.security` now
  returns the last closed higher-timeframe value on past bars, as TradingView
  documents. For today's daily open, use `open` with
  `lookahead = barmerge.lookahead_on`.

### Fixed

- Futures sessions start at 18:00 New York time instead of midnight, for VWAP,
  Pine `ta.vwap`, the `vwap` rule, session volume profile, TPO, floor pivots and
  day separators.
- Seconds and tick candles for crypto still load when Coinbase limits requests.
- Future times on a one-day crypto chart no longer skip ahead to midnight.
- A daily value from a crypto or futures symbol no longer reaches a stock chart
  in Pine before that day has closed.

## [0.12.31] - 2026-12-27

### Changed

- Panning and zooming a chart with thousands of candles takes 2 to 4 times less
  work per frame.
- A live price update takes about 5 times less work. Prices still roll to a new
  value, but a price that streams several times a second now changes at once.
- Charts are no longer redrawn while the window is minimized or hidden.

### Fixed

- Ichimoku and VWAP bands no longer freeze the window for up to 2 seconds on
  every price update when a long chart is zoomed out.

## [0.12.30] - 2026-12-27

### Added

- **Liquidity levels** (off by default) draws prior week, prior day and
  premarket highs and lows, equal highs and lows, and nearby swing points, and
  marks which are untouched, swept or broken.
- **Draw on liquidity** (off by default) shows which side price is more likely
  to reach for next, with its reasons and the nearest untouched level. It is a
  guide that has not been backtested; the call is yours.
- **Higher timeframe fair value gaps** (off by default) shades open 1h and daily
  gaps on an intraday chart.

### Changed

- An inverse fair value gap shows a `?` until price retests it and closes away
  again, then reads "retested".

### Fixed

- Hovering an indicator name in the chart legend opens its own buttons, not those
  of the name to its left.

## [0.12.29] - 2026-12-27

### Fixed

**Your data**
- Importing a backup with an unreadable part keeps the rest and names what it
  skipped.
- Unsaved option legs, a custom heatmap being edited, the last backtest and
  sweep, and half-filled strategy, account and script forms stay when the window
  is minimized. So does a running practice exercise or quiz.
- Two windows keep their own pane layout and compare list.
- API keys save safely while another program holds the file.

**Market, options and news**
- The market overview, calendar and heatmap keep the parts that loaded, name the
  ones that failed and offer Retry. Analysts and seasonality offer it too.
- The Screener keeps its old rows when a refresh fails, and shows currency and
  sub-cent prices with enough decimals.
- US earnings due today stay listed for people east of New York.
- Merging a repeated option leg averages its price and keeps expiries apart.
- Ownership values use the symbol's own currency.
- Sector names no longer run into their symbols, and the paper position size
  fields line up.

**Chart and watchlist**
- Drawings work at zero and negative prices.
- Undo in a split chart takes back only that chart's drawings.
- Picking symbols quickly always ends on the last one, in chart windows too.
- Futures and currencies read as closed, not days old, at weekends and in the
  daily break.
- Expected move, insider marks, automatic levels and seasonality try again after
  a failed load instead of staying empty.
- The 1D chart of futures and indices shows the last session at weekends and on
  holidays instead of staying empty.
- A session's last candle is saved with its final values.
- Sorting a watchlist of 1,000 symbols is much faster.
- Windows keep their size on a monitor with another scale.
- Prices from Alpaca compare with the right previous close before the open.

**Backtests, Pine and alerts**
- A backtest that fails to start no longer blocks the next one.
- Multi-symbol tests, the dashboard and Pine scans use each symbol's own trading
  hours, and exported times are right on both sides of a clock change.
- Pine accepts several statements on one line, separated by commas, and
  `math.round` rounds halves up like TradingView.
- A recurring relative-volume alert no longer repeats after a restart.
- A symbol whose quote keeps failing is asked for less often.

## [0.12.28] - 2026-12-27

### Fixed

**Your data**
- One damaged value in the settings file no longer resets everything: tickr
  keeps the rest, saves a copy of the original beside it and tells you.
- Settings, paper accounts and the trade journal survive a power cut while they
  are being saved, or another program holding the file for a moment. If a save
  still fails, the tray tooltip says so.
- Restoring a backup puts everything back if any part fails, and a wrong file
  gets a plain message.
- Text you typed stays when the window is minimized: backtest setup, strategy
  names, AI chat, Python, notes, the paper ticket and the lot form.
- Two open windows keep each other's studies, notes and settings.
- Layouts, strategies and long scripts no longer claim to be saved when storage
  is full, and a drawing that cannot be saved says why.

**Alerts**
- A price or day-percent alert crossed while tickr was closed fires when you
  open it again.
- Day-percent alerts before the open compare with the last close, not the one
  before it.
- A recurring trailing stop that keeps falling during its cooldown fires after
  it, and setting the clock back no longer silences alerts.
- Alerts and the tray show prices far below a cent instead of 0.0000.

**Chart**
- Switching a zoomed chart to a shorter range no longer crashes it, and dragging
  the price axis to the extreme no longer freezes or empties it.
- After losing the connection, the chart, logos and company data load again by
  themselves. The first price no longer waits for the logo server.
- Weekly and monthly charts no longer draw the last day as an extra candle, and
  live prices no longer open a 2D or 3D candle on the wrong day.
- Pivots, session profiles, TPO, seasonality, prior-day and opening-range levels
  are right across clock changes and half days.
- Remove works in Compare, locked drawing groups stay put, and scrolling the
  drawings list or a long note no longer zooms the chart.
- Split charts no longer show another symbol's data after quick switches.

**Watchlist and search**
- The Screener opens with an empty watchlist.
- Watchlist cards show the name, price and change without cutting them off.
- Search opens symbols that start with a digit, such as 0700.HK, on a quick
  Enter, and keeps the cursor after a failed search.
- Hotkeys work on non-Latin keyboards and no longer act behind open dialogs.
- Watchlist files separated by semicolons or tabs import.
- Watchlists over 100 symbols show calendar dates for the first 100 instead of
  an error.

**Market, options and news**
- Panels no longer crash when a source sends the same row twice.
- Option times run to the 4 pm New York close, placeholder volatility is
  ignored, and the straddle cost is in dollars.
- Earnings countdowns count calendar days, and holder and insider dates are no
  longer a day early.
- The Screener's 1h timeframe works, a universe switch no longer leaves it
  loading, and it stops announcing every match as new.
- Options, fundamentals and relative strength say when loading failed and offer
  Retry.
- When Yahoo limits requests, tickr waits and shows a plain message.

**Backtests, Pine and paper trading**
- Adding or editing a portfolio lot works again.
- A double click no longer places a paper order twice, and a leftover stop or
  target no longer opens a new position.
- Backtests no longer skip days before the newest cached bar, mix prices from
  before and after a split, or shift session times across a clock change.
- Breakout entries stopped on their first bar no longer lose too much.
- Switching symbols during a sweep no longer mixes two symbols.
- Pine loops that never end stop with a message instead of freezing the window,
  exits with the same id replace each other, and library scripts show inputs.
- CSV import reads quoted thousands and semicolon files.

**Alpaca**
- The live stream recovers from a connection limit and from a silent connection.
- Overnight prices no longer replace the official close.

**Window**
- Interface calls take the fast path again instead of a slower fallback.
- A window left at a screen edge opens within reach, and its place is kept when
  you quit or update.
- Missing spaces between words are back across the app.

## [0.12.27] - 2026-12-26

### Changed
- Mac releases build faster, because the Apple Silicon and Intel versions are
  now built together. The app itself works as before.

## [0.12.26] - 2026-12-26

### Changed
- **Smoother crosshair:** Moving over the chart redraws only the crosshair and
  the indicator values, not every candle and study, so it takes much less CPU.
- Loading placeholders use almost no CPU while they shimmer.

## [0.12.25] - 2026-12-25

### Changed
- **Lighter in the tray:** On Windows, a window that is hidden or minimized but
  kept loaded for chart alerts stops drawing and pauses its chart and watchlist
  refreshes. Chart alerts keep running, and stale data refreshes when you open
  the window.
- **Fewer requests while markets are closed:** The chart, watchlist and
  portfolio refresh on the quarter hour while everything they show is closed.
  Armed alerts check once a minute while every alert symbol is closed. Crypto
  and extended hours keep their usual pace.
- **Faster long charts:** Quote updates on charts with thousands of candles
  take much less work and memory, and only the 24 most recent charts stay in
  memory.
- The backtest view loads the first time you open it, so tickr starts faster.

### Fixed
- Overnight candles ask Alpaca's `boats` feed. The old feed name was refused on
  every chart refresh.

## [0.12.24] - 2026-12-16

### Added
- **VWAP study:** A VWAP you set up like TradingView's, with no need to press
  Analyze: anchor period (session, week, month, quarter or year), source,
  offset, and three pairs of bands in standard deviations or percent. Off by
  default, under Indicators (#465).
- **EMA and VWAP styling:** Pick the color, line style and width of each EMA
  and VWAP, copies included (#465).

### Changed
- The VWAP layer drawn by Analyze is now called **VWAP (Analyze)**.

### Fixed
- The chart no longer squeezes for a moment while a docked panel closes (#461).

## [0.12.23] - 2026-12-15

### Added
- **Web pages in tickr:** Yahoo, TradingView, SEC, news and filing links open
  inside tickr instead of your browser. A dropdown in the top toolbar lists the
  open pages; the one you pick replaces the chart, and **Chart** brings it
  back. Only the page on screen is loaded, and nothing extra runs while no page
  is shown (#459).

### Changed
- **Buttons:** Related buttons now sit together with one height and shape, and
  common actions (refresh, export, import, add, edit, delete, close and more)
  are icons with a tooltip. Words stay where an icon would be a guess (#462).
- **Panel animation:** The right-hand panel slides in and out when you open or
  close it from any button (#461).
- **Faster overlays:** Search, Indicators, Settings and every other dialog open
  in 120 ms, without the blur that made them stutter (#461).
- **Settings:** Chart no longer has an Analysis page. Auto analyze and the
  overlays are in Indicators, and settings search still finds them (#460).
- **Docs:** The README is a short overview. Details moved to features.md,
  hotkeys.md, screenshots.md, market-data.md and project-structure.md, and the
  demo is now 60 fps.

### Fixed
- **TV and SEC buttons:** They opened a File Explorer window instead of the
  page. Links that go to your browser now always reach it (#458).
- **Themed dropdowns:** Clicking a setting's label, such as Chart times, opens
  the themed menu instead of the system one, and so do F4 and Alt+Down (#460).
- **Notifications settings:** The tab shows a loading or error message instead
  of staying blank when its settings can't be read (#460).
- **Group alerts:** The Add button and its fields have rounded corners like the
  rest of the app (#460).
- **Missing quote at launch:** The stock overview could stay on its loading
  placeholder until the next refresh.

## [0.12.22] - 2026-12-11

### Added
- **Auto S/R min retests:** A Min retests setting hides support and resistance
  levels touched fewer times than the ×N you set. 2 keeps every level (#456).

### Changed
- **Readable badges:** Text on gain, loss, accent and unchanged color fills
  (buy/sell badges, analyst ratings, event and news tags, primary buttons)
  now switches to dark text where white was too faint, and custom colors pick
  the more readable text color automatically (#452).
- **Light-theme price colors:** Gain, loss and unchanged text is darker in
  the light theme and the accessible palette so small labels meet WCAG AA.
  The footer's stale-data note uses the warning text color (#453).
- **Dialogs keep focus:** Tab and Shift+Tab stay inside the open dialog
  (search, Settings, Indicators, Alerts, Pine editor and the rest), and
  closing a dialog returns focus to where it was (#454).
- **Bigger default window:** New windows open at 1100×680 instead of
  800×420. On narrow windows the overview and watchlist shrink, then only the
  panel you opened last stays, so the chart keeps at least about 360px (#455).
- **Larger text and targets:** No interface text is smaller than 11px, and
  small buttons (pane controls, watchlist options and sort tabs, drawing strip)
  have 24px hit areas. Tool groups open their menu with hold, right-click or
  Right arrow (#455).
- **Pattern labels no longer pile up:** Chart pattern labels that would
  overlap move up to two lines or are left out; the pattern under the cursor
  and the most recent ones win (#455).
- **Session color and flags:** The pre/after-hours color follows the theme,
  and flagged watchlist rows show a small colored dot instead of a side
  stripe (#455).

## [0.12.21] - 2026-12-10

### Added
- **Options positioning in Technicals:** For symbols with options, Technicals
  shows the put/call ratio by open interest and by volume, net gamma exposure
  (GEX), the gamma regime, the gamma flip and the GEX call and put walls,
  summed over the nearest eight expiries. It adds positioning signals and
  alert buttons for the three levels, caps the upside or downside target at a
  GEX wall that sits before it, and adjusts the confidence shown for the gamma
  regime. The score and bias are unchanged.
- **GEX levels study:** Draws the gamma flip and the GEX call and put walls
  as labelled lines on the chart. Off by default; turn it on in Indicators
  under Levels.

## [0.12.20] - 2026-12-07

### Added
- **Auto S/R max age:** A Max age (days) setting hides support and resistance
  levels not touched within that many days of the last bar. Their older
  touches still count toward the ×N label. 0 keeps every level (#450).
- **Auto S/R sort:** While Max levels is above 0, a Sort by menu picks which
  levels are kept: Most retests (the default), Most recent, Closest to price,
  or Closest above and below, which splits them evenly between support and
  resistance (#450).

### Changed
- **Max levels 0** draws every auto S/R level instead of being raised to 1
  (#450).

## [0.12.19] - 2026-12-06

### Added
- **Inverse fair value gaps:** New Bullish and Bearish inverse fair value gap
  chart patterns mark a gap that price closed through, drawn from the
  inversion until price closes back across it (#448).
- **Swing high and low markers:** New Swing high and Swing low chart patterns
  put a small marker on every swing point, labeled HH, LH, HL or LL against
  the last swing on the same side (#446).
- **Chart pattern styles:** Each chart pattern can have its own color, solid,
  dashed or dotted lines and a 1 to 3 px width, and patterns with a zone
  (fair value gaps, order blocks, gaps, flags, triangles, channels and more)
  can shade it in a color of your choice. Styles are kept in templates (#447).
- **Merged support and resistance:** Auto S/R combines levels within a set
  distance (default 0.5% of price, or a dollar amount) into one shaded band
  labeled with its range and combined touches, such as `R 710-717 ×46` (#444).

### Changed
- **Auto S/R on intraday charts** also uses the last month of hourly bars, so
  the 1D view finds levels from before today (#444).
- **Icon buttons:** The Indicators overlay's template Save, Rename and Cancel
  buttons, and Enable all and Disable all, are icon-only with themed tooltips
  (#445).

## [0.12.18] - 2026-12-04

### Added
- **Seconds and tick charts:** New 1s to 30s and 10 to 1000 tick intervals on
  1D, built from real trades (Coinbase for crypto, Alpaca for US stocks with
  keys), kept live every 2 seconds, with real buy and sell volume for the
  volume delta studies.
- **Bid and ask on the price axis:** Crypto (Coinbase) and US stocks with
  Alpaca keys show the current bid, ask and spread on the price axis, with
  optional lines across the chart (Settings > Chart > Price scale).
- **16-chart grids:** The Grid menu goes up to 16 charts, with new 9, 10, 12,
  14 and 16-chart layouts grouped by count.
- **Drawing groups:** The object tree has named groups that nest up to eight
  levels; hiding or locking a group applies to everything inside it.
- **Economic series as symbols:** `FRED:<ID>` and `WB:<ISO3>:<INDICATOR>`
  open FRED and World Bank series as charts, with 67 common FRED series
  suggested in search.
- **Macro map:** Market > Macro shows a world tile map of 186 countries for
  12 World Bank indicators, with a region filter, a table and a history chart.
- **Yield curves:** Market > Macro > Yield curves plots the US Treasury curve
  (FRED), the euro area AAA curve (ECB) and 3-month and 10-year points for 44
  economies, up to six curves at once, with the spread and an inverted flag.
- **ETF heatmap:** Market > Heatmap has an ETFs universe of 194 funds in 16
  categories, sized by dollar volume.
- **Heatmap sizing:** Tiles can be sized by dollar volume, equally, or by
  custom weights.
- **Custom heatmaps:** Build named heatmaps from your own symbols and groups;
  they are saved and included in Backup.
- **Share heatmaps:** Save a heatmap as a PNG, or copy a share code that
  another tickr can import.
- **ETF, bond and crypto screeners:** Watchlist > Screen has Stocks, ETFs,
  Bonds, CEX and DEX tabs: ETFs from Nasdaq, US Treasury auction data from
  TreasuryDirect, exchange pairs from Coinbase, Kraken and OKX, and DEX pools
  on eight networks from GeckoTerminal.
- **Whole-market screening:** The Screener's More universes adds the whole US
  market, Nasdaq, NYSE and NYSE American, and 18 global regions (largest 2,000
  names each).
- **Two-stage scans:** Large universes are filtered on snapshot data first,
  then daily bars load for the top 300 by market cap, with progress and Cancel.
- **Screener field picker:** 461 fields in a searchable picker with groups,
  favourites and recents, and up to 40 columns.
- **Newswire:** The News panel has a live Newswire tab that merges public
  Reuters (via Google News), MarketWatch and WSJ RSS feeds into one
  newest-first flow. It refreshes automatically, can be paused, marks new
  headlines, and filters by source, text or your watchlist symbols. These are
  public feeds, not the licensed terminal wires.
- **Options what-if:** Options > Strategy has sliders for days, implied
  volatility, price and rate, with a what-if curve, Greeks and a P/L grid.
- **Strategy compare:** Options > Compare shows up to four saved strategies
  per symbol side by side, overlaid and in a table.
- **Options volume profile:** Options > Profile charts call and put volume or
  open interest by strike, with walls, the put/call ratio and max pain.
- **Option charts:** Open any option contract in the main chart, and click a
  strike for a one-month sparkline.
- **Vectorized backtest engine:** Rule strategies run on a column-based engine
  that gives the same results faster; Engine switches back to bar by bar.
- **Lookahead-bias checks:** Audit adds a prefix test, a scan of Pine scripts
  for lookahead and a fill-timing check.
- **Python export:** Backtest's Build tab turns the current rules into a
  self-contained pandas/numpy Python signal module that matches tickr's
  indicator maths, with Copy and Save as .py.
- **Python with AI:** Describe a strategy in plain English and the AI writes
  a Python `signals(df)` module, checked for lookahead, unsafe imports and
  file or network access before it is shown.
- **Candlestick marker styles:** Each candlestick pattern has its own marker
  shape (triangle, arrow, circle, square, diamond or cross) and size (0.5x to
  3x); the default is a 1x triangle. Styles are kept in templates and Backup.
- **Auto S/R max levels:** Auto support and resistance has a Max levels
  setting (1 to 20, default 4) that keeps the levels touched by the most
  swings; it is saved with study settings and templates.
- **Enable all / Disable all:** The Indicators list has Enable all and Disable
  all for whatever is listed (category and search), with counts, one save per
  change, and a 40-study limit on Enable all.

### Changed
- **Template toolbar:** The Indicators template controls are one toolbar: pick
  a template, Apply, and quiet Save as, Rename and Delete icons; names are
  typed inline (Enter to confirm, Escape to cancel) and Delete asks first.
- **Tidier backtest toolbar:** The strategy name and an icon-only Save sit in
  Backtest's top strip; the "Save as strategy", "From" and "Written as" labels
  are gone.
- **Stacked pattern markers:** Several candlestick patterns on one candle
  stack their markers instead of overlapping.
- **Faster big grids:** Chart grids load at most four charts at a time and
  share identical requests.

### Fixed
- **Paper and Dashboard tabs:** The bottom panels fill the whole drawer again
  instead of leaving a blank band under them.

## [0.12.17] - 2026-12-04

### Added
- **Volume studies:** Volume delta and Cumulative volume delta (CVD), Klinger
  oscillator, Force index, Ease of movement, NVI, PVI, PVT and Relative volume
  by time of day. Delta is an estimate from lower-timeframe candles (each
  counts as bought if it closed up, sold if it closed down), since there is no
  bid and ask volume.
- **Momentum studies:** TTM Squeeze, PPO, Ultimate oscillator, Fisher
  transform, Schaff trend cycle, WaveTrend, Coppock curve, KST, DPO, Connors
  RSI, Elder ray, Balance of power, Mass index, CMO, Momentum and Relative
  strength against a Compare symbol.
- **Trend overlays:** MA ribbon, MA envelope, McGinley dynamic, LSMA, ALMA,
  Chandelier exit and ATR trailing stop.
- **TPO levels:** Initial balance, Single prints and Naked POCs, drawn on any
  chart type.
- **Chart patterns:** rounding top and bottom, broadening formation, diamond
  top and bottom, island reversal, breakaway, runaway and exhaustion gaps,
  order blocks, break of structure and change of character, Gartley, Bat,
  Butterfly and Crab harmonics, and NR4 and NR7 bars.
- **Candlestick patterns:** three-line strike, belt hold, Tasuki gap, mat
  hold, tri-star, long-legged doji and stick sandwich. They never count toward
  the Analyze score.
- Everything above is off by default and is turned on and set up in the
  Indicators overlay. The new patterns are also available as screener rules.

## [0.12.16] - 2026-12-04

### Added
- **Chart types:** step line, line with markers, HLC area, high-low, columns,
  volume candles and TPO (market profile per session with the point of control
  and 70% value area). Volume footprint is not included: it needs tick data.
- **Spread formulas:** `+ - * /`, parentheses and numbers across up to eight
  symbols, such as `(AAPL+MSFT)/2` or `GLD-2*SLV`, in search and the command
  bar. A symbol that fails to load is named in the error.
- **Pine Script:** enums and `input.enum`, matrices, maps, tables drawn on the
  chart, recursive functions, `library()` scripts with `import`, and
  `request.security` on other symbols.
- **Pine editor:** autocomplete, function signature hints, version history
  with diff and restore, a Logs tab for `log.*` output and a per-line Profiler.
- **Pine screener:** the watchlist's Screen view has a Pine mode that scans a
  watchlist, group or index with a saved indicator script, with sortable
  columns and filters.
- **Intrabar fills:** backtests can use 1m, 5m, 15m or 1h candles to decide
  which stop, limit or target filled first; the report shows the coverage.
  Tick-level fills are not included: there is no tick data.
- **Reports:** Export XLSX (Summary, Trades and Equity sheets) and Share
  report, a self-contained HTML file. Nothing is uploaded.
- **Paper trading:** several accounts, an account currency with live FX
  conversion, leverage from 1x to 100x with a maintenance margin, and margin
  calls that close the biggest losers. Backups carry every account.

### Changed
- **Chart toolbar:** interval, chart type, scale, layout and date ranges sit in
  one grouped bar with matching heights instead of separate boxes.
- **Chart:** no empty gutter beside the left rail when the left price axis is
  off.
- **Backtest header:** a title row with the candle count, one setup strip, and
  the workflow stages as a connected stepper.
- **README:** long bullets are split into headed sections with short bullets.
- **Paper trading:** with a short position open, buying power is valued at
  current prices, and a 1x short can be margin-called.

## [0.12.15] - 2026-12-03

### Changed
- **Price tint:** prices in the floating ticker flash green or red for a moment
  when they move up or down, then fade back. It is colour only, so it stays on
  with reduced motion.
- **Empty states:** "No trades match", an empty watchlist and an empty alerts
  list settle in once when they appear.
- **Keyboard:** search, Settings and the shortcuts sheet open instantly when
  opened with a shortcut or by typing; mouse opens keep their animation.

## [0.12.14] - 2026-12-03

### Changed
- **Calmer micro-interactions:** segmented controls, select menus, toggle
  buttons and checkboxes ease to a stop instead of overshooting. The
  segmented-control thumb slides with a clip-path, so it no longer reflows the
  toolbar, and selected toggle buttons no longer push their neighbours aside.
  Select menus open from 96% instead of 86%.
- **Exits:** select menus now fade out instead of vanishing, and dialogs close
  with a short fade instead of shrinking back.
- **Keyboard:** moving through a select menu with the arrow keys moves the
  highlight instantly.
- **Missing motion:** the watchlist right-click menu, Paper's simulation
  settings and Backtest tab switches now animate like the rest of the app.
  Tooltips, select menus, the peek card and the row menu come in with a light
  blur.

### Fixed
- Loading spinners spin slower when reduced motion is on.

## [0.12.13] - 2026-12-03

### Added
- **Thinking orbs:** every AI feature shows an animated orb while it waits,
  a different one for each area (Strategist, AI optimizer, audit review, Ask
  AI, Why is it moving, event analysis, Test connection). The orbs are a
  Svelte port of the MIT-licensed thinking-orbs library and stand still when
  reduced motion is on.
  ([#400](https://github.com/joezhuo2/tickr/issues/400))
- **AI thinking in Backtest:** the Strategist, AI optimizer and AI audit
  review say what is happening while they wait, and when the model returns
  its reasoning it appears in a collapsed **Thinking** fold above the reply.
  `<think>` blocks are removed from the answer.
  ([#400](https://github.com/joezhuo2/tickr/issues/400))
- **Weighted optimizer goals:** the AI optimizer takes several goals, each
  with a weight (Sharpe, total return, profit factor, return/drawdown, win
  rate, max drawdown, trades), and ranks steps by the combined score. A run
  with no trades cannot win.
  ([#401](https://github.com/joezhuo2/tickr/issues/401))
- **Save AI runs:** a **Save to Runs** option in the AI optimizer (off by
  default) adds every backtest it runs to the Runs list, tagged AI. The
  optimizer and the Strategist read the best saved runs for the symbol so
  they build on what worked.
  ([#402](https://github.com/joezhuo2/tickr/issues/402))
- **Sortable Runs list:** click a Runs column header to sort by it, and
  again to flip the order.
  ([#403](https://github.com/joezhuo2/tickr/issues/403))

### Changed
- **Indicators button:** it sits in the right rail under Technicals and is
  labelled Indicators.
  ([#399](https://github.com/joezhuo2/tickr/issues/399))
- **Overview card change follows the range:** the dollar and % change on the
  stock overview card cover the selected date range, with a small label such
  as 1M; 1D still shows the change since the previous close.
  ([#404](https://github.com/joezhuo2/tickr/issues/404))

## [0.12.12] - 2026-12-02

### Added
- **Overnight candles:** on the 1D range with extended hours on, the
  **Overnight** toggle adds the 8 pm to 4 am Eastern session for US stocks.
  The candles come from Alpaca's overnight feed and need Alpaca keys in
  Settings; without them the chart loads as before and says why.
  ([#393](https://github.com/joezhuo2/tickr/issues/393))
- **Pine user-defined types:** `type` declarations, `Name.new()`, `copy()`,
  field reads and writes, arrays of objects and `method` declarations. Field
  history (`obj.field[1]`), maps and matrices as fields are not supported.
  ([#395](https://github.com/joezhuo2/tickr/issues/395))

### Changed
- **Chart tools on a left bar:** a vertical bar beside the chart, styled like
  the right rail, holds Show or hide stock overview, Indicators, Compare,
  extended hours, Overnight, the drawing tools and the chart actions (copy
  image, save image, copy CSV, left price scale, reset zoom).
  ([#397](https://github.com/joezhuo2/tickr/issues/397))
- **One row above the chart:** interval, chart type, scale, layout, the date
  ranges and Go to date share the top row, and the chart uses the space that
  was under it.
  ([#397](https://github.com/joezhuo2/tickr/issues/397))
- **Search moved to the rail:** the search bar at the top is now a **Search**
  button in the right rail's Tools section. `S` and `Ctrl+K` still open it.
  ([#397](https://github.com/joezhuo2/tickr/issues/397))

### Fixed
- **Opening range drawn into after hours:** the ORB lines and the backtest's
  opening range end at the regular close.
  ([#394](https://github.com/joezhuo2/tickr/issues/394))

## [0.12.11] - 2026-12-02

### Added
- **AI providers:** Settings has a **Provider** choice of Claude, ChatGPT or
  OpenAI compatible. Base URL is asked for only with OpenAI compatible.
  ([#390](https://github.com/joezhuo2/tickr/issues/390))
- **Monthly returns heatmap:** each month in the backtest report is shaded
  green or red by the size of its return.
  ([#388](https://github.com/joezhuo2/tickr/issues/388))
- **AI audit review:** the Audit category has **Review with AI**, with its own
  **Audit model** in Settings.
  ([#392](https://github.com/joezhuo2/tickr/issues/392))

### Changed
- **Backtest layout:** a navbar on the left replaces the tab row, with
  Strategy, Build, Report, Optimize, Sweep, Robustness, Audit and Runs. The AI
  optimizer and the parameter sweep are separate categories. The workflow
  stages are icon buttons with hover text.
  ([#392](https://github.com/joezhuo2/tickr/issues/392))
- **Faster backtest start:** candles are sent to the background run once
  instead of being copied on every run, and the filter count no longer reruns
  the backtest on the window's own thread.
  ([#389](https://github.com/joezhuo2/tickr/issues/389))

### Fixed
- **HTTP 400 from AI features while the connection test passes:** a model that
  refuses a fixed temperature is retried without it, the test sends the same
  request as the features, and errors show the provider's message.
  ([#391](https://github.com/joezhuo2/tickr/issues/391))

## [0.12.10] - 2026-12-02

### Added
- **Turn single patterns on and off:** the Indicators overlay has
  **Candlesticks** and **Chart patterns** tabs that list every pattern with its
  own switch, alongside All, Active, Inactive and Favorites. Turning one on
  while its layer is off shows only that pattern.
  ([#386](https://github.com/joezhuo2/tickr/issues/386))

### Changed
- **Changelog back-to-top button:** it scrolls smoothly to the top, lifts on
  hover and presses in on click.
  ([#385](https://github.com/joezhuo2/tickr/issues/385))
- **Smoother placeholders:** the shimmer sweeps across each placeholder at an
  even pace instead of jumping from one side to the other.
  ([#383](https://github.com/joezhuo2/tickr/issues/383))
- **Less cursor lag on the chart:** moving the cursor no longer reallocates the
  chart's drawing surface on every frame.
  ([#383](https://github.com/joezhuo2/tickr/issues/383))

### Fixed
- **"No report yet" after Run backtest:** running again with the same dates,
  or pressing OK in the Pine settings, showed "No report yet" for several
  seconds before the placeholders. The loaded candles are now reused, so the
  placeholders appear at once.
  ([#383](https://github.com/joezhuo2/tickr/issues/383))

## [0.12.9] - 2026-12-02

### Changed
- **Backtest progress:** while a backtest runs, the placeholders show a
  progress bar and the seconds elapsed, and the finished report fades in.

### Fixed
- **Backtest froze the window:** the backtest now runs in the background, so
  the placeholders appear at once and shimmer, and you can scroll and use
  other buttons while it runs. A newer run replaces one still in progress.
  ([#383](https://github.com/joezhuo2/tickr/issues/383))
- **"Set up a strategy" with a strategy loaded:** Report, Optimize and
  Robustness no longer tell you to set up a strategy when one is loaded.
  They offer Run backtest on the current strategy and stay on the tab.
  ([#383](https://github.com/joezhuo2/tickr/issues/383))

## [0.12.8] - 2026-12-02

### Added
- **Changelog overlay:** a Changelog button sits between Settings and Alerts
  in the footer. It opens every release's notes in an overlay: versions load
  as you scroll with placeholders, the list on the left jumps to a version,
  the search box filters to matching entries, and an arrow at the bottom
  right returns to the top. `changelog` in the command search opens it too.
  ([#381](https://github.com/joezhuo2/tickr/issues/381))
- **Backtest tabs:** Strategy backtest is split into Strategy, Report,
  Optimize, Robustness and Runs tabs. Run backtest opens the Report tab, and
  a tab loads the first time you open it.

### Changed
- **What's new opens the changelog:** the link on the What's new card opens
  the changelog overlay at that version instead of the release page in your
  browser.
- **Trades list folds:** the backtest's Trades list is collapsed until you
  expand it, with the same slide as other folding sections, and shows 200
  trades at a time with a Show all button.
  ([#378](https://github.com/joezhuo2/tickr/issues/378))

### Fixed
- **Backtest lag:** the report no longer reruns and redraws on every chart
  refresh; it reruns when the chart's bars change or you press Run backtest.
  Tabs you have not opened and a collapsed Trades list draw nothing.
  ([#379](https://github.com/joezhuo2/tickr/issues/379))
- **Backtest skeleton on every run:** changing settings and pressing Run
  backtest now shows the placeholder stats, curve and rows, also when the
  run is quick. ([#380](https://github.com/joezhuo2/tickr/issues/380))

## [0.12.7] - 2026-12-02

### Added
- **A model for every AI feature:** Settings > AI has a model field for
  headline tone, event analysis, Ask AI, Why it's moving, the Strategist and
  the Optimizer. A blank field uses the master Model. Each is saved on this
  device in `.env.local` as `TICKR_AI_<FEATURE>_MODEL`.
- **Go to date with a time:** on intraday charts Go to date takes
  `YYYY-MM-DD HH:MM` in the themed field and opens the themed calendar
  instead of the system one. A date alone means 09:30, and picking a day
  keeps the typed time.

### Changed
- **Chart patterns are set in Indicators:** which chart patterns to detect
  and their minimum candles moved from Settings > Chart to the Chart patterns
  indicator in the Indicators overlay. Settings search opens them there.
  ([#375](https://github.com/joezhuo2/tickr/issues/375))
- **Dragging across a drawing pans the chart:** a drawing only moves once it
  is selected. Click it to select it, then drag it or its handles. This stops
  large drawings such as an R:R box from being dragged by accident.
  ([#376](https://github.com/joezhuo2/tickr/issues/376))
- **Go to date layout:** the calendar button sits before the field, on one
  row. Bar replay's start field uses the same themed date and time field.

### Fixed
- Ask AI, Why it's moving, the Strategist and the Optimizer no longer depend
  on the News model being set; each uses its own model or the master Model.

## [0.12.6] - 2026-12-02

### Added
- **Drag R:R stop and target:** the stop and the target of an R:R box drag on
  their own, and each shows its distance in R (for example -0.5R or 4R)
  against the box's original 1R risk. A new box starts at -1R and the R:R
  from Settings, then keeps its own target.
- **Themed date picker:** date fields (backtest range, portfolio purchase
  date, chart Go to date and bar replay start on daily charts) open a
  calendar that follows the app theme, with keyboard navigation.

### Changed
- **Backtest opens in an overlay:** the rail button, the `.` hotkey, the
  `backtest` command and the Dashboard open Backtest in a large overlay
  instead of a drawer under the chart. It keeps its inputs and results when
  closed, closes with Esc, and its trades stay marked on the chart until
  another panel opens.
- **Smooth jump to now and reset zoom:** jumping to the latest bar and
  resetting zoom ease to the new view instead of snapping.
- **Export buttons:** copy image, save image and copy CSV show a quick
  check-mark animation instead of turning green.

### Fixed
- Indicators, Pine scripts and drawings now draw across the volume and news
  strip at the bottom of the main chart, and drawings there can be selected
  and dragged.
- The Strategy backtest panel fills its space instead of leaving the bottom
  half blank.
- Tooltips stay themed when hovering the small tool-group corners while the
  drawings list is open.

## [0.12.5] - 2026-12-02

### Added
- **Sharpe heatmap at 1,024 runs:** a two-parameter sweep runs a 32 × 32 grid
  out of the box (the default sweep limit is now 1,024). A **32 × 32 grid**
  link spreads both ranges, the heatmap has its own metric picker that starts
  on Sharpe, large grids switch to compact cells with a hover readout, and it
  says how many combinations were tested.
- **Best configuration card:** after a sweep, a card shows the winning
  parameters by Sharpe with return, drawdown and trades. **Apply best** fills
  the strategy and runs it again; **Save as variant** stores it under a name,
  and a **Saved variants** picker loads or deletes them.
- **Tune any Pine input:** every numeric Pine input can be swept, with default
  ranges from its `minval`, `maxval` and `step`. True/false and options inputs
  can be swept too.
- **More metrics:** a grid under the backtest results shows Sortino,
  expectancy, average win and loss, payoff ratio, largest win and loss, win
  and losing streaks, average hold, exposure, CAGR, Calmar and recovery
  factor, for rules and Pine strategies.
- **Monte Carlo:** reruns your trades 500, 1,000 or 5,000 times, resampled or
  shuffled, and shows the 95th-percentile profit, worst-case and
  95th-percentile drawdown, the chance of ending at a loss, a percentile table
  and a fan chart. It warns below 30 trades.
- **Out-of-sample check:** splits the candles (70% in-sample by default) and
  puts in-sample and out-of-sample results side by side with an efficiency
  ratio.
- **Walk-forward:** runs the strategy over rolling or anchored folds. If you
  picked sweep ranges, each fold first picks its best settings in-sample. You
  get a per-fold table and the stitched out-of-sample equity curve.
- **Backtest run history:** every backtest is kept in a Runs table with what
  changed against a pinned baseline and each metric's change. Runs can be
  pinned, labelled, deleted or loaded back into the form, and are included in
  backups.
- **Compare runs:** tick two to six runs to overlay their equity and drawdown
  curves, with a legend and a hover readout.
- **Strategy filters:** stack independent entry filters on a rules strategy,
  such as RSI under 70, close above the 200-bar SMA, volume above its average,
  an ATR volatility floor or a session window. Each can be switched on and
  off and set to long, short or both; a line shows how many entries the
  filters removed. Filter numbers can be swept, and `volume_sma(n)` is new in
  strategy expressions.
- **Futures backtests:** futures symbols such as `ES=F`, or imported CSVs
  named after a contract, are tested as contracts: stop-loss and take-profit
  in ticks, size in whole contracts or by risk percent, profit from the
  contract's point value and commission per contract. Unknown instruments
  take a tick size and point value by hand.
- **Tick data import:** the market data import accepts tick files (timestamp,
  price and optional size) and builds 1-minute candles as the file streams
  in, so long histories from a data vendor can be backtested.
- **AI Strategist chat:** describe a strategy in plain English and keep
  refining it in a chat. Each proposal is a strategy card with instrument,
  side, entry, exit, parameters, stop, target, risk:reward, size and a
  one-line rationale. **Run backtest** fills the form from the card and runs
  it, **Edit params** turns its numbers into fields, and **Save** adds it to
  your saved strategies.
- **AI optimizer:** the AI tunes your parameters instead of you typing
  ranges. It changes a few values, runs the backtest, reads the results and
  repeats, logging its reason at every step. Pick a goal and up to 30 steps,
  then apply the best step. Works for rules and Pine strategies.
- **Strategy audit and grading:** an Audit runs an out-of-sample split and a
  Monte Carlo test, checks trade count, overfitting, parameter fragility,
  profit concentration, profit factor, Sharpe, drawdown and costs, and grades
  the strategy Fail, Bronze, Silver, Gold or Platinum with the top warnings
  stated plainly.
- **Staged research workflow:** a stepper at the top of the Backtest drawer
  takes a saved strategy through build → backtest → optimize → audit → ready,
  with a hint for what unlocks the next stage. **Mark ready** activates the
  strategy.
- **Strategy dashboard:** a new Tools panel lists every saved strategy with
  its stage and grade. Active strategies are re-run on their own symbol and
  show P&L, day, week and month change, drawdown and trades, combined into
  one portfolio equity curve.

### Changed
- **Backtest results in tabs:** the results are grouped into Report, Optimize
  and Robustness.
- **Stock overview:** the Alerts bell next to the watchlist star is gone; open
  Alerts from the bell next to Settings, the command palette or its hotkey.
- **Panel rail:** the right rail is slightly wider so the Symbol, Market and
  Tools headings fit.

### Fixed
- **Chart price and time readouts:** the crosshair price tag, its **+**
  button and the crosshair date tag now follow the app theme instead of a
  light box.
- **Date pickers:** date and time fields (Go to date, Backtest dates, alert
  expiry, quiet hours and others) match the app's inputs and follow the
  active theme, including a custom background colour.

## [0.12.4] - 2026-12-02

### Added
- **Alert webhooks:** any alert that fires can also be posted to Discord
  (webhook URL), Telegram (bot token and chat id) or ntfy (topic URL), each
  with a **Send test** button. URLs and tokens are stored in `.env.local` like
  the Alpaca keys, not in settings or backups, and a failed post never blocks
  the desktop notification.
- **Alert sound:** choose None, Chime, Bell, Beep or Alarm, with a preview.
  The sounds are generated in the app and stay silent during Do not disturb.
- **Alert history:** the last 200 alerts that fired, with time, symbol, what
  triggered and price. Click a symbol to open its chart; the list can be
  cleared.
- **Group alerts:** one alert covers every symbol in a watchlist group and
  follows the group as symbols are added or removed. Each symbol fires on its
  own and counts toward the 50-alert limit.
- **Zone alerts:** alert when a candle closes into or out of a box (its price
  range) or a channel drawing. Like line alerts, they follow the drawing when
  it is moved and pause if it is deleted.
- **Screener universes:** the Screener runs on Nasdaq 100, Russell 1000,
  Crypto (32 major coins) and Forex (24 pairs), as well as Watchlist and
  S&P 500.
- **Screener pattern filter:** match any of 35 candlestick patterns or any
  chart pattern (head and shoulders, double bottom, flags, triangles, fair
  value gaps and others) found on the latest bars. The AI **Describe a
  screen** box understands pattern requests.
- **Intraday screens:** a screen can evaluate its rules on 1h, 15m or 5m
  candles instead of daily bars.
- **Screener auto-refresh and match alerts:** re-run the screen every 1, 5 or
  15 minutes while it is open, and turn on **Alert on new match** to be
  notified when a refresh finds a symbol that newly matches. The first run
  only sets the baseline.
- **Screener loading skeleton:** placeholder rows show while the screener
  loads.
- **Heatmap indexes and metrics:** pick the index (S&P 500, Nasdaq 100,
  Russell 1000 or Crypto), size tiles by market cap, day change, 1W, 1M or
  volume, and color them by day change, 1W, 1M or volume. Screener options
  and heatmap choices are remembered and kept in Backup.
- **Portfolio:** a new panel in the rail's Market group for the shares you
  really own. Enter lots (symbol, shares, cost per share, purchase date);
  several lots of one symbol roll up into one row with average cost. Each
  holding shows last price, market value, day P&L, unrealized P&L against cost
  basis and its weight, with a totals row per currency. Dividends show what
  you received since each lot's purchase date, trailing-12-month income and
  yield on cost. Holdings are kept in Backup, and `Open Portfolio` can be
  bound under Settings > Hotkeys.
- **Watchlist order, flags, dividers and notes:** a new **Order** sort lets
  you drag rows or move them with Alt+Up and Alt+Down, saved for All and for
  each group. Flag a symbol with one of six colors from the row menu
  (right-click or ⋯), then sort or filter by flag. Add named section dividers
  between rows, and give any symbol a short note that shows in its tooltip.
  All of it is kept in Backup.
- **Watchlist sparklines:** each row shows the last month's daily closes, in
  the list and in the table's new Trend column.
- **Watchlist import and export:** export the current list as text (one symbol
  per line) or CSV (symbol, flag, note), and import from pasted text or a
  .txt/.csv file. Duplicates and invalid symbols are skipped and counted.
- **Options T+0 curve:** the strategy payoff chart draws a dashed
  **Today (T+0)** curve beside the at-expiry line: the theoretical profit or
  loss if the price moved today, priced per leg with Black-Scholes from that
  leg's implied volatility.
- **Net Greeks and probability of profit:** the strategy summary shows net
  Delta, Gamma, Theta per day and Vega per vol point for the whole position,
  and the probability of profit at expiry (lognormal price from
  at-the-money IV).
- **Chart pattern history:** Chart patterns in Technicals lists patterns
  newest first with when each formed, and collapses and expands like Signals,
  with its count shown while collapsed and its state remembered.
- **Backtest loading skeleton:** placeholder stats, equity curve and trade
  rows appear while a long backtest runs or its candles load; quick runs do
  not flash.
- **Bottom panel animations:** Paper, Backtest, Replay and Practice slide open
  and closed like the side panels. The system reduced-motion setting turns
  this off.

### Changed
- **Alerts is an overlay:** Alerts opens over the app like Settings, with
  Alerts, History and Delivery tabs, instead of in the bottom section. Its
  button is a bell at the bottom left, next to Settings, and it left the panel
  rail. The Alerts hotkey and the `alerts` command still open it.
- **Roomier right dock:** Symbol and Market panels have more space between
  their text and the dock edges.
- **Themed buttons and color boxes:** buttons in the Indicators overlay, the
  Pine editor and script settings, and every color box that opens the color
  picker, now follow the theme with hover, press and focus states.

## [0.12.3] - 2026-12-02

### Added
- **Panel rail:** every panel sits in one rail on the right edge, grouped as
  Symbol (Technicals, Analysts, Earnings, Stats, Ownership, Options, News),
  Market (Market, Events, Screener, Watchlist) and Tools (Paper, Backtest,
  Replay, Practice, Alerts). Each button shows its hotkey in its tooltip, and
  Up, Down, Home and End move along the rail.
- **Drawing strip:** drawing tools moved to a vertical strip on the chart's
  left edge, grouped into Lines, Fibonacci and Gann, Patterns, Measure, Shapes
  and Text. Each group shows its last-used tool; hold the button, click its
  corner or press Right arrow for the rest. Star a tool to pin it to a
  favorites row, which is kept in Backup.
- **Persistent watchlist:** the watchlist is a collapsible list on the right
  that stays open beside the chart and replaces the footer star. Its table
  view gains optional 52-week range and extended-hours change columns, and the
  Earnings column shows a badge when earnings are within 14 days.
- **Keyboard shortcut sheet:** press **?** for every hotkey grouped by area,
  with a filter box. It also opens from `keyboard shortcuts` in the command
  search and can be rebound.
- **More hotkeys:** rebindable hotkeys for extended hours (F4), Stats and
  financials (F2), Ownership, Screener, chart layouts, chart sync, go to date,
  compare, reset zoom, auto scale, left scale, save or copy chart image, copy
  CSV, magnet, stay in tool, hide drawings and the object tree. All are listed
  in Settings > Hotkeys and in button tooltips; the ones without a default are
  unset until you assign a key.
- **Indicators tabs and motion:** the Indicators overlay has **Active** and
  **Inactive** tabs under All, listing what is and is not on the chart and
  updating as you toggle. Switching tabs slides the list in the direction you
  moved.
- **Collapsible Signals:** the Signals list in Technicals collapses and
  expands with an animation, shows its count while collapsed, starts collapsed
  and remembers your choice.
- **Auto levels and context on the chart:** six new indicators, all off by
  default: auto support and resistance from swing clusters with touch counts,
  auto trendlines that price still respects, RSI and MACD divergence marks on
  the chart and on their panes, an expected move cone from options (1σ and 2σ
  from at-the-money IV, or the straddle price), insider buys and sells as dots
  sized by value, and VWAP anchored at the last earnings report and the
  52-week high.
- **Adjusted prices:** Settings > Chart > Price scale can show
  dividend-adjusted candles on Yahoo charts. Alpaca, imported, spread and
  ratio charts stay raw, and backtests, alerts and Analyze keep using raw
  prices.
- **Jump to latest:** a button appears at the chart's bottom-right once you
  scroll back; it, or End, returns to the newest bar and follows new candles
  again.
- **Resize panes:** drag the border between the price chart and RSI, MACD or
  any other pane, or focus it and use the arrow keys; double-click resets.
  Heights are kept in layouts and Backup.
- **Study visibility by interval:** show a study, copy or Pine script only on
  minute, hour, day or week/month candles, from its settings in the Indicators
  overlay. Templates keep the choice.
- **Grid lines and watermark:** turn the chart grid off, or show a faint
  symbol and interval behind the candles, included in saved images.
- **CSV as a symbol:** every imported CSV dataset opens as `CSV:<name>` from
  symbol or command search (type `csv` to list them), with studies, drawings,
  replay, backtest and a 1D view. These symbols make no quote, news or
  fundamentals requests and cannot be added to the watchlist, alerts or live
  paper trading.
- **Chart windows come back:** chart windows open when you quit reopen on the
  next launch with their symbol, interval, size and position.
- **Linked chart windows:** the crosshair follows across chart windows, and a
  link button beside Open in new window keeps the symbol in sync between
  linked windows.
- **Market breadth:** the Market overview shows S&P 500 advancers, decliners
  and the share of members above their 50-day and 200-day SMA, from the rows
  the screener loads. Run the screener on the S&P 500 to fill it.
- **Peers and relative strength:** Stats lists same-sector S&P 500 peers with
  price, change, market cap and performance against the sector ETF, plus the
  symbol's relative strength against its SPDR sector ETF over 1M, 3M, 6M and
  1Y.
- **Correlation matrix:** a Correlation tab in Market shows the correlation of
  daily returns across up to 20 watchlist symbols over 60, 120 or 250 days.
- **Market-wide calendars:** the Events watchlist tab is now **Earnings &
  dividends** with a Watchlist or Market switch for market-wide earnings and
  ex-dividend dates by week, and a new **IPOs** tab lists upcoming, priced and
  filed IPOs by month, both from Nasdaq.
- **Price statistics:** Stats adds day-of-week and hour-of-day seasonality,
  gap statistics for gaps of 1% or more (same-day fill rate, share filled and
  time to fill) and a dividend history chart with trailing 12-month yield.
- **Performance strip:** the overview shows 1W, 1M, YTD and 1Y returns under
  the price.
- **Why is it moving?:** a button in News and the `why is it moving` command
  give a short AI summary of today's move from the headlines on screen, with
  the headlines it used, cached for 5 minutes. Uses the AI endpoint you
  already configured.
- **Describe it in plain English:** a small AI box in the Screener, Alerts and
  Strategy backtest turns text such as "large caps down 3% on high volume"
  into filter rules, alerts or strategy rules. Each reply is strictly checked
  and only fills the form for you to review; nothing is saved or run for you.
- **Paper journal:** add tags, notes and chart snapshots to open and closed
  paper trades. A snapshot is taken at entry while the Paper panel is open;
  filter by tag and see trades, win rate and P&L per tag.
- **Hover peek:** hover or tab to a ticker in News, the screener or the
  watchlist to see its price, day change and a one-month sparkline. Turn it
  off in Settings > Display.
- **Command history and chains:** press Up in an empty command search to
  recall earlier commands, and chain several with `;` (for example `nvda; 1y;
  rsi`). A chain stops at the first command that fails and says which one.
- **External links:** open the current symbol on Yahoo Finance, TradingView or
  SEC EDGAR from the overview, or with `yahoo`, `tv` and `sec` in the command
  search.
- **Quick quote:** set a second global hotkey in Settings > Hotkeys to open a
  small quote box from anywhere, even with the window closed. Type a ticker
  and press Enter; press Enter again to open its chart.
- **What's new:** after an update a small card lists the version's highlights
  with a link to the full release notes. Reopen it with `what's new` in the
  command search.
- **Notification clicks:** clicking an alert notification opens tickr on that
  alert's symbol (on Windows, while the toast is on screen). A tray click does
  the same while the alert dot shows.
- **Economic release alerts:** get notified a chosen number of minutes before
  CPI, PPI, payrolls, FOMC, GDP, PCE, retail sales or jobless claims.
- **Line alerts follow the drawing:** moving a trendline, ray or level updates
  its alert, and deleting the drawing pauses the alert. Horizontal levels and
  rays can now have line alerts.
- **Tray alert state:** the tray icon shows an orange dot after an alert
  triggers until you open the window or the Alerts panel. **Pause all alerts**
  and **Do not disturb** (1 hour, 4 hours, until turned off) are in the tray
  menu and the Alerts panel; Do not disturb still records triggers.
- **Calendar export:** Events exports the listed earnings and economic events
  as an .ics file; importing it again updates events instead of duplicating
  them. Also `export ics` in the command search.
- **Home currency:** Settings > Display can show foreign prices converted
  beside the native price in the overview and watchlist cards, including
  pence-quoted stocks. Charts, paper trading and backtests stay in native
  currency.
- **Clock and date order:** Settings > Display has 12 or 24-hour time and
  month-day-year, day-month-year or year-month-day dates for chart axes and
  tooltips, news, alerts, events and trade tables. System keeps the current
  look.

### Changed
- **One place per kind of panel:** research panels always open in the dock on
  the right; Paper, Backtest, Replay, Practice and Alerts open in a drawer
  under the chart; Indicators, Settings and the Pine editor stay overlays.
  Alerts is no longer a dialog.
- **Chart bar:** the bar holds only chart controls (interval, type, scale,
  Indicators, Compare, extended hours, layout) and collapses into a **More**
  menu instead of wrapping. Date ranges and Go to date moved under the chart.
- **Settings homes:** Notifications has its own Settings section. Auto analyze
  and the Analyze overlays are set only in the Indicators overlay; Settings
  and Technicals link there, and settings search opens the right item.

### Removed
- **Dock toggle and footer star:** panels are always docked, so the Dock
  button is gone, and the watchlist rail replaces the footer star. The drawing
  toolbar's More menu is replaced by the drawing strip.

## [0.12.2] - 2026-12-01

### Added
- **Indicators overlay:** search every study, Analyze layer and Pine script
  by name or category (Trend, Momentum, Volume, Volatility, Levels,
  Patterns, Fundamentals, Scripts), switch them on, star favorites and edit
  settings, copies and timeframe in one place. Open it from the toolbar,
  Technicals, command search (`indicators`) or a hotkey you assign.
- **Legend controls:** hover an indicator's name on the chart to hide it
  without removing it, open its settings, or remove it. Works for studies
  and Pine scripts.
- **Indicator templates:** templates now save your studies, their settings
  and which Pine scripts are on, as well as the Analyze layers. Rename them
  from the Indicators overlay.
- **Rating by timeframe:** Technicals shows the Analyze rating for 5m, 1h,
  1D and 1W side by side, loaded only while the panel is open and cached per
  symbol.
- **Right-click price menu:** right-click the chart or price axis, or click
  the **+** that appears when you hover the price axis, to add a price alert,
  add a level, start a simulated paper buy or sell limit or stop order at
  that price, or copy the price.
- **More chart display options:** Settings > Chart has session-break lines
  on intraday charts, an inverted price scale, high and low labels on the
  price axis, and chart times in UTC or any named time zone. The scale menu
  has a new **100** scale indexed to the first visible candle.
- **Fundamentals panes:** the Revenue, EPS and P/E studies plot quarterly
  revenue, quarterly EPS and price over trailing-twelve-month EPS as step
  lines under the price, lined up with each report date.
- **Up to eight charts:** a **Grid** menu next to 1 / Side / Stack offers 3
  to 8 charts (1+2, columns, rows, 2×2, 1+3, 1+4, 3×2, 1+6, 4×2), each extra
  chart with its own symbol, range and interval. Crosshairs and Sync link all
  of them, and the grid and each chart's settings are remembered.
- **Scroll back on extra charts:** dragging an extra chart past its first
  candle loads older candles, as on the main chart.
- **Spread and ratio symbols:** type `NVDA/SPY` for a ratio or `AAPL-MSFT`
  for a spread to chart the pair as candles on the main or any extra chart.
  Real tickers with a dash such as BRK-B still open as themselves; news,
  alerts, paper trading and other single-symbol panels say they need one
  real symbol.
- **Named chart layouts:** save the whole chart setup (symbol, range,
  interval, chart type, studies and panes, the chart grid and Pine scripts
  on or off) under a name, then load, rename, overwrite or delete it from
  the toolbar or with `layout <name>` and `save layout <name>` in the
  command search. Layouts are included in Backup.
- **More studies:** Studies adds ATR, ADX, DMI (+DI/-DI), Bollinger %B,
  Bollinger width, Awesome Oscillator, TRIX, TSI, Vortex, Choppiness index,
  historical volatility, Accumulation/Distribution and Correlation in their
  own panes, and DEMA, TEMA, KAMA, Alligator and Williams fractals over the
  price. Correlation measures the symbol against one of the Compare symbols.
- **Study source and chaining:** studies that read one price have a
  **Source** setting (close, open, high, low, hl2, hlc3 or ohlc4). A moving
  average can also take another study as its source, for example a 9 SMA of
  RSI drawn inside the RSI pane.
- **New drawing tools:** the More list adds Fib circles, Fib arcs, Fib
  channel, Gann box, Schiff and modified Schiff pitchforks, trend angle, info
  line, triangle, arc, curve, ABCD and three drives patterns, bars pattern
  and price label.
- **Select several drawings:** Shift-click drawings, or Shift-drag a box
  around them, then drag to move them together, press Delete to remove them,
  or restyle them all at once.
- **Eraser and stay-in-tool:** the eraser deletes any drawing you click or
  drag across, and Ctrl+Z brings it back. **Stay in tool** keeps the drawing
  tool armed after each drawing.
- **Hotkeys for every drawing tool:** each tool in the More list, and the
  eraser, has a hotkey you can set in Settings > Hotkeys > Draw. They are
  unbound by default.
- **Pine labels, lines and boxes:** `label.new`, `line.new` and `box.new`,
  with their `set_*`, `get_*`, `delete` and `copy` calls, draw on the chart.
  Each kind keeps its newest 50 unless `max_labels_count`, `max_lines_count`
  or `max_boxes_count` say otherwise, and the Style tab can hide each kind.
- **Several Pine scripts at once:** indicator scripts live in a saved list,
  and every script that is on draws at the same time, with its own inputs,
  style, pane or overlay and legend entry. Your v0.12.1 script and its
  settings move into the list automatically.
- **Pine editor overlay:** the Scripts category of the Indicators overlay
  opens a full Pine editor with the saved list on the left (new, rename,
  duplicate, delete, on/off) and the code, errors and Settings on the right.
  The Strategy panel can load a strategy from the list and save it back.
- **Pine alerts:** arm any `alertcondition` (or the script's `alert()`
  calls) for the current chart. It fires like a chart alert when the
  condition turns true on the latest bar, while tickr is running.
- **Pine scripts in Backup:** Backup exports and restores your saved Pine
  scripts with their inputs and styles, and the strategy script. Older
  backups still restore.
- **Stop-limit and trailing-stop paper orders:** the paper ticket can place
  stop-limit orders and trailing stops that trail by an amount or a percent.
  They fill bar by bar in replay and from live prices like the other
  simulated orders.
- **Paper account performance:** the paper account shows an equity curve and
  stats: return, win rate, profit factor, max drawdown, average win and loss,
  and Sharpe.
- **Backtest costs and sizing:** rule-based backtests take commission and
  slippage in the same form as the paper account, a starting capital, and
  position sizes as a percent of equity, a fixed cash amount or a fixed
  number of shares.
- **Long and short in one backtest:** pick **Long and short** to give shorts
  their own entry and exit rules; an opposite entry reverses the position.
- **Monthly returns and trade export:** backtest results include a monthly
  returns table, and the trade list exports as CSV.
- **Alpaca paper trading:** with Alpaca keys saved, the Paper view can send
  orders to your Alpaca paper account instead of the local simulation, and
  shows that account's equity, cash, buying power, positions and open
  orders. tickr only ever talks to Alpaca's paper trading host, never live
  trading, and only sends an order when you press the ticket's button.
- **Multi-symbol backtests:** run the same strategy over a typed list of
  symbols or your watchlist and compare one row per symbol with a total.
- **Tray rotation and top mover:** the tray icon can cycle through your
  watchlist on a timer, or show whichever watchlist symbol is moving most
  today. Set it under Settings > Display > Tray or from the tray menu; it is
  off by default.
- **Switch symbols from the tray:** right-click the tray icon and pick any
  watchlist symbol under **Switch symbol**.
- **Floating ticker:** a small always-on-top strip shows your watchlist
  prices and changes. Drag it anywhere and it reopens there; turn it on from
  the tray menu or Settings.
- **Scheduled backup:** tickr can save a backup to a folder you choose, such
  as a OneDrive folder, every day or week, keeping the newest files you ask
  for.
- **Live chart windows:** with Alpaca keys, extra chart windows update from
  the live trade stream instead of every 15 seconds, and go back to polling
  if the stream drops.
- **Type to search:** with the chart focused, typing a letter or digit that
  is not a hotkey opens the symbol search with it already filled in. Most
  letters are hotkeys by default; unbind one in Settings to type it straight
  into search.
- **Per-symbol chart memory:** Settings > Chart > Sessions has **Remember
  interval and type per symbol**. When it is on, each symbol opens with the
  candle interval and chart type it last had (the last 200 symbols are
  kept). It is off by default.
- **Zen mode:** F11 (rebindable) or the `zen` command hides everything but
  the chart and makes the window fullscreen. Esc or F11 leaves it.
- **Save chart image:** the chart's export buttons and the `save image`
  command save the chart as a PNG file, next to the existing copy to
  clipboard.

### Changed
- **Technicals panel:** Analyze results now open in the right dock, like
  Analysts, so the chart keeps its full height. Indicator settings moved to
  the Indicators overlay.
- **One RSI, MACD and moving average list:** Analyze no longer draws its own
  RSI, MACD and moving averages. Any you had on become RSI, MACD, SMA or EMA
  studies with the same lengths; their custom colors are not kept. The
  Analyze score is unchanged.
- **Toolbar:** Options, Ownership, Market, Events and News are icon buttons
  in the same group as Technicals, Analysts and the other panels, and
  extended hours, Replay, Practice and the new Indicators button sit in that
  group too. Each has a themed tooltip with its hotkey.

### Fixed
- The chart's future time axis skips US market holidays and ends half-days
  early, and **Snooze until next open** skips market holidays and long
  weekends.
- Compare lines refresh on the same cadence as the main chart instead of
  going stale after loading.
- Do not disturb and the daily digest follow a daylight saving change as it
  happens instead of after the next window load.
- Extra copies of a study numbered 10 and above are no longer dropped when
  study settings are loaded.

## [0.12.1] - 2026-12-01

### Added
- **Imported candles on the chart:** Settings > Market data has **Import
  candles from CSV…** and a list of imported series with their span and a
  Remove button. Imported 1-, 5- and 15-minute candles now fill the normal
  chart when you scroll back past what the provider serves, also as 30- and
  60-minute candles, so bar replay, paper trading and backtests can use them.
  With extended hours off, only regular-session candles are used. If the
  provider cannot be reached, the chart opens from the import.
- **Backtest date range:** the Strategy panel has **From** and **To** dates.
  Left empty, the test follows the candles on the chart, including history
  you scroll back to. With dates, tickr loads candles at the chart's interval
  from imported CSVs, cached history and the provider, so a strategy can run
  over years of imported intraday candles.
- **Pine Script settings screen:** **Settings…** beside a script opens its
  inputs as fields and toggles, grouped like on TradingView: numbers with
  their limits and steps, checkboxes, option lists, sources, colors, times,
  sessions and timeframes. The indicator's screen also has a **Style** tab to
  hide or recolor each plot, level, shape, fill and background. Values are
  kept apart from the script text, and **Reset to defaults** clears them.
- **Much more Pine Script:** `for`, `while` and `switch`, your own functions,
  tuples from any function, arrays, strings, `var` in blocks, every `input.*`
  type, time, session and timeframe values, `request.security` on the chart's
  symbol at a higher timeframe, and most of the `ta.*`, `math.*`, `str.*`,
  `array.*` and `color.*` libraries. Strategies gain stop, limit and trailing
  orders, `strategy.order` and `cancel`, quantities, pyramiding, commission
  and slippage. Indicators draw per-bar colors, steps, areas, circles and
  crosses, `fill`, `plotshape`, `plotchar`, `plotarrow`, `bgcolor` and
  `barcolor`, and a `strategy()` script can be drawn on the chart too.

### Changed
- **Toolbar:** Technicals, Analysts, Earnings, Stats, Paper, Strategy, Replay
  and Practice are icon buttons with tooltips, the date ranges use the same
  tab control as the layout buttons, and the price scale (Lin, Log, %) is a
  dropdown. Undo, Delete, Magnet, Hide and Objects in the drawing bar are
  icons, and Dock moved to the end of the chart's button strip, after Reset
  zoom.
- **Pine Script speed:** scripts run bar by bar with running totals instead of
  recomputing each window, so a strategy over 200,000 five-minute candles
  takes about a second. Sweeps change input values instead of rewriting the
  script.
- The backtest equity curve is thinned to at most 1,200 points for drawing.

### Not supported in Pine Script
- Labels, lines, boxes and tables are accepted but draw nothing. Types,
  methods, enums, libraries, matrices, maps and `request.security` on another
  symbol or a lower timeframe are reported with their line.

## [0.12.0] - 2026-12-01

### Added
- **Pine Script strategies in Backtest:** the Backtest panel can take a
  strategy written as a Pine Script (v5 or v6) instead of menu rules. tickr
  runs a subset of Pine over the candles on the chart: `strategy()`, inputs,
  variables, `if` / `else`, the history operator, `ta.*` and `math.*`
  functions, and `strategy.entry`, `close`, `close_all` and `exit` with stop
  and limit prices. `input.int` and `input.float` values can be swept like
  rule numbers. Anything outside the subset is reported with its line.
- **Pine Script indicators on the chart:** Technicals has a Pine Script
  indicator editor. An `indicator()` script draws its `plot()` lines,
  histograms and columns and its `hline()` levels on the price when it sets
  `overlay=true`, and in its own pane otherwise. Colors from `color.*`,
  `color.new` and `color.rgb` are used; `fill`, `plotshape`, `bgcolor` and
  labels are ignored, and each plot has one color.
- **More Pine functions:** `ta.rma`, `ta.wma`, `ta.stdev`, `ta.change`,
  `ta.mom`, `ta.roc` and `ta.stoch`.

## [0.11.89] - 2026-11-27

### Added
- **Minute candles in practice:** practice now offers 1-, 5- and 15-minute
  candles. They use the bars tickr has saved from charts you viewed plus what
  the data provider still serves (about a week of 1-minute bars and two months
  of 5- and 15-minute bars), with ranges from the last week to the last five
  years.
- **CSV import for practice:** **Import CSV…** in the practice setup copies
  1-, 5- or 15-minute bars from CSV files, such as Alpaca exports named
  `QQQ_5m.csv`, into tickr. Imported symbols appear under **Imported data**,
  and 15-minute practice can use 5- or 1-minute imports.

## [0.11.88] - 2026-11-19

### Added
- **Animated numbers:** live prices and changes now glide to their new value
  instead of jumping, in the quote header, the extended-hours line and the
  watchlist cards and table. The animation is skipped when the system asks
  for reduced motion.

## [0.11.87] - 2026-11-17

### Added
- **Live updates settings:** Settings → Chart → Live updates can turn live
  candles off, set how often intraday charts refresh (15 seconds to 5 minutes)
  and set how often streamed trades update the price (10 per second to every
  2 seconds).
- **Limits settings:** Settings → Chart → Limits sets the most candles
  scroll-back may load (10,000 to 200,000), the backtest sweep limit (100 to
  2,500 runs) and how many symbols Compare can overlay (2 to 8).
- **Minimum candles for patterns:** Settings → Chart → Patterns sets how many
  candles a chart needs before patterns are detected.

### Changed
- **Chart settings are split into sections:** the Chart tab in Settings now
  expands like Hotkeys into Sessions, Live updates, Limits, Drawings, Dots,
  Alerts, Notifications, Analysis and Patterns. Settings search opens the
  right section.

## [0.11.86] - 2026-11-17

### Changed
- **Live candles:** the forming candle now moves with every quote instead of
  waiting for the next chart refresh. It keeps the highs and lows it reaches,
  and a new candle opens as soon as the interval rolls over. Candles opened
  this way show no volume until the next refresh fills it in.

## [0.11.85] - 2026-11-16

### Changed
- **Chart auto-fit keeps stops and targets in view:** the price axis now
  stretches to include the entry, stop and target of long / short position
  drawings on screen, and paper trading order lines. It refits when you
  release a dragged level.

### Added
- **Compare overlay:** the Compare button on the chart, or `compare spy` in
  search, overlays up to 4 other symbols on the percent scale as coloured lines
  rebased to the first visible bar. `uncompare spy` and `compare off` remove
  them. The list is saved across launches and in Backup.
- **Measured move drawing:** three clicks project the A to B move again from C.
  It is saved per symbol, styled, locked, hidden and undone like the other
  drawings.
- **SMA and EMA studies:** with the usual Timeframe option, so a weekly 20 SMA
  can be drawn as a stepped line on a daily chart.
- **Seasonality pane:** average return and share of positive years for each
  calendar month, as a pane you can move, merge and maximize.
- **S&P 500 screener:** the Screen panel has a Watchlist / S&P 500 switch.
  The S&P 500 loads in batches of 25 with a progress count and a Cancel
  button, keeps results that already arrived, and offers Retry for symbols
  that failed. Fundamentals load only while a fundamentals column or condition
  is in use. Each result has a star to add it to the watchlist.
- **Futures and forex:** search has a Futures filter. Futures (`ES=F`) and
  forex pairs (`EURUSD=X`) show no pre-market or after-hours shading, forex
  has no volume, and forex prices use 4-5 decimals (2-3 for JPY pairs).
  Analysts, Earnings, Financials, Options and Ownership say they are not available for
  them. The Market view lists S&P 500 futures, EUR/USD, USD/JPY and GBP/USD.
- **Options analytics:** a new Analytics tab with the max pain strike, open
  interest by strike, the IV smile and the at-the-money IV term structure.
  Contracts trading more than their open interest (at least 100 contracts) are
  listed and tagged Unusual in the chain.
- **Earnings implied move:** the at-the-money straddle of the first expiry after
  the next report as a +/- $ and % move, next to each past report's actual
  move and their average.
- **Ownership:** a new view with insider transactions, institutional and fund
  holders, and recent SEC filings. Filings stay off until you enter a **SEC
  contact email** in Settings (kept in your settings and Backup; tickr never
  ships one).
- **First-run tour:** a short, skippable walkthrough of search, chart types,
  panels, the watchlist star, alerts and Settings, shown on fresh installs
  only. Replay it with Settings > Display > Show tour or the `tour` command.
- **Crash reports:** Settings > Connections > Save crash reports (off by
  default) saves Rust panics and uncaught UI errors to a `crashes` folder in
  the log folder, newest 10 kept, with a Clear action. Copy diagnostics
  includes the latest report, redacted. Nothing is uploaded.
- **Event alerts:** earnings in N days, ex-dividend in N days, market open,
  market close, relative volume above a level, and a new news headline. They
  share the alert list, saved state, Backup and notifications.
- **Combined conditions:** indicator alerts can join several Strategy
  conditions with AND or OR.
- **Snooze and expiry:** snooze an alert for 1 hour, 4 hours, until the next
  market open or a date and time, and give an alert an optional expiry.
- **Daily digest** notification (Settings, Chart, Notifications; off by
  default): top watchlist movers, upcoming earnings and alerts triggered.
- **Do not disturb hours** (Settings, Chart, Notifications; off by default),
  including overnight ranges. Alerts still check and record Triggered.

### Fixed
- Quotes for symbols whose trading period has no pre or post session (futures,
  forex) now read as open or closed instead of always closed.

## [0.11.84] - 2026-11-14

### Added
- **Candle patterns:** inside bar, bullish and bearish outside bar, dragonfly
  and gravestone doji, three outside up and down, and rising and falling three
  methods. The three methods patterns are continuations and count toward the
  score only after a trend in the same direction; the inside bar is neutral
  and never counts.
- **Chart patterns:** bull and bear pennants, rectangles, rising and falling
  channels, and cup and handle. Each can be turned off in Settings like the
  existing ones and joins the Name the chart pattern quiz.
- **Fair value gaps and liquidity sweeps:** fair value gaps are drawn as two
  lines until price fills them, showing the three most recent unfilled gaps
  per side. A liquidity sweep marks a wick past a swing high or low that closes
  back inside. Both have their own Settings toggles and stay out of the quiz.

## [0.11.83] - 2026-11-13

### Added
- **Opening range signals:** with the Opening range overlay on, the chart
  marks a failed breakout with ✕ and a held retest with ✓, and the tooltip
  names each one. A breakout is a bar closing beyond the range high or low. It
  fails when a bar closes back inside within 3 bars, and a retest holds when a
  later bar's wick comes within 10% of the range height of the level and the
  bar still closes beyond it. Each side is marked once per day.

## [0.11.82] - 2026-11-13

### Added
- **Search and commands:** the search box is now an overlay opened with the
  Search button, `S` or Ctrl+K. Besides symbols it runs commands such as
  `add alert nvda >= 170`, `nvda 5m`, `watch nvda`, `rsi on`, `type renko`,
  `goto 2024-03-15`, `buy 10` and `settings hotkeys`, and shows what a command
  will do before Enter runs it.
- **Undo pill:** after a command that changes something, an Undo button appears
  at the bottom right for four seconds; click it or press Ctrl+Z to revert.

### Changed
- **Header search box** is replaced by the Search button.

## [0.11.81] - 2026-11-13

### Added
- **Full financial statements:** Financials has Income, Balance sheet and Cash
  flow tables next to the Overview, annual or quarterly.
- **Older earnings quarters:** Earnings lists up to twelve quarters; the older
  ones show the reported EPS only.

## [0.11.80] - 2026-11-13

### Added
- **Calls and puts side by side:** the Options chain has a Calls, Puts or Both
  view. Both shows two panes with a divider you can drag, and stacks them when
  the panel is narrow. `U` cycles the three views.
- **Greeks:** a Greeks toggle adds delta, gamma, theta and vega columns,
  estimated with Black-Scholes from the implied volatility.

## [0.11.79] - 2026-11-13

### Added
- **Go to date loads history:** a date before the first loaded candle loads
  older candles until it is reached, and says where history starts when it runs
  out.

### Changed
- **Analysis after scrolling back:** indicator lines cover the older candles,
  while the score, signals, targets and patterns stay computed from the
  range's own candles.

## [0.11.78] - 2026-11-13

### Added
- **Drawing copy, paste and clone:** Ctrl+C and Ctrl+V copy the selected
  drawing, also onto another symbol, and Ctrl+D or the Clone button duplicates
  it in place.
- **Visible on intervals:** a drawing can be limited to minute, hour, day or
  week and month charts.

### Changed
- **Line width** goes from 1 to 8 px.
- **Undo and redo** also work with Cmd on macOS.

## [0.11.77] - 2026-11-13

### Added
- **More drawing tools:** Gann fan, Fib fan, Fib time zones, ellipse, polyline,
  brush and icon stamps in the More menu, saved per symbol and listed in
  Objects like the other tools.

## [0.11.76] - 2026-11-13

### Added
- **Point of control and value area:** the visible-range, session and range
  volume profiles draw a POC line and dashed value area high and low lines, and
  shade the bins inside the value area. Value area % (50 to 95, default 70) and
  a Show POC and value area toggle are under Indicator settings.

## [0.11.75] - 2026-11-13

### Added
- **Strategy functions:** rules and indicator alerts can use `macd`,
  `macd_signal`, `macd_hist`, `bb_upper`, `bb_mid`, `bb_lower`, `stoch_k`,
  `stoch_d`, `wma`, `hma`, `vwma`, `stochrsi`, `aroon_up`, `aroon_down`, `cmf`,
  `roc`, `cci`, `mfi`, `willr`, `adx`, `supertrend`, `donchian_high` and
  `donchian_low`. Arguments left out use the study defaults.
- **Short backtests:** a Direction choice runs the rules short, with the
  stop-loss above the entry and the take-profit below.

### Changed
- **Parameter sweep** finds every number inside a function, not only the first.

## [0.11.74] - 2026-11-13

### Added
- **Study instances and timeframes:** Indicator settings can add more copies of
  a study, each with its own parameters and pane or overlay, and give each copy
  a higher timeframe than the chart. Higher-timeframe values use only the
  candles revealed so far, also in replay. RSI and MACD are available as
  studies next to the Analyze panes.

### Changed
- **Study legends** show each study's own settings, for example
  "Williams %R 14".

## [0.11.73] - 2026-11-13

### Added
- **More studies:** WMA, Hull MA, VWMA, ZigZag and a linear regression channel
  over the price, and Stoch RSI, Aroon, CMF and ROC in their own panes. Their
  parameters are under Indicator settings and they are saved and included in
  Backup like the other studies.

## [0.11.72] - 2026-11-12

### Added
- **Drawing management and new drawing tools:** an Objects list shows every
  drawing on the chart and can select, scroll to, hide, lock, rename and
  delete each one, with hide, lock and delete all. Hidden and locked states are
  saved, also in replay and practice. A drawing's style can be saved as the
  default for its tool or as a named template. New tools: Elliott impulse and
  correction waves, XABCD harmonic patterns with their ratios, head and
  shoulders with neckline, arrow up/down markers and text callouts.

### Changed
- **Locked drawings:** a locked drawing is no longer selected by clicking it on
  the chart; select or unlock it from the Objects list.

## [0.11.71] - 2026-11-12

### Added
- **More chart types:** Range bars, Line break, Kagi and Point & Figure join
  the Chart type menu, with box size, reversal and line count settings beside
  it. They are rebuilt from the candles on screen, so replay and practice never
  show future data.

## [0.11.70] - 2026-11-12

### Added
- **Deeper screener:** build filters from any number of conditions on price,
  volume, relative volume, gap, performance (1W to 1Y and YTD), 52-week
  high/low distance, ATR %, RSI, price vs SMA 20/50/200, MACD, market cap,
  P/E, EPS, dividend yield, revenue growth, profit margin, beta and sector.
  Choose and sort result columns; columns persist, and existing saved filters
  keep working.

## [0.11.69] - 2026-11-12

### Added
- **Study settings and new indicators:** Ichimoku, Supertrend, Stochastic and
  pivot points have configurable parameters under Indicator settings, with a
  pivot type (classic, Fibonacci, Camarilla or Woodie), saved with Backup. New
  studies: Keltner channels, Donchian channels and Parabolic SAR over the
  price, and CCI, Williams %R and MFI in their own panes.

## [0.11.68] - 2026-11-12

### Added
- **Backtest report depth:** the report charts an equity curve with a drawdown
  strip and hover readout, and adds profit factor and an annualized Sharpe
  ratio. A parameter sweep runs the rules across a from/to/step grid of one or
  two numbers (up to 400 runs) into a sortable table, plus a heatmap for two
  parameters. Clicking a result applies those values.

## [0.11.67] - 2026-11-12

### Added
- **Chart pattern recognition:** technical analysis finds head and shoulders
  (and inverse), double and triple tops and bottoms, ascending, descending and
  symmetrical triangles, bull and bear flags, and rising and falling wedges.
  They are drawn with necklines or trendlines, explained on hover and listed in
  Technicals; click one to jump to it. Settings > Chart > Technical analysis
  chooses which patterns to detect and what the chart shows. Practice adds a
  "Name the chart pattern" quiz.

### Changed
- **Auto analyze:** "Keep analysis on" is now called Auto analyze and is also
  in Settings. It runs the local analysis only, never the AI.

## [0.11.66] - 2026-11-12

### Added
- **Candle pattern trainer:** Practice has a quiz mode: name the highlighted
  pattern from four choices, or call the next move up or down, with a session
  score and streak. Hovering a pattern marker explains what it is. The detector
  finds 11 more patterns: marubozu, tweezer top and bottom, spinning top, three
  inside up and down, kicker and abandoned baby.

## [0.11.65] - 2026-11-12

### Added
- **Practice stats and journal:** the Practice view summarises saved runs with
  trades, win rate, average R, expectancy, profit factor and win/loss streaks,
  broken down by symbol and by tag. A filterable trade history lets each trade
  carry tags (such as a setup name) and a note. R is the return divided by the
  14-bar ATR at the decision candle.

## [0.11.64] - 2026-11-12

### Added
- **Multi-timeframe replay:** change the candle interval during bar replay to
  zoom in or out on the same moment. A higher-timeframe candle that is still
  forming is built from the finer candles revealed so far, never its final
  close. The split layout stays on in replay, and the second chart follows the
  same moment on its own interval.

## [0.11.63] - 2026-11-12

### Fixed
- **Right panel at minimum width:** Options is split into Calls / Puts and
  Strategy subtabs, Events controls wrap instead of hiding, and Earnings and
  Analysts stack their two sections. Earnings shows the days until the next
  report.

## [0.11.62] - 2026-11-12

### Added
- **Financials chart animation:** switching between Annual and Quarterly grows
  the bars from the baseline, wipes the margin lines in and fades the table.
  Reduced-motion settings turn it off.

## [0.11.61] - 2026-11-12

### Added
- **R:R reward multiple:** Settings > Chart > Drawings sets the target of the
  R:R drawing as a multiple of the risk (0.1 to 20, default 2). It applies to
  every R:R drawing and is included in settings backups.

## [0.11.60] - 2026-11-12

### Added
- **Drawing in Replay and Practice:** the drawing toolbar and draw keybinds
  work in both modes. These drawings are temporary: they never touch your
  saved drawings, and they clear when replay exits or a new practice exercise
  starts. Your saved drawings stay hidden there as before.
- **Saved practice runs:** a finished exercise has a "Save run" button. Saved
  runs (candles, trade, result and drawings) are listed in the Practice setup
  panel, newest first, with Open and Delete. An opened run shows the full
  chart, and drawing edits are saved back to it. Up to 200 runs are kept in
  `practice.json` next to the settings file.

## [0.11.59] - 2026-11-12

### Added
- **Scroll into blank space:** the chart pans right until three bars remain,
  up to 200 future bars, so there is room to draw ahead of price. The right
  arrow key steps the crosshair into that space.

## [0.11.58] - 2026-11-12

### Changed
- **Faster zoomed-out charts:** when bars are narrower than a pixel, candles,
  volume and indicator lines are drawn once per pixel column (high to low)
  instead of once per bar. Normal zoom looks the same.

## [0.11.57] - 2026-11-12

### Changed
- **Faster zoomed-in charts:** with many bars loaded, each redraw now walks
  only the bars on screen instead of every loaded bar, so panning, zooming and
  moving the crosshair stay smooth with indicators on.

## [0.11.56] - 2026-11-12

### Fixed
- **Indicators on older days:** on 1D, after scrolling back to load earlier
  days, moving averages, Bollinger bands, VWAP, the opening range, levels, RSI,
  MACD and the volume average are drawn on every loaded day instead of only the
  latest one. VWAP restarts each day.

## [0.11.55] - 2026-11-12

### Added
- **Reset all keybinds:** Settings, Hotkeys, General has a "Reset to defaults"
  button that restores every keybind and the show/hide hotkey.

### Fixed
- The Display tab's "Reset to defaults" button follows the theme instead of
  showing as a native button. Disabled reset links are dimmed and show a focus
  ring.

## [0.11.54] - 2026-11-12

### Added
- **Custom intervals:** the interval picker adds 2m, 3m, 10m, 45m, 2h, 3h, 4h,
  2D and 3D, plus a Custom field for any length such as `45m`, `4h`, `2D` or
  `3W`. They are built from native bars: intraday buckets start at the session
  open (the last one of a day can be short), day buckets count trading days
  from the start of the year. Lengths you use are remembered. Scroll-back,
  drawings, the future axis, analysis and background alerts work on them.

## [0.11.53] - 2026-11-12

### Added
- **Future time axis:** charts keep 3 empty bars right of the last candle and
  pan further into the future (up to half the view, 200 bars at most), with
  time labels and the crosshair continuing there. The Ichimoku cloud is drawn
  26 bars ahead, and drawings, fib extensions, R:R targets and notes can be
  placed in or extend into the future. Line alerts value such lines the same
  way on screen and in the background. Future bar times skip weekends and
  closed hours, not holidays.

## [0.11.52] - 2026-11-12

### Added
- **Real-time watchlist and alerts with Alpaca:** with Alpaca keys set, the
  watchlist and price alerts use Alpaca prices in one batched request, like
  the chart already did. Other symbols and any Alpaca error fall back to
  Yahoo.
- **Deeper intraday history:** scrolling a chart left pages older bars in from
  Alpaca, past Yahoo's 30 and 60 day caps (1m stays limited by the chart's
  20,000 candle cap).
- **Local history cache:** intraday bars you load are kept on disk (20,000
  bars per series, 40 series) and fill in when you scroll back past what the
  source still serves. Settings > Market data has **Clear cached history**.

### Fixed
- Regular-hours filtering of Alpaca bars uses the New York offset of each
  bar's date, so history across a daylight-saving change is cut at 9:30 to
  16:00.

## [0.11.51] - 2026-11-12

### Added
- **Pane control:** each chart pane has buttons to move it up or down, merge
  it into the pane above (or split it again) and maximize it; Escape or the
  same button restores. Merged studies share a pane on their own scales. A
  toolbar button cycles a left price scale: off, same as right, or percent
  change from the first visible bar. The layout is saved and in Backup.

### Changed
- The Stochastic and OBV panes show axis labels.

## [0.11.50] - 2026-11-12

### Added
- **Background chart alerts:** Settings > Chart > Chart alerts has "Check
  indicator and drawing alerts in the background" (off by default). When on,
  every indicator and drawing alert is checked for its own symbol and interval
  while tickr runs, even from the tray: once per bar for 1m, 5m and 15m, and
  every 15 minutes for longer intervals. The main window then stays loaded
  when minimized or closed. The Alerts panel shows which alerts are checked in
  the background.

## [0.11.49] - 2026-11-12

### Added
- **Chart notes:** pin a note to a bar with the Note tool in the drawing
  toolbar or `` ` `` (rebindable). Hover the marker to read it, click to edit
  the text and color or delete it. Notes stay on their candle across intervals
  and are listed per symbol in the Alerts panel, where a click scrolls the
  chart to the note. They are saved with drawings and included in Backup.

## [0.11.48] - 2026-11-12

### Fixed
- **Restart state:** the drawing toolbar's Hide toggle and the Technicals
  "Indicator settings" section now come back as you left them, and both are in
  Backup. Drawings, studies, indicator settings and magnet were already
  restored.

## [0.11.47] - 2026-11-12

### Added
- **Market heatmap:** the Market view has a Heatmap mode covering the S&P 500,
  grouped by sector, with tiles sized by market cap and colored by day change.
  Filter to one sector, hover for details and click a tile to chart it. The
  constituent list ships with the app.

## [0.11.46] - 2026-11-12

### Added
- **Chart windows:** open the current symbol in its own window with the
  button beside 1 / Side / Stack or `=` (rebindable). Each window keeps its own
  symbol, interval and view, and closing one leaves the main window and tray
  alone. Extra windows poll quotes every 15 s.

## [0.11.45] - 2026-11-12

### Fixed
- **Backup** now includes indicator alerts, theme colors and fonts, study
  toggles and the magnet setting. Older backup files still import and leave
  those untouched.

## [0.11.44] - 2026-11-12

### Changed
- **Economic calendar importance:** every release gets a High, Medium or Low
  rating from a curated table of release names (Yahoo gives none), shown as a
  three-bar marker on each row. The Key toggle is now a High / Medium+ / All
  filter; a saved Key filter becomes High. Non-US releases rate one level
  below the US one.

## [0.11.43] - 2026-11-12

### Added
- **Market hotlists:** the Market view lists up to 25 names for gainers,
  losers, most active, gap up, gap down, 52-week highs and 52-week lows,
  replacing the top-5 gainers and losers. The gap and 52-week lists rank
  within Yahoo's top gainers, losers and most-active names.

## [0.11.42] - 2026-11-12

### Changed
- **Drawing toolbar:** the tool buttons (Cursor, Level, Trend, Text, Ruler,
  Pen, Box, Ray, Fib, R:R, AVWAP) are icons, with the tool name in the themed
  tooltip on hover.

## [0.11.41] - 2026-11-12

### Changed
- **Watchlist cards** show the price and the % change on two lines instead of
  side by side.

## [0.11.40] - 2026-11-11

### Added
- **Colors:** Settings > Display lists every theme color (interface,
  gain/loss, chart grid, crosshair and every overlay and marker), each with
  the color picker and its own Reset. **Reset to defaults** at the top of
  Display clears them all.

## [0.11.39] - 2026-11-11

### Changed
- **Alerts** open from a bell next to the watchlist star, as an overlay with
  the same animation as Settings, instead of a tab on the right. `P` toggles
  it, and Escape or a click outside closes it. The bell shows how many alerts
  the symbol has.

## [0.11.38] - 2026-11-11

### Changed
- **Financials** moved into the **Stats** tab, below the statistics, and the
  separate Financials tab is gone.

## [0.11.37] - 2026-11-11

### Changed
- The stock overview slides open and closed when you show or hide it.

## [0.11.36] - 2026-11-11

### Fixed
- Opening, switching or closing a tab on the right (and Technicals, Paper
  or Strategy below the chart) no longer rebuilds the chart and the rest of
  the screen.

## [0.11.35] - 2026-11-11

### Added
- **Stock overview:** drag the right edge of the left panel to resize it, and
  hide or show it with the new toolbar button or `\` (rebindable).

### Fixed
- **Windows:** the release binary is no longer stripped and size-optimised.
  Microsoft Defender flagged the v0.11.34 build as
  `Trojan:Win32/Bearfoos.A!ml` and removed it.

## [0.11.34] - 2026-11-11

### Changed\n- Text boxes share the look of the symbol search box, and dropdowns the look\n  of the calendar country menu.

## [0.11.33] - 2026-11-11

### Added\n- **Theme colors:** a main (accent) and sub (background) color in Settings >\n  Display, chosen in a themed color picker.\n- **Fonts:** pick the text font and the number font.

## [0.11.32] - 2026-11-11

### Added\n- **Settings search:** a search box beside the Settings title suggests\n  settings by name, opens the chosen one and flashes it.

## [0.11.31] - 2026-11-11

### Changed\n- The list under the search box slides open on focus and shut on blur.

## [0.11.30] - 2026-11-11

### Changed\n- Settings keeps one size and scrolls inside; sections slide in and the Hotkeys\n  categories fold open and shut.

## [0.11.29] - 2026-11-11

### Added\n- **Scroll back:** pan past the left edge of the chart to load older candles.\n\n### Changed\n- Every candle interval can be picked at any time; tickr moves to the nearest\n  range that supports it.

## [0.11.28] - 2026-11-11

### Added\n- **Docked panels:** the watchlist and research panels open in a resizable\n  column beside the chart. The Dock button in the toolbar turns this off.

## [0.11.27] - 2026-11-11

### Added\n- **Indicator and drawing alerts:** alert on a Strategy condition such as an\n  RSI or moving-average cross, or on a close through a trendline. Checked\n  while that symbol and interval are on the main chart.

## [0.11.26] - 2026-11-11

### Added\n- **Order lines:** open simulated orders and their stop-loss and take-profit\n  are drawn on the chart; drag a line to change its price.

## [0.11.25] - 2026-11-11

### Added\n- **Go to date:** jump the chart to a date within the loaded range.\n- **Session volume profile** study and a **Volume profile (range)** drawing.

## [0.11.24] - 2026-11-11

### Added\n- **Studies:** Stochastic, Ichimoku, Supertrend, OBV and pivot points, toggled\n  from the Technicals tab and drawn without running Analyze.

## [0.11.23] - 2026-11-11

### Added\n- **More drawing tools:** parallel channel, vertical line, horizontal ray,\n  arrow, price range, date range, Fibonacci extension and pitchfork, in the\n  More menu of the drawing toolbar.

## [0.11.22] - 2026-11-11

### Added\n- **Drawing style:** select a drawing to set its color, width and dash, or lock\n  it against moves and deletion.\n- **Magnet:** snaps drawing points to the open, high, low or close.\n- **Hide drawings:** hides every drawing until toggled back.

## [0.11.21] - 2026-11-11

### Added\n- **Chart types:** Area, Baseline, Hollow candles, Bars, Heikin Ashi and Renko\n  join Line and Candles in a Chart type menu.\n\n### Changed\n- `C` cycles through every chart type.

## [0.11.20] - 2026-11-11

### Added\n- **Manual price scale:** drag the price axis to stretch or compress it. The\n  scale then stays locked while you pan and zoom; double-click the axis for\n  auto.

## [0.11.19] - 2026-11-11

### Added\n- **Live legend:** indicator labels on the chart show their values at the\n  crosshair, or at the latest bar on screen when nothing is hovered.

## [0.11.18] - 2026-11-11

### Added
- **Hotkey sections:** Hotkeys in Settings expands into General, Chart, Draw,
  Indicators, Panels, Options and Watchlist, each on its own page.
- **Themed dropdowns:** every dropdown opens a themed menu with a gliding
  highlight in place of the system popup.
- **Themed tooltips:** the first waits a moment, then its neighbours open at once.

### Changed
- Segmented controls slide a thumb between options, chip rows nudge apart around
  the chosen chip, and checkboxes fill and draw their tick.
- Drawing tool hotkeys are listed under Draw, not Chart.

## [0.11.17] - 2026-11-11

### Added
- **Alerts at key levels:** one-click price alerts in Technicals for the opening
  range, prior-day and premarket highs and lows.

### Changed
- Alerts on the selected symbol are checked on every streamed Alpaca trade.

## [0.11.16] - 2026-11-11

### Added
- **Drawing tools:** box, ray, Fibonacci retracement, long / short position with
  a 2R target, and anchored VWAP, each with a rebindable hotkey.

## [0.11.15] - 2026-11-11

### Added
- **Bracket orders** in Paper trading: an optional stop-loss and take-profit are
  placed when the entry fills, and filling one cancels the other.

## [0.11.14] - 2026-11-11

### Added
- **Position size calculator** in Paper trading: account size, risk %, entry and
  stop give the share count, amount at risk and 2R target.

## [0.11.13] - 2026-11-11

### Added
- **Backtester session terms and stop entries:** `time`, `vwap`, `atr(n)`,
  `or_high(minutes)`, `or_low(minutes)`, day and prior-day levels, plus an
  optional entry stop price that fills where a bar breaks the level.

## [0.11.12] - 2026-11-11

### Changed
- **Settings** has a left menu that switches between Display, Hotkeys, Chart,
  Market data, AI, Backup and Connections.

## [0.11.11] - 2026-11-11

### Added
- **Indicator hotkeys:** `6` to `9` toggle the opening range, key levels,
  volume average and volume profile; rebind them under Indicators in Settings.

## [0.11.10] - 2026-11-11

### Added
- **Candle countdown** on live intraday charts: time left until the forming
  candle closes.

## [0.11.9] - 2026-11-11

### Added
- **VWAP bands**, a **volume profile** overlay and an **ADX 14** reading in
  Technicals.

## [0.11.8] - 2026-11-11

### Added
- **Volume average** line over the volume bars (20 bars by default) and a
  **Relative volume** reading in Technicals.

## [0.11.7] - 2026-11-11

### Added
- **Key levels** overlay in Technicals for intraday charts: the prior day's high
  and low and today's premarket high and low, labeled on the chart. Off by default.
- The opening range is shaded as a box between its high and low.

## [0.11.6] - 2026-11-11

### Changed
- **Indicators stay on the chart** after the Technicals tab is closed, including
  in Paper trading and Strategy, and `Z` analyzes or re-analyzes from those views.

## [0.11.5] - 2026-11-11

### Added
- **Resizable Technicals panel:** drag the border above it (or focus it and press
  ↑ / ↓) to change its height; double-click resets. The height is remembered.

## [0.11.4] - 2026-11-11

### Added
- **Opening range** overlay in Technicals for intraday charts: the high, low and
  midpoint of the first 1 to 240 minutes of each regular session (15 by
  default), with optional extension targets above and below. Off by default.

## [0.11.3] - 2026-11-10

### Added
- **Strategy backtesting** ([#102](https://github.com/joezhuo2/tickr/issues/102)):
  a Strategy panel (`.`) runs entry and exit rules over the loaded chart. Build
  conditions from menus or type expressions with price fields, `sma`, `ema`,
  `rsi`, `crosses_above`, `crosses_below`, comparisons, arithmetic and
  `and` / `or` / `not`. Fills at the next candle's open with optional stop-loss
  and take-profit. The report shows each trade, win rate, total return, max
  drawdown, average trade and buy-and-hold, with trades marked on the chart.
- **Watchlist table** with optional columns: analysis score, RSI (14), days to
  earnings and an estimated IV rank. Column choices are saved.
- **Calendar tab** in the Events panel that puts your watchlist's earnings and
  ex-dividend dates next to macro releases by day.
- **Backup**: export and import settings, watchlists, groups, drawings, alerts,
  screens, keybinds and indicator presets as JSON from Settings.

### Fixed
- The chart no longer stays on the loading skeleton after opening the app
  until the range is changed ([#152](https://github.com/joezhuo2/tickr/issues/152)).

## [0.11.2] - 2026-11-05

### Added
- **Random historical practice** ([#115](https://github.com/joezhuo2/tickr/issues/115)):
  pick a watchlist group, candle interval and date range, and tickr picks a
  random symbol and start point (volatile periods about one time in three). It
  shows the preceding candles with the future hidden, and you choose Long, Short
  or Skip. Entries fill at the next candle's open, and you can close at a
  revealed close. Ending the exercise reveals the result card (return, bars
  held, Skip comparison) with entry and exit markers. Everything is labelled
  Simulated. Indicators and analysis use only revealed candles, and live quotes,
  news, earnings and analyst targets are hidden during practice.

## [0.11.1] - 2026-11-05

### Added
- **Paper trading** ([#101](https://github.com/joezhuo2/tickr/issues/101)):
  simulated market, limit and stop orders with long and short positions,
  commission and slippage settings, buying-power checks, realized and
  unrealized P&L, a trade history and fill markers on the chart. The live
  account is saved to paper.json. During bar replay a separate session-only
  account fills at the next revealed bar's open and steps back with the replay.
  Everything is labelled Simulated. Live market orders are only allowed in the
  regular session with a fresh quote.

## [0.11.0] - 2026-11-05

### Added
- **Bar replay** ([#100](https://github.com/joezhuo2/tickr/issues/100)): reveal
  the chart one candle at a time from a chosen start date, with play/pause,
  step forward and back, and playback speed. Indicators and analysis use only
  revealed candles. The live quote, news, earnings, analyst targets and other
  forward-looking panels are hidden or disabled while replay is on, and pan and
  zoom cannot show unrevealed candles. The replay hotkey is rebindable (default
  Y), with Space, Left, Right and Escape for playback controls. Nothing about
  replay is saved.

## [0.10.22] - 2026-11-05

### Added
- **Two synchronized charts** ([#95](https://github.com/joezhuo2/tickr/issues/95)):
  optional second chart pane, side by side or stacked, with its own symbol and
  range. Crosshair time is linked across both charts, and an optional sync
  toggle moves both to the same time window. The layout is saved; the default
  stays a single chart.

## [0.10.21] - 2026-11-05

### Added
- **Pen drawing tool** ([#139](https://github.com/joezhuo2/tickr/issues/139)):
  draw freehand strokes on the chart. Strokes are anchored to time and price,
  saved per symbol, and can be selected, erased and undone like other drawings.
  The hotkey is rebindable (default 5), there is a toolbar button, and pen mode
  stays on until Escape.

## [0.10.20] - 2026-11-04

### Added
- **Chart session controls** ([#110](https://github.com/joezhuo2/tickr/issues/110)):
  show or hide extended-hours candles on the chart independently of the tray
  quote setting, shade pre- and post-market sessions, and show chart times in
  exchange or local time. Defaults match previous behavior.

## [0.10.19] - 2026-11-04

### Added
- **Symbol search controls** ([#108](https://github.com/joezhuo2/tickr/issues/108)):
  filter results by asset type and exchange, exact ticker matches rank first,
  each result shows exchange, currency (when known) and instrument type, and
  search returns up to 20 results. Typing a ticker and pressing Enter still
  opens it directly.

## [0.10.18] - 2026-11-04

### Added
- **Alert actions** ([#107](https://github.com/joezhuo2/tickr/issues/107)):
  edit an alert's direction and level in place, duplicate an alert, click its
  ticker to open the chart, filter by All, Armed, Triggered or Paused, and see
  the trigger price and time on triggered alerts.

## [0.10.17] - 2026-11-04

### Changed
- **Data freshness labels** ([#105](https://github.com/joezhuo2/tickr/issues/105)):
  the footer shows source, quote time, chart time and known delay separately
  instead of a plain Live. Quote and chart are marked stale independently, with
  a note beside the affected content. Live only shows when the quote is recent
  and the market is open, and delay shows as unknown when the source does not
  say.

## [0.10.16] - 2026-11-04

### Added
- **Options strategy builder** ([#99](https://github.com/joezhuo2/tickr/issues/99)):
  add long or short legs from the chain, start from eight presets (long call,
  long put, covered call, bull call spread, bear put spread, straddle,
  strangle, iron condor), and see the expiration payoff diagram with
  break-evens, max profit and loss, and net debit or credit. Up to three saved
  strategies can be overlaid to compare.

## [0.10.15] - 2026-11-04

### Added
- **Watchlist heatmap** ([#98](https://github.com/joezhuo2/tickr/issues/98)):
  toggle the watchlist between cards and a heatmap. Tiles are colored by day
  change and sized by move magnitude, respect group tabs, and the choice is
  saved.

## [0.10.14] - 2026-11-04

### Added
- **Broader calendars** ([#93](https://github.com/joezhuo2/tickr/issues/93)):
  economic events get week navigation plus country and importance filters
  (saved). A new Watchlist dates tab lists upcoming earnings and ex-dividend
  dates for starred symbols.

### Changed
- Event ids now include country, so cached AI event analyses regenerate once.

## [0.10.13] - 2026-11-04

### Added
- **Financials tab** ([#92](https://github.com/joezhuo2/tickr/issues/92)):
  revenue, net income, gross, operating and net margins, and free cash flow
  history, annual or quarterly, with a trend chart and table.

## [0.10.12] - 2026-11-04

### Added
- **Watchlist screener** ([#91](https://github.com/joezhuo2/tickr/issues/91)):
  filter watchlist symbols by RSI(14), price above or below SMA 20, 50 and 200,
  and daily change %, with saved named filters.

## [0.10.11] - 2026-11-04

### Added
- **Watchlist sorting**: the watchlist can be sorted by price, change or volume,
  and your choice is saved.

## [0.10.10] - 2026-11-04

### Added
- **Connections panel** ([#111](https://github.com/joezhuo2/tickr/issues/111)):
  Settings > Connections shows quote, news and AI status, the last success and a
  readable error, with Retry for each. Copy diagnostics copies app and OS
  versions, the log folder and connection details with credentials, the AI base
  URL and your home folder redacted.

## [0.10.9] - 2026-11-04

### Added
- **AI connection test and provenance** ([#112](https://github.com/joezhuo2/tickr/issues/112)):
  Settings gains Test connection, which saves and checks each configured model.
  News labels each tone AI or Keyword, with the model and generation time on
  hover. Event analysis shows its model and generation time, and Regenerate
  requests a fresh one.

### Removed
- The Show button beside the AI key, which had nothing to show since v0.10.6.

## [0.10.8] - 2026-11-04

### Added
- **Drawing hotkeys** ([#129](https://github.com/joezhuo2/tickr/issues/129)):
  `1` to `4` pick the level, trendline, text and ruler tools, and pressing a
  tool's key again returns to Cursor. Rebind them in Settings.

## [0.10.7] - 2026-11-04

### Added
- **Candle length hotkey** ([#130](https://github.com/joezhuo2/tickr/issues/130)):
  `I` cycles the candle length through Auto and each length the current range
  allows. Rebind it in Settings.

## [0.10.6] - 2026-11-04

### Security
- **AI key stays out of the page:** the saved API key is no longer sent to the
  Settings page. The field shows "Key saved", leaving it blank keeps the key, and
  a new Clear button removes it.

## [0.10.5] - 2026-11-04

### Added
- **Recent symbols and history** ([#104](https://github.com/joezhuo2/tickr/issues/104)):
  the empty search box lists the last 10 symbols viewed. Back and Forward buttons
  or `Alt+←` and `Alt+→` step through this session's symbols, and `B` toggles
  between the last two.

## [0.10.4] - 2026-11-04

### Changed
- **Refresh follows the panel on screen** ([#106](https://github.com/joezhuo2/tickr/issues/106)):
  Refresh now also reloads News, Earnings, Stats, Analysts, Events, Market,
  Options or the Watchlist cards when they are open. The bottom bar reports
  success or the error for that panel, and a failed refresh keeps what was
  already shown.

## [0.10.3] - 2026-11-04

### Added
- **Display settings** ([#109](https://github.com/joezhuo2/tickr/issues/109)):
  Settings can force a light or dark theme, enlarge text up to 150%, and switch
  gain and loss to a blue and orange pair that also applies to the tray badge.
  Candle tooltips gain a direction arrow, so gain and loss never rely on color
  alone.

## [0.10.2] - 2026-11-04

### Added
- **Background refresh modes** ([#113](https://github.com/joezhuo2/tickr/issues/113)):
  Settings offers Balanced, the existing cadence, and Low-power, which slows
  updates while the window is hidden. Quotes refresh promptly after system wake,
  network recovery or showing the window. Armed alerts keep their 15-second
  cadence in both modes.

## [0.10.1] - 2026-11-04

### Added
- **Price scale hotkey** ([#119](https://github.com/joezhuo2/tickr/issues/119)):
  the `L` key cycles the chart through Lin, Log and %. It can be rebound in
  Settings.

## [0.10.0] - 2026-11-04

### Added
- **Chart drawings** ([#86](https://github.com/joezhuo2/tickr/issues/86)):
  a toolbar on the chart places horizontal levels, trendlines and text, and a
  ruler measures price, percent, bars and time. Drawings are saved per symbol
  and can be moved, deleted, undone and redone.

## [0.9.11] - 2026-11-04

### Added
- **Optional Alpaca market data** ([#97](https://github.com/joezhuo2/tickr/issues/97)):
  Settings can switch the selected stock's quotes and candles to Alpaca with
  your own keys, on the IEX or SIP feed, with live trades over a WebSocket
  stream. Yahoo stays the default and takes over if Alpaca fails. The footer
  shows the source in use. The watchlist and alerts still use Yahoo.

## [0.9.10] - 2026-11-04

### Added
- **Watchlist news feed** ([#96](https://github.com/joezhuo2/tickr/issues/96)):
  News can now combine headlines across the watchlist or a named group, merge
  duplicate stories, and filter by ticker, publisher or topic.

## [0.9.9] - 2026-11-03

### Added
- **Logarithmic and percentage scales** ([#90](https://github.com/joezhuo2/tickr/issues/90)):
  a Lin, Log and % control beside Line and Candles changes the price axis. The
  percentage scale rebases to the first visible candle as you pan and zoom. The
  choice is saved.

## [0.9.8] - 2026-11-03

### Added
- **Configurable indicators** ([#88](https://github.com/joezhuo2/tickr/issues/88)):
  moving averages, Bollinger Bands, VWAP and RSI now have editable lengths,
  colors and visibility, saved across restarts and in named presets. MACD joins
  as an optional lower pane. Shown analysis recalculates when candles refresh,
  and "Keep analysis on" runs it automatically. The composite score still uses
  the standard lengths, so display edits never change it.

## [0.9.7] - 2026-11-03

### Added
- **Independent candle intervals** ([#85](https://github.com/joezhuo2/tickr/issues/85)):
  a picker beside the range tabs sets candle resolution separately from the
  visible period, limited to combinations Yahoo supports. Auto keeps the old
  default for each range, and a saved interval resets to Auto when a range does
  not support it.

## [0.9.6] - 2026-11-03

### Added
- **Richer alerts** ([#81](https://github.com/joezhuo2/tickr/issues/81)):
  alerts can follow a day move %, a move since armed %, or a trailing
  percentage or amount from the high or low since arming. They can also be
  recurring with a cooldown, and limited to the regular session. Existing
  alerts keep working as one-shot price alerts.

## [0.9.5] - 2026-11-03

### Fixed
- **News tab closes on a second click** ([#80](https://github.com/joezhuo2/tickr/issues/80)):
  clicking News while News is open returns to the chart, as the `N` key and the
  Market, Events and Options tabs already do.

## [0.9.4] - 2026-11-03

### Added
- **Watchlist group hotkey** ([#84](https://github.com/joezhuo2/tickr/issues/84)):
  `G` (rebindable in Settings) cycles the Watchlist tabs, All then each group
  in order, then back to All. It opens the Watchlist if it is closed.

## [0.9.3] - 2026-11-01

### Added
- **A model per AI feature** ([#75](https://github.com/joezhuo2/tickr/issues/75)):
  Settings > AI has optional News model and Events model fields, saved to
  `.env.local` as `TICKR_AI_NEWS_MODEL` and `TICKR_AI_EVENTS_MODEL`. A blank
  field uses Model, which now acts as the master model, so existing setups work
  unchanged. Setting only a feature's model is enough to turn AI on for that
  feature.

## [0.9.2] - 2026-11-01

### Changed
- **Events from Yahoo, analyzed on click** ([#74](https://github.com/joezhuo2/tickr/issues/74)):
  the Events panel now lists the next 7 days of US economic releases straight
  from Yahoo's economic calendar, grouped by day with the actual, expected and
  prior figures. Opening it no longer needs or calls AI. Clicking an event
  runs the AI analysis for that event only (summary, plus affected stocks and
  sectors with score, confidence and reasoning), cached for 6 hours and redone
  once the actual figure is released.

## [0.9.1] - 2026-11-01

### Changed
- **Tray icon toggles the window** ([#76](https://github.com/joezhuo2/tickr/issues/76)):
  left-clicking the tray icon while the window is open and focused now closes
  it the same way the hotkey does (minimize, or hide/unload on macOS). If the
  window is open but behind other windows, the click brings it to the front.

## [0.9.0] - 2026-11-01

### Added

- **Upcoming market events** ([#72](https://github.com/joezhuo2/tickr/issues/72)):
  a new Events panel (header button, or `K`) lists market-moving events for the
  next 7 days with date, time and a positive, negative or neutral tone. The
  list is generated by the configured AI endpoint from current Yahoo market
  headlines and cached on disk for 6 hours; the Refresh button regenerates it.
  Clicking an event shows its details in an expandable summary, plus the
  affected stocks and sectors, each with a score, confidence and expandable
  reasoning.

## [0.8.16] - 2026-10-30

### Added

- **New hotkeys** ([#62](https://github.com/joezhuo2/tickr/issues/62)): `O`
  opens Options, `U` switches calls / puts, `D` jumps to the next expiry
  (wrapping around) and `F` adds the current stock to the Watchlist. The
  options keys only act while the Options view is loaded. Saved keybinds are
  unchanged.

## [0.8.15] - 2026-10-30

### Changed

- **Hotkey categories** ([#63](https://github.com/joezhuo2/tickr/issues/63)):
  keybinds in Settings are grouped under Chart, Panels, Watchlist and General
  headers. Saved keybinds are unchanged.

## [0.8.14] - 2026-10-30

### Added

- **Animations** ([#64](https://github.com/joezhuo2/tickr/issues/64)):
  views fade in when switching panels, the watchlist slides up from the
  footer, Settings fades and scales open and closed, and switching line and
  candles fades the chart. Toggle buttons ease their highlight. Durations and
  easing come from shared theme tokens, and the OS reduced-motion setting turns
  all of it off.

## [0.8.13] - 2026-10-30

### Added

- **Chart zoom and pan** ([#65](https://github.com/joezhuo2/tickr/issues/65)):
  scroll or pinch to zoom at the cursor, drag or scroll sideways to pan, and
  double-click or the reset button to see the whole range again. With the
  chart focused, + and - zoom and 0 resets. The price axis fits the visible
  bars.

## [0.8.12] - 2026-10-30

### Fixed

- **Overscroll** ([#66](https://github.com/joezhuo2/tickr/issues/66)):
  scrollable panels and the page no longer overscroll or chain scrolling.

## [0.8.11] - 2026-10-29

### Added

- **AI news analysis** ([#55](https://github.com/joezhuo2/tickr/issues/55)):
  optionally classify headline tone with any OpenAI-compatible endpoint,
  configured in Settings and stored in `.env.local`. The keyword tone stays as
  the fallback.

## [0.8.10] - 2026-10-29

### Added

- **News tone on chart dots** ([#56](https://github.com/joezhuo2/tickr/issues/56)):
  news dots show a green or red inner circle when that candle's headlines lean
  positive or negative.

## [0.8.9] - 2026-10-29

### Added

- **Options tab** ([#57](https://github.com/joezhuo2/tickr/issues/57)): view
  calls or puts for any expiry, with the current price as a divider and
  in-the-money rows marked.

## [0.8.8] - 2026-10-29

### Changed

- Refreshed every README screenshot to show the current interface, including
  chart export controls and the complete set of keyboard shortcuts.
- Added screenshots for price alerts, the watchlist, watchlist groups and
  group editing, with feature captions and a sample-data note.

## [0.8.7] - 2026-10-28

### Changed

- **Instant open** ([#52](https://github.com/joezhuo2/tickr/issues/52)): the
  window now opens immediately and shows skeleton loaders while stock data
  loads, instead of waiting for the first paint before appearing.

## [0.8.6] - 2026-10-28

### Added

- **Hotkeys** ([#51](https://github.com/joezhuo2/tickr/issues/51)): new
  rebindable in-window keys for Alerts (`P`), Market (`M`), News (`N`), and
  Analyze / re-analyze in Technicals (`Z`). Settings already had a key.

## [0.8.5] - 2026-10-26

### Added

- **Price alerts** ([#27](https://github.com/joezhuo2/tickr/issues/27)) in
  an Alerts tab to the left of Technicals. Add above/below levels for the
  selected symbol, pause, rearm or delete them. All armed symbols are checked
  in the background, including while the window is closed. A crossing sends
  a native desktop notification and marks the alert Triggered. Alerts persist
  across restarts; the first successful price after arming or restarting sets
  the crossing baseline. Extended-hours prices are used when available.

## [0.8.4] - 2026-10-26

### Added

- Configurable **Toggle Watchlist** shortcut, defaulting to `W`
  ([#46](https://github.com/joezhuo2/tickr/issues/46)). Press it again to
  return to the chart. `X` still cycles through watchlist stocks.

## [0.8.3] - 2026-10-24

### Added

- Configurable **Toggle Settings** shortcut, defaulting to `,`
  ([#47](https://github.com/joezhuo2/tickr/issues/47)). Press it again to
  close Settings; recording a binding takes priority over toggling.

### Changed

- README reorganized: badges, a one-line quick navigation bar, screenshots
  of every view, usage grouped into Features sections with a keybind table,
  and build and release docs under Development.

## [0.8.2] - 2026-10-24

### Added

- **Watchlist groups** ([#40](https://github.com/joezhuo2/tickr/issues/40)):
  tabs above the watchlist cards, with **All** first. **+** adds a group;
  **Edit** in a group tab picks its stocks from the starred ones and lets
  you rename or delete it. Groups are saved with the settings, and
  unstarring a stock drops it from every group.

## [0.8.1] - 2026-10-24

### Added

- Chart **exports** ([#42](https://github.com/joezhuo2/tickr/issues/42)): two
  icon buttons at the top left of the chart, shown while hovering it, copy
  the chart as a PNG image or its candles as CSV to the clipboard.

## [0.8.0] - 2026-10-23

### Added

- **Settings** overlay ([#19](https://github.com/joezhuo2/tickr/issues/19)),
  opened from a gear at the bottom left of the window. It holds the global
  hotkey and its Reset button, which moved out of the footer.
- Configurable in-window keybinds: `C` line/candles, `R` refresh, `V` cycle
  the date range, `T` Technicals, `A` Analysts, `E` Earnings, `X` next
  watchlist stock and `S` focus search. Rebinding a key already in use swaps
  the two; Backspace unbinds. Keys typed into a text field are ignored.
- Toggles for the earnings, news and analyst rating dots on the chart, each
  on by default.

## [0.7.19] - 2026-10-23

### Changed

- Stats now color signed values green or red
  ([#35](https://github.com/joezhuo2/tickr/issues/35)): 52-week change (and
  the S&P 500's), revenue and earnings growth, return on assets and equity,
  and fund returns (YTD, 3- and 5-year). Levels such as market cap, P/E or
  margins stay uncolored.

## [0.7.18] - 2026-10-23

### Changed

- **Market** moved out of the tab row (Technicals, Analysts, Earnings, Stats)
  into its own button in the toolbar, left of News
  ([#36](https://github.com/joezhuo2/tickr/issues/36)), since it is about
  the whole market rather than the current symbol. Line and Candles no longer
  show as selected while it is open.

## [0.7.17] - 2026-10-23

### Added

- **Bollinger bands and VWAP** in Technicals
  ([#25](https://github.com/joezhuo2/tickr/issues/25)). Bollinger bands (20
  bars, 2 standard deviations, population σ as on TradingView) draw as a
  shaded band with upper, middle and lower lines. VWAP uses the typical
  price weighted by volume: on intraday ranges (1D, 5D, 1M) it resets each
  trading day; on daily and longer ranges it is anchored to the first candle
  on the chart. Each has its own overlay checkbox, and the indicator list
  shows the latest upper band, lower band and VWAP. Symbols with no volume,
  such as indices, have no VWAP.

## [0.7.16] - 2026-10-23

### Changed

- The **Watchlist** button in the bottom bar is now just a star icon, styled
  like the Refresh button; it turns gold while the watchlist is open
  ([#26](https://github.com/joezhuo2/tickr/issues/26)). Hover it for the
  "Watchlist" label.

## [0.7.15] - 2026-10-23

### Added

- **Dividend and split markers** on the chart
  ([#24](https://github.com/joezhuo2/tickr/issues/24)). On 6M to Max, a green
  dot marks each ex-dividend date and a purple dot each stock split, stacked
  with the earnings, rating and news dots. Hovering the candle shows the
  dividend amount or split ratio. The chart request now asks Yahoo for
  dividend and split events; intraday ranges (1D, 5D, 1M) have none.

## [0.7.14] - 2026-10-23

### Fixed

- Window commands sent without waiting for an answer (saving the range and
  chart type, refresh, opening a headline or the logo credit) could fail
  with an unhandled promise rejection
  ([#23](https://github.com/joezhuo2/tickr/issues/23)). Failures are now
  logged to the console, and a failed refresh stops the spinning icon.

## [0.7.13] - 2026-10-23

### Fixed

- The newest candle on 5D and 1M charts never updated while the window was
  open; only 1D reloaded as new quotes arrived
  ([#22](https://github.com/joezhuo2/tickr/issues/22)). Every chart with
  intraday candles (1D, 5D, 1M) now reloads at most once a minute as quotes
  come in.

## [0.7.12] - 2026-10-23

### Added

- **Market** tab next to Stats ([#21](https://github.com/joezhuo2/tickr/issues/21)),
  an overview that does not depend on the current symbol: major indices with
  the VIX; the 10-year Treasury yield, crude oil, gold, the US dollar index
  and Bitcoin; the 11 S&P sector ETFs ranked by day change; and the day's top
  5 gainers and losers from Yahoo's screeners. Click any row to open it on the
  chart. It loads when the tab opens and when you press Refresh, with no
  background polling. Clicking the tab again returns to the chart.

## [0.7.11] - 2026-10-23

### Added

- **Stats** tab next to Earnings ([#20](https://github.com/joezhuo2/tickr/issues/20)).
  Key statistics in sections: Valuation (market cap, enterprise value, P/E,
  PEG, price/sales, price/book, EV/revenue, EV/EBITDA), Trading (beta, 52w
  change vs the S&P 500, 50- and 200-day averages, average volume, all-time
  high/low), Dividends & splits, Shares & short interest, Profitability and
  Financials. ETFs show a Fund section and crypto a Crypto section instead of
  the company ones. Values come pre-formatted from Yahoo's quoteSummary (same
  session as analyst targets); missing values are left out. Clicking the tab
  again returns to the chart.

## [0.7.10] - 2026-10-23

### Added

- **News dots** on the chart ([#17](https://github.com/joezhuo2/tickr/issues/17)).
  Each of the 20 latest headlines puts a yellow dot at the bottom of the chart
  on the candle it was published in, stacked with the blue earnings and orange
  rating change dots when they share a candle. Hovering the candle lists the
  headlines. Headlines now load whenever the symbol changes, not only when
  News is open.

## [0.7.9] - 2026-10-23

### Changed

- Clicking the **Earnings** tab while it is already open now closes it and
  returns to the chart, in the Line or Candles mode you were using
  ([#15](https://github.com/joezhuo2/tickr/issues/15)).

## [0.7.8] - 2026-10-23

### Changed

- Clicking the **Analysts** tab while it is already open now closes it and
  returns to the chart, in the Line or Candles mode you were using
  ([#9](https://github.com/joezhuo2/tickr/issues/9)).

## [0.7.7] - 2026-10-23

### Changed

- Clicking the **Technicals** tab while it is already open now closes it and
  returns to the chart, in the Line or Candles mode you were using
  ([#8](https://github.com/joezhuo2/tickr/issues/8)). The analysis is kept, so
  reopening Technicals shows it again until the symbol or range changes.

## [0.7.6] - 2026-10-23

### Added

- **Refresh** button ([#7](https://github.com/joezhuo2/tickr/issues/7)) in the
  bottom bar, left of the "Live" / "Updated x min ago" status. Clicking it
  fetches the quote right away instead of waiting for the next poll, and
  reloads the chart. The icon spins until the new quote arrives.

## [0.7.5] - 2026-10-23

### Added

- **Rating changes** on the chart ([#6](https://github.com/joezhuo2/tickr/issues/6)).
  Each time a firm starts coverage, upgrades or downgrades the symbol, an
  orange dot marks the candle at the bottom of the chart (stacked above the
  blue earnings dot when both fall on one candle). Hovering the candle lists
  each change: firm, old → new rating (or "initiates" for new coverage) and
  the new price target when given. Reiterated and maintained ratings are left
  out. Data comes from Yahoo's quoteSummary upgrade/downgrade history.

## [0.7.4] - 2026-10-23

### Added

- **Earnings** tab next to Analysts ([#5](https://github.com/joezhuo2/tickr/issues/5)).
  It shows the next report date (confirmed or estimated) with the EPS
  estimate, EPS range and revenue estimate, and the last four reported
  quarters with fiscal quarter, report date, EPS estimate, actual EPS, surprise
  % (green beat, red miss) and revenue. Each past report also shows as a blue
  dot at the bottom of the chart on the candle it was reported in; hovering
  that candle shows the quarter and EPS vs estimate. Data comes from Yahoo's
  quoteSummary (same session as analyst targets). Yahoo only returns the last
  four quarters, so older reports have no dot.

## [0.7.3] - 2026-10-21

### Added

- Headline sentiment. Each headline in News has a pill after how long ago it
  was published: **Positive** (green), **Negative** (red) or **Neutral**
  (gray) ([#3](https://github.com/joezhuo2/tickr/issues/3)). Yahoo gives no
  sentiment, so tickr guesses it locally from the words of the title, using a
  financial keyword list that handles negation ("don't expect a slowdown")
  and concessions ("rises although ..."). It reads headlines only, not the
  articles, so treat it as a hint.

## [0.7.2] - 2026-10-20

### Fixed

- The search dropdown no longer stays open after switching symbol. Typing a
  symbol and pressing Enter before the results arrived opened the new
  symbol's page, then the late results reopened the dropdown on top of it
  ([#1](https://github.com/joezhuo2/tickr/issues/1)).

## [0.7.1]

### Added

- Technicals view. A **Technicals** tab next to Analysts splits the window
  into the chart and an analysis panel. Nothing is computed until you click
  **Analyze**; the analysis runs locally and deterministically on the candles
  of the range on screen:
  - RSI 14 (Wilder), SMA 20/50/200, EMA 9/21 with golden/death and EMA
    crosses, ATR 14 and the volatility of returns.
  - 15 candlestick patterns (doji, hammer, inverted hammer, hanging man,
    shooting star, engulfing, harami, piercing line, dark cloud cover,
    morning/evening star, three white soldiers/black crows). A reversal only
    counts when the trend before it agrees.
  - Fibonacci retracements and extensions from the last major swing.
  - A score from −100 to +100 (trend 35%, momentum 25%, crosses 15%,
    patterns 25%), a bias from Strong bearish to Strong bullish, a confidence
    level, upside and downside targets over the next 10 bars (ATR × √10,
    snapped to a Fibonacci level within half an ATR) and an invalidation level.
  - Chart overlays, each with its own toggle: moving averages, Fibonacci
    levels, targets, pattern markers and an RSI pane.
  - Charts with fewer than 200 candles are still analyzed, with a "Limited
    data" warning, estimates marked * and lower confidence.
  - Changing the symbol or range clears the results. A chart refresh keeps
    them, labeled with the time of the last candle analyzed.

## [0.6.0] - 2026-10-02

### Added

- News view. A **News** button left of the Line/Candles toggle replaces the
  chart with the 20 latest headlines for the symbol, newest first, showing
  title, publisher, date and how long ago. Clicking a headline opens it in
  the default browser. Headlines are fetched when News opens and cached for
  the session, so reopening shows the last list at once while it refreshes.

## [0.5.2] - 2026-10-02

### Fixed

- The v0.5.1 Windows release job failed with "other side closed" while
  uploading `latest.json`, so the draft release had the Windows installer but
  no Windows entry in `latest.json`, and Windows copies could not auto-update.
  The release workflow now retries failed uploads (`retryAttempts: 2`).

## [0.5.1] - 2026-10-02

v0.5.0 was never published: both release builds failed at the updater signing
step. v0.5.1 ships the same features, and auto-update works from v0.5.1
onward.

### Fixed

- Release builds failed with "Missing comment in secret key" because the
  `TAURI_SIGNING_PRIVATE_KEY` repository secret was not set. The release
  workflow now checks the secret before building and stops with a clear error
  if it is missing or is not the contents of the key file.

## [0.5.0] - 2026-10-02

### Added

- Auto-update. tickr checks GitHub for a new release 30 seconds after launch
  and every 12 hours, and says so in the tray tooltip. The tray menu item
  changes to "Install vX.Y.Z and restart"; nothing installs until you pick
  it. Updates are verified against a signing key built into the app. Turn
  background checks off with "Check for updates automatically" in the tray
  menu. Updating works from v0.5.0 onward; older versions need one manual
  install.

### Changed

- "Check for updates" now checks in place instead of opening the Releases
  page, and shows "Up to date" or the new version.
- macOS builds are ad-hoc signed. They are still not notarized, but Gatekeeper
  now reports an unidentified developer instead of calling the app damaged.
- The README and release notes explain how to get past SmartScreen and
  Gatekeeper on first launch, including the macOS 15 "Open Anyway" step.

## [0.4.2] - 2026-10-02

### Fixed

- The tray badge test checked pixel positions that only hold for the 32 px
  Windows icon, so it failed on macOS, where the icon is 36 px. It now scales
  its probe points to the icon size. The app itself is unchanged; this release
  exists because the v0.4.1 CI run failed.

## [0.4.1] - 2026-10-02

### Added

- "Check for updates" in the tray menu shows the installed version and opens
  the latest GitHub release. There is no auto-update.
- GitHub Actions: CI runs svelte-check, the frontend tests, clippy and the Rust
  tests on Windows and macOS for every push and pull request; pushing a `v*`
  tag builds the Windows installer and a universal macOS `.dmg` into a draft
  release.
- Installer and bundle metadata: publisher, copyright, category (Finance) and
  descriptions, shown in the installer, Add/Remove Programs and the macOS
  About box.
- `CONTRIBUTING.md` and issue templates.

### Changed

- Logos are fetched from Elbstream's logo API (`api.elbstream.com`), which
  replaced Parqet's. The window footer links to Elbstream, as its free tier
  requires. Cached logos are kept.

## [0.4.0] - 2026-10-02

### Changed

- Watchlist cards are sorted from biggest gain to biggest loss, and show the
  price and percent move on one line (`$333.02 | +1.10%`). During pre-market
  and after hours the card shows that session's price and move. Dragging to
  reorder is gone, since the order now follows the market.
- The default hotkey on macOS is `⌘⇧K` (`Super+Shift+K`), and the hotkey
  field shows macOS shortcuts with ⌘ ⌥ ⌃ ⇧ symbols. Windows keeps
  `Ctrl+Alt+K`. Saved hotkeys are not changed.
- Windows installer: per-user install mode, English only with no language
  picker, and the tickr icon on the installer and uninstaller.

### Added

- macOS: the price and change show next to the menu bar icon, with a "Show
  price in menu bar" toggle in the tray menu.
- macOS: `LSUIElement` in `Info.plist`, so no Dock icon appears at launch.

### Fixed

- macOS: the window flashed white in dark mode before the page painted,
  because dark mode was only detected on Windows.
- macOS: the menu bar icon was upscaled from 32 px and looked blurry on
  Retina displays. It is now drawn at 36 px.
- macOS: the hotkey minimized the window into a Dock tickr does not have.
  It now hides the window, or unloads it when "Unload window when minimized"
  is on.

## [0.3.0] - 2026-10-01

### Added

- Watchlist. Star a stock with the button next to its ticker, then open the
  Watchlist from the button in the bottom bar: a scrollable grid of cards
  (three across, four rows visible) with price and daily change, refreshed
  every minute. Click a card to chart it; drag cards to reorder. The list and
  its order are saved in settings.

### Fixed

- Launch at login turned itself off after installing a new version over an
  old one, because the old uninstaller deletes the Run registry entry. The
  choice is now saved in settings and tickr restores the entry at startup
  (unless it was disabled in Task Manager). If you upgraded from 0.2.1 or
  earlier, turn launch at login on once more.

## [0.2.1] - 2026-10-01

### Changed

- The analyst summary in the left panel now sits below the price, daily
  change and market state, and takes two lines: the rating, average target
  and upside, then the analyst count and low–high target range. The range
  and count no longer need a hover.

### Fixed

- The upside after the price target was cut off (shown as `+12.3` without the
  `%`) when the rating, target and upside did not fit on one line.

## [0.2.0] - 2026-10-01

### Added

- Analyst consensus and 12-month price target from Yahoo Finance. The left
  panel shows the rating, average target and upside under the company name.
  Click it, or the new Analysts tab, for the low/average/high target range
  against the current price and the buy/hold/sell counts. Results are cached
  for 12 hours. Symbols without coverage (ETFs, indices, crypto) show nothing.

## [0.1.1] - 2026-10-01

### Added

- Log file in the app log dir (`%LOCALAPPDATA%\dev.tickr.desktop\logs\tickr.log`
  on Windows). It rotates at 1 MB and keeps two old files. Panics are logged
  before the app exits. Attach it to bug reports.
- If the global hotkey is taken by another app at startup, the window footer
  shows the error and the tray tooltip shows a ⚠ line until a working hotkey
  is set.
- If turning "Launch at login" on or off fails, the error is logged and the
  tray tooltip shows a ⚠ line.
- The Windows uninstaller also removes tickr's Task Manager startup entry. If
  you check "Delete the application data", it also removes settings and the
  logo cache.
- README section listing where settings, cache and logs are stored.

### Changed

- "Launch at login" is now off by default. The first launch no longer
  enables it on its own. If you already had it on, it stays on.
- The bundle identifier is now `dev.tickr.desktop` (was `dev.tickr.app`,
  which conflicts with the macOS `.app` extension). Settings and the logo
  cache don't move. The old `%LOCALAPPDATA%\dev.tickr.app` folder (WebView
  data) is no longer used and can be deleted.

## [0.1.0] - 2026-09-30

First release.

- Tray icon with the company logo and an up/down/closed badge. Hovering
  shows the price, the day's change and the pre-market or after-hours move.
- Right-click menu for every on/off setting: extended hours, change as % or
  $, always on top, unload window when minimized, start hidden, launch at
  login.
- Global hotkey (default `Ctrl+Alt+K`) that opens or minimizes the chart
  window. You can change it from the window footer.
- Chart window with symbol search, ranges from 1D to Max, line and candle
  modes, and a crosshair for OHLC and volume.
- Unload on minimize: the web view is destroyed and the app drops to about
  7 MB. It reopens already painted with the last chart and quote.
- Quotes from Yahoo Finance, refreshed every 15 s during market hours, every
  60 s pre/post-market, and every 15 min when the market is closed.

[0.7.19]: https://github.com/joezhuo2/tickr/compare/v0.7.18...v0.7.19
[0.7.18]: https://github.com/joezhuo2/tickr/compare/v0.7.17...v0.7.18
[0.7.17]: https://github.com/joezhuo2/tickr/compare/v0.7.16...v0.7.17
[0.7.16]: https://github.com/joezhuo2/tickr/compare/v0.7.15...v0.7.16
[0.7.15]: https://github.com/joezhuo2/tickr/compare/v0.7.14...v0.7.15
[0.7.14]: https://github.com/joezhuo2/tickr/compare/v0.7.13...v0.7.14
[0.7.13]: https://github.com/joezhuo2/tickr/compare/v0.7.12...v0.7.13
[0.7.12]: https://github.com/joezhuo2/tickr/compare/v0.7.11...v0.7.12
[0.7.11]: https://github.com/joezhuo2/tickr/compare/v0.7.10...v0.7.11
[0.7.10]: https://github.com/joezhuo2/tickr/compare/v0.7.9...v0.7.10
[0.7.9]: https://github.com/joezhuo2/tickr/compare/v0.7.8...v0.7.9
[0.7.8]: https://github.com/joezhuo2/tickr/compare/v0.7.7...v0.7.8
[0.7.7]: https://github.com/joezhuo2/tickr/compare/v0.7.6...v0.7.7
[0.7.6]: https://github.com/joezhuo2/tickr/compare/v0.7.5...v0.7.6
[0.7.5]: https://github.com/joezhuo2/tickr/compare/v0.7.4...v0.7.5
[0.7.4]: https://github.com/joezhuo2/tickr/compare/v0.7.3...v0.7.4
[0.7.3]: https://github.com/joezhuo2/tickr/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/joezhuo2/tickr/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/joezhuo2/tickr/compare/v0.6.0...v0.7.1
[0.6.0]: https://github.com/joezhuo2/tickr/compare/v0.5.2...v0.6.0
[0.5.2]: https://github.com/joezhuo2/tickr/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/joezhuo2/tickr/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/joezhuo2/tickr/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/joezhuo2/tickr/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/joezhuo2/tickr/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/joezhuo2/tickr/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/joezhuo2/tickr/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/joezhuo2/tickr/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/joezhuo2/tickr/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/joezhuo2/tickr/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/joezhuo2/tickr/releases/tag/v0.1.0
