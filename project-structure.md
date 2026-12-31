# Project structure

Rust backend in `src-tauri/src`, Svelte 5 and TypeScript frontend in `ui/src`. [APP-MAP.md](APP-MAP.md) maps every region of the screen to the file that draws it; start there when changing the interface.

## Layout

```
src-tauri/src/
  lib.rs        app setup, command registration, shared state wiring
  state.rs      shared app state and mutex helpers
  quote.rs      Yahoo chart/search: fetch, parse, market session, extended-hours price
  provider.rs   data provider routing (Yahoo or Alpaca) with Yahoo fallback, overnight session prices
  alpaca.rs     Alpaca keys and market data requests
  depth.rs      live Coinbase order book for the Order book panel
  stream.rs     Alpaca trade stream parsing and reconnect backoff
  analysis/     local technical analysis: indicators (RSI, SMA/EMA, ATR, σ), patterns, Fibonacci swing, score and targets
  analyst.rs    Yahoo quoteSummary: cookie/crumb session, consensus and price targets, 12 h cache
  earnings.rs   Yahoo quoteSummary: past EPS reports and next report date
  ownership.rs  Yahoo quoteSummary: insider transactions, institution and fund holders
  sec.rs        SEC EDGAR: ticker to CIK map (24 h) and recent filings (6 h), rate limited
  events.rs     Yahoo economic calendar: any week, all countries, paged; AI analysis of one event on demand, 6 h cache
  calendar.rs   Yahoo quoteSummary calendarEvents: earnings and ex-dividend dates per watchlist symbol, 6 h cache
  marketcal.rs  Nasdaq market-wide earnings, dividend and IPO calendars
  grades.rs     Yahoo quoteSummary: analyst upgrades, downgrades and initiations
  stats.rs      Yahoo quoteSummary: key statistics in labeled sections
  fundamentals.rs  Yahoo quoteSummary: fundamentals used by the screener and overview
  financials.rs Yahoo fundamentals-timeseries: annual and quarterly income statement, balance sheet and cash flow line items, 12 h cache
  options.rs    Yahoo option chains
  ivrank.rs     implied volatility rank from realized volatility range
  market.rs     Yahoo batch quotes and screeners: indices, macro, sectors, top movers
  news.rs       Yahoo search news: 20 latest headlines, newest first, web links only
  sentiment.rs  headline tone (positive, negative, neutral) from a financial keyword list
  ai.rs         optional AI headline tone and analysis through an OpenAI-compatible endpoint
  assist.rs     AI assist request and reply handling
  poller.rs     Balanced/Low-power refresh, alert cadence, system wake and network recovery
  alerts.rs     price alerts: one-shot and recurring, expiry, trailing
  alert_events.rs  indicator and event alert evaluation
  alert_center.rs  alert webhooks (Discord, Telegram, ntfy), sound, history and group alerts
  alert_tray.rs    tray menu items for pausing alerts and Do not disturb
  econ_alerts.rs   economic release alerts
  notify.rs     desktop notifications, Do not disturb and the daily digest
  tray.rs       tooltip text, macOS menu bar title, and the right-click menu
  trayicon.rs   icon (32 px, 36 px on macOS): logo in a rounded square plus a direction badge
  logo.rs       Elbstream logo fetch with a disk cache
  window.rs     create, OS theme background, reveal after first paint, unload on minimize, geometry
  chartwin.rs   extra chart windows: saved geometry and restore
  hotkey.rs     global shortcut register/swap with rollback
  quickquote.rs quick quote hotkey and window
  commands.rs   window commands and the injected first-frame payload
  settings.rs   JSON settings in the OS config dir
  backup.rs     settings backup export, import and scheduled copies
  connections.rs connection health and redacted diagnostics
  crash.rs      opt-in local crash reports
  autostart.rs  launch at login: restores the Run entry after upgrades
  updater.rs    background update checks, tray menu state, install and restart
  broker.rs     Alpaca paper trading: place, list and cancel orders, positions, account (paper host only)
  paper.rs      local paper accounts, orders and positions
  paper_journal.rs  paper journal and snapshots
  practice.rs   random historical practice runs and stats
  barcache.rs   intraday candle history on disk
  barimport.rs  imported candles and ticks
  csvchart.rs   imported CSV datasets as chart symbols
  screener.rs   watchlist screener and pattern filter
  portfolio.rs  portfolio lots, saved in Backup
  watchmeta.rs  watchlist flags, notes and dividers, saved in Backup
  universe.rs   screener and heatmap symbol lists: S&P 500, Nasdaq 100, Russell 1000, crypto and forex (.txt files beside it)
  ticker.rs     floating ticker window
  web.rs        web pages shown inside the window: create, place, navigate, close
  webfetch.rs   fetch of allowed public URLs for the UI
src-tauri/windows/hooks.nsh   NSIS uninstall hook: autostart entry and app data
scripts/          make-icon.mjs (app icon), sign.ps1 (code-signs one file during the Windows release build) and backtest-liquidity.mjs (how often Draw on liquidity is right, on real 5m candles)
.github/workflows/  pr.yml (checks on a PR, and the installers when it raises the version), ci.yml (main: checks, and publishes the installers a merged PR already built), checks.yml, build.yml and publish.yml (the steps they share), release.yml (rebuild a tag by hand)
ui/index.html, ui/ticker.html   entries for the main window and the floating ticker
ui/src/         one Svelte component per screen region (App, Left, Chart, ExtraChart, Technicals, Indicators, PineEditor, Layouts, Analysts, Earnings, Ownership, Stats, Market, Events, News, Watchlist, Portfolio, AlertsOverlay, Paper, Practice, Screener, Settings, Footer, CommandSearch, ...)
ui/src/backtest/   strategy backtest sub-panels (dashboard, sweep heatmap, walk-forward, Monte Carlo, AI optimizer, ...)
ui/src/lib/     pure logic with vitest tests beside it: indicators, Pine Script, drawings, alerts, paper trading, backtests, formatters, keybinds (keybinds.ts), holidays.ts (US market holidays and half-days)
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
