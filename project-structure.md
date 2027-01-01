# Project structure

Rust backend in `src-tauri/src`, Svelte 5 and TypeScript frontend in `ui/src`. [APP-MAP.md](APP-MAP.md) maps every region of the screen to the file that draws it; start there when changing the interface.

## Layout

```
src-tauri/src/
  lib.rs        app setup, command registration, shared state wiring
  state.rs      shared app state and mutex helpers
  ai/           AI requests and headline tone
    assist.rs            AI assist request and reply handling
    mod.rs               optional AI headline tone and analysis through an OpenAI-compatible endpoint
    sentiment.rs         headline tone (positive, negative, neutral) from a financial keyword list
  alerts/       price, event and economic alerts, and notifications
    alert_center.rs      alert webhooks (Discord, Telegram, ntfy), sound, history and group alerts
    alert_events.rs      indicator and event alert evaluation
    alert_tray.rs        tray menu items for pausing alerts and Do not disturb
    econ_alerts.rs       economic release alerts
    evaluate.rs          decides which alerts fire for a quote
    mod.rs               price alerts: the saved list, one-shot and recurring, expiry, trailing
    notify.rs            desktop notifications, Do not disturb and the daily digest
    watch.rs             checks alerts when a new quote arrives and sends the fired ones
  analysis/     local technical analysis
    fib.rs               swings and Fibonacci levels
    indicators.rs        RSI, SMA/EMA, ATR, VWAP, σ and session ranges
    mod.rs               runs the local technical analysis, score and targets
    patterns.rs          candlestick and chart patterns
    report.rs            the types an analysis returns
    signals.rs           helpers that turn indicators into signals
  bars/         candle history on disk and imported candles
    barcache.rs          intraday candle history on disk
    barimport.rs         imported candles and ticks
    csvchart.rs          imported CSV datasets as chart symbols
  commands/     Tauri commands the UI calls, one file per area (init.rs holds the first-frame payload)
  company/      data about one symbol, mostly Yahoo quoteSummary
    analyst.rs           Yahoo quoteSummary: cookie/crumb session, consensus and price targets, 12 h cache
    calendar.rs          Yahoo quoteSummary calendarEvents: earnings and ex-dividend dates per watchlist symbol, 6 h cache
    earnings.rs          Yahoo quoteSummary: past EPS reports and next report date
    financials.rs        Yahoo fundamentals-timeseries: annual and quarterly income statement, balance sheet and cash flow line items, 12 h cache
    fundamentals.rs      Yahoo quoteSummary: fundamentals used by the screener and overview
    grades.rs            Yahoo quoteSummary: analyst upgrades, downgrades and initiations
    ivrank.rs            implied volatility rank from realized volatility range
    logo.rs              Elbstream logo fetch with a disk cache
    options.rs           Yahoo option chains
    ownership.rs         Yahoo quoteSummary: insider transactions, institution and fund holders
    sec.rs               SEC EDGAR: ticker to CIK map (24 h) and recent filings (6 h), rate limited
    stats.rs             Yahoo quoteSummary: key statistics in labeled sections
    timed_cache.rs       in-memory cache with an expiry, shared by the company data files
  desktop/      windows, tray, hotkeys, start at login, updates and crash reports
    autostart.rs         launch at login: restores the Run entry after upgrades
    chartwin.rs          extra chart windows: saved geometry and restore
    crash.rs             opt-in local crash reports
    hotkey.rs            global shortcut register/swap with rollback
    quickquote.rs        quick quote hotkey and window
    ticker.rs            floating ticker window
    tray.rs              tooltip text, macOS menu bar title, and the right-click menu
    trayicon.rs          icon (32 px, 36 px on macOS): logo in a rounded square plus a direction badge
    updater.rs           background update checks, tray menu state, install and restart
    web.rs               web pages shown inside the window: create, place, navigate, close
    window.rs            create, OS theme background, reveal after first paint, unload on minimize, geometry
  feeds/        price data: providers, polling, live streams and web fetches
    alpaca.rs            Alpaca keys and market data requests
    connections.rs       connection health and redacted diagnostics
    depth.rs             live Coinbase order book for the Order book panel
    live.rs              which symbols stream or poll, and live prices merged into quotes
    poller.rs            Balanced/Low-power refresh, alert cadence, system wake and network recovery
    provider.rs          data provider routing (Yahoo or Alpaca) with Yahoo fallback, overnight session prices
    quote/http.rs        shared HTTP client helpers and rate-limit cooldown
    quote/intervals.rs   ranges, intervals and custom candle sizes
    quote/mod.rs         quote and chart types, market session, extended-hours price
    quote/yahoo.rs       Yahoo chart and search: fetch and parse
    reply.rs             JSON reply parsing shared by every Yahoo reader
    socket.rs            websocket connect, ping and reconnect backoff
    stream.rs            Alpaca trade stream parsing and reconnect backoff
    webfetch.rs          fetch of allowed public URLs for the UI
  market/       market-wide data: overview, calendars, news and screeners
    events.rs            Yahoo economic calendar: any week, all countries, paged; AI analysis of one event on demand, 6 h cache
    marketcal.rs         Nasdaq market-wide earnings, dividend and IPO calendars
    news.rs              Yahoo search news: 20 latest headlines, newest first, web links only
    overview.rs          Yahoo batch quotes and screeners: indices, macro, sectors, top movers
    screener.rs          watchlist screener and pattern filter
    sp500.rs             S&P 500 symbols and their quotes for the heatmap
    universe.rs          screener and heatmap symbol lists: S&P 500, Nasdaq 100, Russell 1000, crypto and forex (.txt files beside it)
  paper/        paper trading and practice
    broker.rs            Alpaca paper trading: place, list and cancel orders, positions, account (paper host only)
    mod.rs               local paper accounts, orders and positions
    paper_journal.rs     paper journal and snapshots
    practice.rs          random historical practice runs and stats
  settings/     the JSON settings in the OS config dir, their parts and backups
    backup.rs            settings backup export, import and scheduled copies
    drawings.rs          saved drawings
    event_filter.rs      saved economic calendar filter
    files.rs             reads and writes settings and cache files safely
    indicators.rs        saved indicators and presets
    keybinds.rs          in-window shortcuts
    mod.rs               JSON settings in the OS config dir
    portfolio.rs         portfolio lots, saved in Backup
    screens.rs           saved screens
    view.rs              chart view, window geometry and layout
    watchlist.rs         watchlist, groups, sort and columns
    watchmeta.rs         watchlist flags, notes and dividers, saved in Backup
src-tauri/windows/hooks.nsh   NSIS uninstall hook: autostart entry and app data
scripts/          make-icon.mjs (app icon), sign.ps1 (code-signs one file during the Windows release build) and backtest-liquidity.mjs (how often Draw on liquidity is right, on real 5m candles)
.github/workflows/  pr.yml (checks on a PR, and the installers when it raises the version), ci.yml (main: checks, and publishes the installers a merged PR already built), checks.yml, build.yml and publish.yml (the steps they share), release.yml (rebuild a tag by hand)
ui/index.html, ui/ticker.html   entries for the main window and the floating ticker
ui/src/         App.svelte (main window), Ticker.svelte and QuickQuote.svelte, and one folder of components per area:
  shell/        parts of the main window: toolbar, rails, drawer, overlays, search, web pages
    state/      what the main window knows and does, one file per job; workspace.svelte.ts puts them together
    settings/   one component and one state file per Settings tab
  chart/        chart, drawing bar, menus and notes on the chart, indicators, layouts, order book
  symbol/       panels about the open symbol: overview, technicals, earnings, analysts, financials, ownership
  market/       market, macro, news, calendars and screeners
  watchlist/ alerts/ options/ paper/ pine/ backtest/   the panels of those names
  ui/           small shared controls: icons, date input, color picker, folds
  theme.css     theme tokens, and the classes several panels share
ui/src/lib/     logic without markup, tests beside it, in folders named like the component folders; shared files (format.ts, types.ts, session.ts, holidays.ts) at the top
  chart/paint/  everything drawn on the chart canvas, one file per layer
  drawing/      drawing tools, hit tests, groups and styles
  studies/      indicators, patterns, levels and their settings
  pine/         Pine Script: pineParse.ts reads, pineCompile.ts and pineExpr.ts compile, pineRun.ts runs
  ui/           keybinds.ts, command.ts (command search), motion.ts, tooltips (micro.ts), preferences
```

## Tests

```bash
cd src-tauri && cargo test # technical analysis (indicators, patterns, Fibonacci, scoring), quote, analyst, earnings, rating change, stats, financials, market and news parsing, headline sentiment, sessions, tray tooltip and title, icon compositing, settings, watchlist symbols and groups, economic calendar and watchlist dates, update menu labels, Alpaca paper orders
cd src-tauri && cargo test -- --ignored live   # analyst, market, financials, economic calendar and watchlist date fetches against Yahoo (network)
npm test                   # formatters, watchlist sort, calendar filters and dates, hotkey recording and display, keybinds, studies, Pine scripts, paper orders and stats, backtests, chart grids, layouts, market holidays, floating ticker
npm run check              # svelte-check
```

## Memory

Windows 11, release build.

| State | Processes | Private |
| --- | --- | --- |
| Window open | 7 | 132 MB |
| Window unloaded (tray only) | 1 | 7 MB |

## Files

Where tickr keeps its data.

| What | Windows | macOS |
| --- | --- | --- |
| Settings | `%APPDATA%\tickr\settings.json` | `~/Library/Application Support/tickr/` |
| AI credentials | `%APPDATA%\tickr\.env.local` | `~/Library/Application Support/tickr/` |
| Paper journal and snapshots | `%APPDATA%\tickr\paper-journal.json`, `paper-journal\` | `~/Library/Application Support/tickr/` |
| Intraday candle history | `%APPDATA%\tickr\bars\` | `~/Library/Application Support/tickr/bars/` |
| Logo, AI tone and event analysis cache | `%LOCALAPPDATA%\tickr\` | `~/Library/Caches/tickr/` |
| Logs | `%LOCALAPPDATA%\dev.tickr.desktop\logs\tickr.log` | `~/Library/Logs/dev.tickr.desktop/` |

Logs rotate at 1 MB and keep two old files. Attach `tickr.log` to bug reports.
Crash reports, when enabled in Settings > Connections, are `crashes\crash-*.txt`
in the same folder (newest 10 kept).

The candle history keeps the newest 20,000 candles per symbol, interval and
source (custom intervals store the native candles they are built from), for at most 40 series; the least recently updated series is dropped
first. A stock split restarts that symbol's history. Settings > Market data >
Clear cached history deletes it.

Uninstalling on Windows removes the launch-at-login entry. Check "Delete the
application data" in the uninstaller to also remove settings, the logo cache,
logs and WebView data.
