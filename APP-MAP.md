# tickr APP-MAP

Which source file draws each visible part of the screen. Frontend: `ui/` (Svelte 5), backend: `src-tauri/`.

How to use: find the window (section headings), then the region in its table, then open the file. Components live in `ui/src/` unless a path says otherwise.

Entry HTML to mount point:

| Window | HTML | Script | Root component |
|---|---|---|---|
| Main / extra chart windows | `ui/index.html` | `ui/src/main.ts` | `ui/src/App.svelte` |
| Floating ticker strip | `ui/ticker.html` | `ui/src/ticker.ts` | `ui/src/Ticker.svelte` |
| Quick quote popup | `ui/quote.html` | `ui/src/quote.ts` | `ui/src/QuickQuote.svelte` |
| Dev preview harness (mock backend) | `ui/preview.html` | `ui/preview-mock.ts` + `ui/src/main.ts` | `ui/src/App.svelte` |

---

## 1. Quick quote popup (`ui/quote.html`)

```
+--------------------------------+
| [head: SYMBOL  name]           |
| [line: price  change [Open chart]] |
| [range: Day range lo - hi]     |
| [spark: 316x40 sparkline]      |
| [hint / error line]            |
+--------------------------------+
```

| Region | What you see | File | Component/function |
|---|---|---|---|
| head | Symbol (bold) and company name | `ui/src/QuickQuote.svelte` | `.head` div |
| line | Price, change, "Open chart" button (top-right of the card body) | `ui/src/QuickQuote.svelte` | `.line`, `button.open`, `open()` |
| range | Day low-high | `ui/src/QuickQuote.svelte` | `span()` helper |
| spark | Mini price line | `ui/src/Sparkline.svelte` | `Sparkline` |
| hint | "Enter opens the chart - Esc closes", loading, error | `ui/src/QuickQuote.svelte` | `.error`, `.small` |
| theme/palette | Injected `window.__TICKR_QUOTE__` | `ui/src/quote.ts` | global decl |

---

## 2. Floating ticker strip (`ui/ticker.html`)

```
+-----------------------------------------------+
| AAPL 190.1 +0.4%  | MSFT 410.2 -0.1% | ...  [x]|
+-----------------------------------------------+
```

| Region | What you see | File | Component/function |
|---|---|---|---|
| strip | Draggable bar | `ui/src/Ticker.svelte` | `.strip` (`data-tauri-drag-region`) |
| item | Symbol, price (tints on change), change | `ui/src/Ticker.svelte` | `.item`, `tint` action from `ui/src/lib/motion.ts` |
| close | x button (turns off mini ticker) | `ui/src/Ticker.svelte` | `.close`, `set_mini_ticker` |
| row text | Price/change formatting, tone | `ui/src/lib/ticker.ts` | cell builder |

---

## 3. Main window (`ui/index.html` -> `ui/src/App.svelte`)

All layout markup is in `App.svelte` (`{#if ready}` block near the end of the file); most regions are child components.

```
+------+-----------------------------------------------+-----------+--------+
|      | TOOLBAR: [<][>] spin | interval type scale layout | |        |
| LEFT +--+--------------------------------------------+ WATCHLIST | PANEL  |
| over | R|  CHART / active view panel                  | (aside)   | RAIL   |
| view | A|  [drawing strip][canvas][axis][pane tools]  |           | (right |
|(Left)| I|  [replay bar / drawer below]                |           | icons) |
|      | L|  FOOT: range tabs 1D 5D ... [go to date]     |           |        |
+------+--+---------------------------------------------+-----------+--------+
| FOOTER: [settings][changelog][alerts]  credit  error  [refresh] source/status |
+---------------------------------------------------------------------------+
```

| Region | What you see | File | Component/function |
|---|---|---|---|
| Left overview | Symbol, star, name, price, change, session, extended price, analyst consensus, links | `ui/src/Left.svelte` | `Left` |
| Left perf row | 1W/1M/YTD style performance strip | `ui/src/PerfStrip.svelte` | `PerfStrip` |
| Left links | Yahoo, TV and SEC links, opened as web tabs | `ui/src/ExternalLinks.svelte` | `ExternalLinks`, `openWeb` |
| Left resize grip | Draggable divider | `ui/src/App.svelte` | `.left-grip`, `setLeftWidth` |
| Left rail (chart tools) | Overview toggle, compare, extended hours, overnight, then drawing tools + export | `ui/src/App.svelte` | `.rail-left` markup; `chartView.railTools()` |
| Left rail drawing tools | Drawing tool buttons | `ui/src/DrawingStrip.svelte` | `DrawingStrip` (docked), tool list `ui/src/lib/drawTools.ts` |
| Left rail export | Copy image, save, CSV | `ui/src/Chart.svelte` | `exportButtons` snippet, `toolRail` snippet |
| Toolbar nav | Back/forward, loading spinner | `ui/src/App.svelte` | `.toolbar .nav` |
| Toolbar web tabs | "Chart" dropdown: chart, open web pages, sites for the symbol | `ui/src/WebTabs.svelte` | `WebTabs`, state in `ui/src/lib/webTabs.svelte.ts` |
| Web page | Page that covers the chart, with back, forward, reload, open in browser, close | `ui/src/WebPane.svelte` + `src-tauri/src/web.rs` | `WebPane`; the page itself is a native child window, hidden while a menu or dialog covers it |
| Toolbar interval | Candle interval picker | `ui/src/IntervalPicker.svelte` | `IntervalPicker` |
| Toolbar type/scale | Chart type and price scale segs | `ui/src/App.svelte` | `barItem` snippet (`"type"`, `"scale"`) |
| Toolbar layout | Single/side/stacked icons, grid, sync, new window, link symbol | `ui/src/App.svelte` + `ui/src/Layouts.svelte` | `barItem` snippet (`"layout"`), `Layouts` |
| Toolbar overflow | "..." more menu when bar is narrow | `ui/src/App.svelte` | `BAR_ITEMS`, `.more`, `.more-menu` |
| Chart canvas | Candles, indicators, legend, crosshair, drawings | `ui/src/Chart.svelte` | `draw`, `drawHover` (crosshair, legend and pattern labels on the top canvas), `drawOverlays`, `drawStudies`, `drawPanes`, `drawDrawings` (canvas) |
| Chart legend hover | Eye/settings/remove buttons on an indicator label | `ui/src/Chart.svelte` | `.legend-tools`, `legendEdit`, `legendRemove` |
| Chart pane buttons | Move up/down, maximize per sub-pane | `ui/src/Chart.svelte` | `.pane-tools` |
| Chart drawing style bar | Color, width, dash, lock, templates | `ui/src/Chart.svelte` | `.drawing-bar`, `.drawing-style` |
| Chart hover tooltip | OHLC, news/earnings/grade/pattern notes | `ui/src/Chart.svelte` | `.tip` |
| Chart axis + button | "+" at price axis, price menu (alert/level/order/copy) | `ui/src/Chart.svelte` + `ui/src/lib/priceMenu.ts` | `.axis-plus`, `.price-menu`, `priceActions` |
| Chart overlays | Jump-to-latest, countdown, stale/older notes, note pop | `ui/src/Chart.svelte` | `.jump-latest`, `.countdown`, `.stale-note`, `.older-note`, `.note-pop` |
| Footprint note | Where trades start, loading, why it is unavailable | `ui/src/Chart.svelte` + `ui/src/lib/footprint.ts` | `.foot-note`, `drawFootprint` (canvas) |
| Draw on liquidity readout | Direction, reasons, nearest untouched levels | `ui/src/Chart.svelte` + `ui/src/lib/liquidity.ts` | `.liq-draw`, `liquidity`, `drawAuto` |
| Chart compare box | Compare symbols input | `ui/src/Chart.svelte` | `.compare-box` |
| Chart go-to-date | Date jump input | `ui/src/Chart.svelte` | `.goto` |
| Second/extra chart panes | Split chart | `ui/src/ExtraChart.svelte` | `ExtraChart` |
| Chart loading/error | Skeleton, error + Retry | `ui/src/ChartSkeleton.svelte`, `ui/src/App.svelte` | `ChartSkeleton`, `.msg .retry` |
| Chart foot | Range tabs (1D, 5D, ...), go-to-date button | `ui/src/App.svelte` | `.ranges`, `RANGES`, `.foot-btn` |
| Replay bar (below chart) | Play/step/speed | `ui/src/ReplayBar.svelte` | `ReplayBar` |
| Practice / paper (below chart) | Practice quiz, paper trading | `ui/src/Practice.svelte`, `ui/src/Paper.svelte` | `PracticeView`, `PaperView` |
| Strategy dashboard (below chart) | Backtest dashboard | `ui/src/Strategy.svelte` | `StrategyDashboard` |
| Watchlist side rail | Header "Watchlist" + hide button, list | `ui/src/App.svelte` -> `ui/src/Watchlist.svelte` | `.watch-rail`, `Watchlist` |
| Panel rail (far right) | Icon buttons grouped Symbol / Market / Tools | `ui/src/PanelRail.svelte` | `PanelRail`; items in `ui/src/lib/rail.ts` `RAIL_GROUPS`; click handlers `RAIL_PICK` in `App.svelte` |
| Footer | Gear, changelog, bell, credit, error, refresh, data-source status | `ui/src/Footer.svelte` | `Footer` |
| Undo toast | Timed undo bar | `ui/src/UndoFuse.svelte` | `UndoFuse` |
| What's new card | Post-update card | `ui/src/WhatsNew.svelte` | `WhatsNew` |

### 3a. Full-pane views (swap into the chart area via `view`, panel rail picks them)

Rendered in the `panel` snippet of `App.svelte`.

| View (rail item) | File | Component | Sub-tabs/parts |
|---|---|---|---|
| Technicals | `ui/src/Technicals.svelte` | `Technicals` | `FoldSection` groups |
| Analysts | `ui/src/Analysts.svelte` | `Analysts` | |
| Earnings | `ui/src/Earnings.svelte` | `EarningsView` | |
| Stats and financials | `ui/src/Stats.svelte`, `PriceStats.svelte`, `Peers.svelte`, `Financials.svelte` | `StatsView`, `PriceStats`, `Peers`, `FinancialsView` | |
| Ownership | `ui/src/Ownership.svelte` | `OwnershipView` | |
| Options | `ui/src/Options.svelte` | `OptionsView` | tabs: chain, `OptionsAnalytics.svelte`, `Strategy.svelte`, `OptionsCompare.svelte`, `OptionsProfile.svelte` |
| Order book | `ui/src/OrderBook.svelte` | `OrderBook` | Group select, asks, spread, bids; not-crypto, loading, empty and failed looks; `ui/src/lib/depth.ts`, feed in `src-tauri/src/depth.rs` |
| News | `ui/src/News.svelte` | `News` | Headlines / live wire (`NewsFlow.svelte`) |
| Market | `ui/src/Market.svelte` | `MarketView` | Overview/Heatmap, `Correlation.svelte`, `Macro.svelte`, `MarketBreadth.svelte`, `YieldCurves.svelte` |
| Events | `ui/src/Events.svelte` | `EventsView` | Economic, `WatchCalendar.svelte`, `MarketCalendar.svelte`, `IpoCalendar.svelte` |
| Screener / watchlist table | `ui/src/Screener.svelte`, `PineScreener.svelte`, `AssetScreener.svelte`, `ScreenFieldPicker.svelte` | | |
| Portfolio | `ui/src/Portfolio.svelte` | `PortfolioView` | |
| Paper | `ui/src/Paper.svelte` | `PaperView` | `Broker.svelte`, `PaperJournal.svelte` |
| Not available stub | `ui/src/NotAvailable.svelte` | `NotAvailable` | |

### 3b. Watchlist internals (`ui/src/Watchlist.svelte`)

| Region | What you see | File | Component/function |
|---|---|---|---|
| Group tabs | All / group tabs, "+" new group | `ui/src/Watchlist.svelte` | `role="tab"` buttons |
| Sort / flag filter / view icons | Sort keys, flag select, then table, heatmap, filter and import-export icons | `ui/src/Watchlist.svelte`, `ui/src/WatchIO.svelte` | `.keys`, `.flagsel`, `WatchIO` |
| List rows | Symbol, price, change, sparkline | `ui/src/Watchlist.svelte` | row loop; `Sparkline` |
| Table view | Column table | `ui/src/WatchTable.svelte` | `WatchTable`; columns `ui/src/lib/watchColumns.ts` |
| Group dividers | Drag headers | `ui/src/WatchDivider.svelte` | `WatchDivider` |
| Row right-click menu | Flag, group, remove | `ui/src/WatchRowMenu.svelte` | `WatchRowMenu` |
| Hover peek card | Mini quote on symbol hover | `ui/src/PeekCard.svelte` | `peek` action in `ui/src/lib/peek.svelte.ts` |

---

## 4. Modals and overlays (opened from `App.svelte`, rendered after the footer)

```
+-- backdrop -------------------------+
|  +-- panel (dialog) -------------+  |
|  | header: title        [x]      |  |
|  | nav / tabs | body             |  |
|  +-------------------------------+  |
+-------------------------------------+
```

| Overlay | File | Component | Regions (where to look) |
|---|---|---|---|
| Settings | `ui/src/Settings.svelte` | `Settings` | Header (title, search, close); left `.nav` tablist from `TABS`; body is one `{#if tab === "..."}` block per tab: display, hotkeys, chart, notifications, data (Market data), ai, backup, connections |
| Color picker (in Settings) | `ui/src/ColorPicker.svelte` | `ColorPicker` | |
| Settings search | `ui/src/lib/settingsSearch.ts` | | index of fields |
| Alerts | `ui/src/AlertsOverlay.svelte` | `AlertsOverlay` | Tabs: alerts, history, delivery |
| Alerts tab | `ui/src/Alerts.svelte` | `Alerts` | form, AI describe (`AiAsk.svelte`), list, `SnoozeMenu.svelte`, `AlertModeControls.svelte`, `ChartAlerts.svelte` |
| Group alerts / delivery | `ui/src/GroupAlerts.svelte`, `ui/src/AlertDelivery.svelte` | | |
| Backtest | `ui/src/BacktestOverlay.svelte` wraps `ui/src/Backtest.svelte` | `BacktestOverlay`, `BacktestView` | Tabs from `TABS`: Strategy, Build, Report, Optimize, Sweep, Robustness, Audit, Runs; parts in `ui/src/backtest/` (`Dashboard`, `Filters`, `Audit`, `MonteCarlo`, `SweepHeatmap`, `WalkForward`, `RunTable` (holds `RunCompare`), `SavedVariants`, `BestConfig`, `AiOptimizer`, `Strategist`, `PythonStrategy`, `Futures`, `Workflow`, `MoreMetrics`) `.svelte` |
| Indicators | `ui/src/Indicators.svelte` | `Indicators` | Template toolbar, category nav, search, list; per-indicator settings in `focus` mode |
| Pine editor | `ui/src/PineEditor.svelte` | `PineEditor` | Saved-scripts nav, tabs (editor/versions/log), autocomplete `.pop` |
| Pine settings sheet | `ui/src/PineSettings.svelte` | `PineSettings` | Inputs / Style tabs |
| Command search (Ctrl+K) | `ui/src/CommandSearch.svelte` | `CommandSearch` | logic `ui/src/lib/command.ts` |
| Symbol search (inline) | `ui/src/Search.svelte` | `Search` | |
| Shortcut sheet | `ui/src/ShortcutSheet.svelte` | `ShortcutSheet` | rows `ui/src/lib/shortcuts.ts` |
| Changelog | `ui/src/Changelog.svelte` | `Changelog` | |
| Tour | `ui/src/Tour.svelte` | `Tour` | steps `ui/src/lib/tour.ts` |
| Date field widget | `ui/src/DateInput.svelte` | `DateInput` | |
| What-if (options) | `ui/src/WhatIf.svelte` | `WhatIf` | |

---

## 5. Tray menu and tray text

Not a webview: built in Rust.

| Part | File | Function |
|---|---|---|
| Tray icon, tooltip, title text | `src-tauri/src/tray.rs`, `src-tauri/src/trayicon.rs` | `build`, `update`, `tooltip`, `title` |
| Menu items (Open, Switch symbol, rotate, top mover, floating ticker, extended hours, percent, always on top, start hidden, launch at login, updates, Quit) | `src-tauri/src/tray.rs` | `menu`, `on_menu` |
| Alert items (Pause all alerts, Do not disturb submenu) | `src-tauri/src/alert_tray.rs` | `append_menu` |

---

## Shared pieces

| Thing | Where |
|---|---|
| Global theme, colors, tokens (`--up`, `--down`, `--spring`), dialogs, menus, buttons | `ui/src/theme.css` (only global stylesheet; every other style is scoped in its `.svelte`) |
| Shared button looks: `.btn`, `.btn.primary`, `.btn.danger`, `.btn.icon` (icon-only), `.btn-group` (related actions) | `ui/src/theme.css` |
| Shared line icons for icon-only buttons | `ui/src/Icon.svelte` (`<Icon name="refresh" />`) |
| Display customisation (user colors, text size) | `ui/src/lib/display.ts` |
| Animations (`dialog`, `sideIn`, `expand`, `popIn`, `fadeOut`, `tint`) | `ui/src/lib/motion.ts` |
| Custom selects, menus, jelly buttons, tooltips (DOM-level) | `ui/src/lib/micro.ts` (`install`) |
| Spinner/visual atoms | `ui/src/ThinkingOrb.svelte`, `ui/src/AnimatedNumber.svelte`, `ui/src/Sparkline.svelte`, `ui/src/FoldSection.svelte`, `ui/src/ChartSkeleton.svelte` |
| Types for payloads | `ui/src/lib/types.ts` |
| Number/price formatting | `ui/src/lib/format.ts` |
| State stores (`*.svelte.ts` in `ui/src/lib/`) | `layoutStore`, `indicatorStore`, `studyStore`, `drawStripStore`, `drawingStyleStore`, `drawGroupStore`, `pineStore`, `paneStore`, `compareStore`, `fxStore`, `heatmapStore`, `breadthStore`, `watchMetaStore`, `prefsStore`, `chartAlertStore`, `strategyLib`, `workflow`, `peek`, `whatsNew`, `tickFeed`, `alertMode`, `quoteHotkey`, `typeStore`, `rrStore`, `runLog` |
| Most window state | Local `$state` in `ui/src/App.svelte` (view, symbol, range, interval, open flags for each modal) |
| Keybind definitions and labels | `ui/src/lib/keybinds.ts` (`ACTIONS`, `CATEGORIES`, `keyLabel`) |
| Keybind dispatch, app level | `ui/src/App.svelte` (`onKey`, `railKey` from `ui/src/lib/rail.ts`) |
| Keybind dispatch, chart level | `ui/src/Chart.svelte` (`onKey`, `hotkey`) |
| Keybind editor UI | `ui/src/Settings.svelte` (tab `hotkeys`) |
| Global OS hotkeys (show/hide, quick quote) | `src-tauri/src/hotkey.rs`, `src-tauri/src/quickquote.rs` |
| Context menus | Chart price menu: `ui/src/Chart.svelte` (`openPriceMenu`, `.price-menu`) + `ui/src/lib/priceMenu.ts`; watchlist row menu: `ui/src/WatchRowMenu.svelte`; custom selects: `ui/src/lib/micro.ts` |
| Rail items / order | `ui/src/lib/rail.ts` (`RAIL_GROUPS`, `RailId`) |
| Error reporting to Rust | `ui/src/main.ts` (`report_ui_error`) |
| Dev preview mock backend | `ui/preview-mock.ts` |

## Not UI footnote: behaviour that lives in Rust

| Behaviour | File |
|---|---|
| Main window creation, size (1100x680 default), position restore, theme background, chart-window open | `src-tauri/src/window.rs`, `src-tauri/src/chartwin.rs` |
| Quick quote window size (340x230), show/hide, hotkey | `src-tauri/src/quickquote.rs` |
| Floating ticker window width/height, geometry persistence, row payload | `src-tauri/src/ticker.rs` |
| Tray tooltip/title text and rotation | `src-tauri/src/tray.rs` |
| Window config, version, CSP | `src-tauri/tauri.conf.json` |
