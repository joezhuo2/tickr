<p align="center"><img src="assets/tickr-banner.png" alt="tickr" width="100%"></p>

<p align="center">
  <a href="https://github.com/joezhuo2/tickr/releases/latest"><img src="https://img.shields.io/github/v/release/joezhuo2/tickr?logo=github&color=orange" alt="release"></a>
  <a href="https://github.com/joezhuo2/tickr/releases"><img src="https://img.shields.io/github/downloads/joezhuo2/tickr/total?logo=github&color=blue" alt="downloads"></a>
  <a href="https://github.com/joezhuo2/tickr/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/joezhuo2/tickr/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-lightgrey" alt="platform: Windows | macOS">
  <a href="https://v2.tauri.app"><img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2"></a>
  <a href="https://svelte.dev"><img src="https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white" alt="Svelte 5"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/joezhuo2/tickr?color=green" alt="license"></a>
</p>

<p align="center">
  <a href="#download">Download</a> •
  <a href="#features">Features</a> •
  <a href="#settings-and-keybinds">Keybinds</a> •
  <a href="#screenshots">Screenshots</a> •
  <a href="#data">Data</a> •
  <a href="#files">Files</a> •
  <a href="#development">Development</a> •
  <a href="#contributing">Contributing</a> •
  <a href="#license">License</a>
</p>

> tickr is a stock watcher and trading practice app for the Windows tray and
> macOS menu bar. Hover over the tray icon for a quote, or use a global hotkey
> to open charts, watchlists, alerts and market research. Compare two charts,
> replay historical candles, and practice trades with simulated orders or
> randomly selected setups. Backtest entry and exit rules, screen your
> watchlist, add studies and drawings, and quiz yourself on candle and chart
> patterns.

<p align="center"><img src="assets/tickr-demo.gif" alt="Tickr demo showing linked chart crosshairs, candle-by-candle replay, a simulated order filling, and a historical practice result" width="100%"></p>

## Download

Get the latest installer from
[Releases](https://github.com/joezhuo2/tickr/releases/latest):

- **Windows:** `tickr_x.y.z_x64-setup.exe`. Installs per user, no admin
  prompt.
- **macOS:** `tickr_x.y.z_universal.dmg` (Apple silicon and Intel), macOS 10.15
  or later. Drag tickr into Applications.

### First launch

tickr is not code-signed yet, so both systems warn the first time you open
it. The builds come from the public
[release workflow](.github/workflows/release.yml), so you can check what went
into them.

#### Windows

- SmartScreen says "Windows protected your PC".
- Click **More info**, then **Run anyway**.
- You only see this once.
- If Microsoft Defender removes tickr as `Trojan:Win32/Bearfoos` (a false positive on the unsigned build), update to the newest release, or restore it under **Windows Security > Protection history**.

#### macOS 15 (Sequoia) or later

- Open tickr and close the warning that it can't be verified.
- Go to **System Settings > Privacy & Security**, scroll down to the message about tickr and click **Open Anyway**, then confirm with your password.

- **macOS 14 or earlier:** right-click tickr in Applications, choose
  **Open**, then **Open** again.
- **macOS says tickr "is damaged and can't be opened":** the download was
  quarantined. Run this, then open it again:

  ```bash
  xattr -dr com.apple.quarantine /Applications/tickr.app
  ```

### Updates

From v0.5.1, tickr updates itself. It checks GitHub 30 seconds after launch
and every 12 hours. When a new version is out, the tray tooltip says so and
the update item in the tray menu reads **Install vX.Y.Z and restart**.
Nothing installs until you click it. tickr then downloads the update, checks
its signature against the key built into the app, installs it and restarts.
The first-launch warnings above don't come back after an update.

**Check for updates** checks right away. Turn off **Check for updates
automatically** to stop the background checks. Versions before v0.5.1 can't
update themselves: install v0.5.1 once from Releases.

## Features

- **Display settings:** choose System, Light or Dark, text size from 100% to 150%, and standard or accessible blue/orange gain and loss colors. Changes apply immediately and are saved.

### Theme colors and fonts

- Settings > Display also has a **Main color** (the accent on buttons, links and highlights) and a **Sub color** (the background; text, panels and borders are derived from it, and it decides light or dark by itself, overriding Theme).
- Both open a themed color picker with a saturation and brightness square, a hue slider, presets and a hex box; changes preview live, and Reset returns to the theme's own color.
- **Font** and **Number font** pick from font families already on your computer, so a choice that is not installed falls back to the next in its list.
- Below them, **Colors** lists every color tickr draws with (interface, gain/loss and every chart overlay and marker), each with its own picker and Reset; a color set there wins over Main, Sub and the gain/loss palette.
- **Reset to defaults** at the top of Display clears every color choice at once.
- All of these are remembered on this computer and are included in Backup.

### Tray and hotkey

#### Tray icon

- The company logo with an up/down badge.
- Hover for the quote, left-click to open the window, or to close it again the way the hotkey does if it's already open and focused.
- Right-click holds every on/off setting: show pre-market/after-hours, show change as % or $, always on top, unload window when minimized, start hidden, launch at login, check for updates automatically and, on macOS, show price in menu bar.
- If something needs attention (the hotkey is taken, or launch at login could not be changed), the tooltip ends with a ⚠ line.

#### Tray symbol and floating ticker

- The tray icon can show your selected symbol, each watchlist symbol in turn, or the watchlist's top mover (Settings > Display > Tray, off by default).
- The right-click menu lists your watchlist under **Switch symbol**, and **Floating ticker** opens a small always-on-top strip of watchlist prices that you can drag anywhere.

#### Global hotkey

- **Global hotkey** (default `Ctrl+Alt+K` on Windows, `⌘⇧K` on macOS): opens the window, or minimizes it if it's focused.
- On macOS, where tickr has no Dock icon, it hides the window instead (or unloads it, when unload is on).
- Change it in [Settings](#settings-and-keybinds).
- If another app owns the hotkey at startup, the window footer shows the error until you pick one that works.

#### Quick quote

- Set a second global hotkey in Settings > Hotkeys to open a small quote box from anywhere, even with the window closed.
- Type a ticker and press Enter; press Enter again to open its chart.

#### Tray alert state

- The tray icon shows an orange dot after an alert triggers until you open the window or the Alerts overlay.
- **Pause all alerts** and **Do not disturb** (1 hour, 4 hours, until turned off) are in the tray menu and the Alerts overlay; Do not disturb still records triggers.
- Clicking an alert notification opens tickr on that alert's symbol (on Windows, while the toast is on screen), and a tray click does the same while the dot shows.

#### What's new

- After an update a small card lists the version's highlights with a link that opens the changelog at that version.
- Reopen it with `what's new` in the command search.

#### Changelog

- The button between Settings and Alerts in the footer (or `changelog` in the command search) opens every release's notes in an overlay.
- Versions load as you scroll, the list on the left jumps to a version, the search box filters to matching entries, and the arrow at the bottom right scrolls smoothly back to the top.

#### Launch at login

- **Launch at login** is off until you turn it on.
- Once on, it survives upgrades: tickr re-registers itself if an installer removed the entry, unless you turned it off in Task Manager.

#### Unload when minimized

- **Unload when minimized** (on by default): minimizing destroys the web view, so the app drops to one process using about 7 MB.
- The hotkey reopens it already painted with the last chart and quote, then refreshes in the background.
- The window opens on a dark or light background to match the OS theme, so it never flashes white.

Windows may hide new tray icons in the overflow menu (^). Drag it onto the
taskbar to keep it visible.

### Chart

#### Symbol and range

- Open search (the Search button in the rail's Tools section, S or Ctrl+K) to change the symbol, pick a range from 1D to Max and choose a chart type.
- Search filters by asset type and exchange, and exact ticker matches come first.
- Press Enter on a typed ticker to open it directly. 1D, 5D and 1M charts reload about once a minute.
- With the chart focused, typing a letter or digit that is not a keybind opens search with that text.
- Most letters are keybinds by default; unbind one in Settings (Backspace) to type it straight into search.
- Economic series are symbols too: `FRED:<ID>` (for example `FRED:DGS10`) and `WB:<ISO3>:<INDICATOR>` chart FRED and World Bank series, and search suggests 67 common FRED series.

#### Spreads and ratios

- Type two symbols joined by `/` for a ratio (`NVDA/SPY`) or `-` for a spread (`AAPL-MSFT`) to chart the pair as candles.
- Open and close come from the two symbols' opens and closes; high and low are the larger and smaller of those, since the real intrabar extremes are unknown; there is no volume.
- Text with a dash is tried as one symbol first, so BRK-B and BTC-USD open normally.
- Formulas take `+ - * /`, parentheses and numbers across up to eight symbols, such as `(AAPL+MSFT)/2`, `NVDA/AMD/INTC` or `GLD-2*SLV`.
- They work in search and the command bar; in the command bar, write them without spaces.
- Inside a longer formula a dash is always a minus, so a dashed ticker such as BTC-USD only works in the two-symbol form.
- If one symbol fails to load, the error names it.
- A spread or ratio is not saved as the app's symbol and cannot be used for news, analysts, earnings, stats, options, ownership, alerts, paper trading or the watchlist.

#### Search and commands

- The search window also runs short typed commands.
- Each result shows what Enter will do before it runs, and an incomplete command says what is missing (`alert nvda >= …` needs a price).
- Commands ignore case and extra spaces, and a ticker left out means the current symbol:
  - Symbols: `nvda`, `nvda 5m`, `nvda 1y`, `nvda 1y 1d`, `nvda/spy 1y` (a ratio; `aapl-msft` is a spread); a bare `5m`, `1y` or `max` changes the current chart.
    - Ranges are 1d, 5d, 1mo, 6mo, ytd, 1y, 5y and max; anything else like `1m`, `4h` or `1w` is a candle length.
  - Alerts: `alert nvda >= 170` (also `>`, `<=`, `<`, `above`, `below`, or `add alert …`), `alert >= 170`, `alert nvda +5%` / `-5%` (day move), `alert nvda trail 3%`, and indicator alerts in the Strategy syntax on the current candle length, such as `alert nvda crosses_above(rsi(14), 70)`.
  - Panels: `news`, `options`, `earnings`, `analysts`, `stats`, `financials`, `market`, `events`, `watchlist`, `technicals`, `paper`, `strategy`, `screener`, `alerts`, `settings` or `settings theme` (jumps to and flashes that setting), `second chart`, `new window`, `refresh`, `toggle overview`, `indicators`, `templates`, `keyboard shortcuts` (the shortcut sheet), `what's new`, `changelog`, `why is it moving` and `export ics` (Events calendar file).
  - Links and data: `yahoo`, `tv` and `sec` open the current symbol on Yahoo Finance, TradingView or SEC EDGAR; `csv` lists imported CSV datasets, which open as `CSV:<name>`.
  - Chart: `type candles` (any chart type, such as `type heikin ashi`), `scale log|linear|percent`, `goto 2024-03-15`, `extended on|off`, `compare spy` (overlay another symbol on the percent scale), `uncompare spy`, `compare off`, `save image`, `zen` or `fullscreen`.
  - Layouts: `layouts`, `layout <name>`, `save layout <name>`.
  - Watchlist: `watch nvda` or `star nvda`, `unwatch nvda`, `add nvda to Tech`, `remove nvda from Tech`, `group Tech`.
  - Indicators and drawings: any study or overlay by name (`rsi` and `macd` toggle the RSI and MACD studies, `vwap on`, `bollinger off`, `ichimoku`, `supertrend`, `volume profile`, `key levels`, ...), `analyze`, `draw trendline` (or `level`, `fib`, `box`, `ray`, `text`, `note` and the other tools), `hide drawings`, `show drawings`, `delete drawings` (unlocked ones on the current chart).
  - Paper and modes: `buy 10`, `sell 5`, `buy 10 limit 180`, `sell 5 stop 150`, `short 10`, `cover 10` on the current symbol (open another symbol first to trade it), `replay`, `replay 2024-03-15`, `practice`, `backtest`.
- Press Up in an empty command search to recall earlier commands, and chain several with `;` (for example `nvda; 1y; rsi`).
- A chain stops at the first command that fails and says which one.
- After a command that changes something (an alert, the watchlist, a paper order, drawings, a study, the chart type, scale, range, candle length or symbol), an **Undo** pill shows at the bottom right for 4 seconds while its accent outline burns down.
- Click it or press Ctrl+Z to put things back: the alert is removed, the watchlist and groups return to how they were, the paper account returns to its state just before the order, deleted drawings come back.
- Hovering pauses it.
- Opening panels, Settings, refresh, replay and practice show no pill.

#### Sessions and time zone

- Extended-hours candles can be shown or hidden on the chart without changing the tray quote setting.
- Pre- and post-market sessions are shaded, and chart times can use the exchange or local time zone, UTC, or any named zone such as Europe/Berlin (intraday candles only; daily candles keep exchange dates).
- Session break lines mark the first candle of each trading day on intraday charts.

#### Second chart and grids

- The toggle (J by default) opens a second chart pane, side by side or stacked, with its own symbol and range.
- Crosshair time is linked across both charts.
- Turn on **Sync** to pan and zoom both panes together.
- The **Grid** menu next to 1 / Side / Stack shows three to eight charts: 1+2, three columns or rows, 2×2, 1+3, 1+4, 3×2, 1+6 or 4×2.
- Each extra chart has its own symbol box, range and interval and follows the main symbol until you pick one; crosshairs link all charts and Sync pans them together.
- Drag an extra chart past its first candle to load older candles. tickr saves the layout across launches.
- The Grid menu also has 9, 10, 12, 14 and 16-chart layouts (3×3, 1+8, 5×2, 2×5, 4×3, 3×4, 7×2, 4×4, 1+15), grouped by count; big grids load four charts at a time.

#### Layouts

- The layouts button in the chart toolbar saves the whole chart setup under a name: symbol, range, interval, chart type, studies with their settings and panes, the chart grid with each extra chart's symbol and interval, and which Pine scripts are on.
- Load, overwrite, rename or delete saved layouts there or from the command search.
- Layouts are included in Backup.

#### Chart windows

- The window button next to the layout control (= by default) opens the current symbol in a new window.
- Each window keeps its own symbol, range, candle length, chart type and view, and you can open as many as you like.
- Closing one just closes it; the main window keeps its saved size, position, symbol and layout.
- With Alpaca keys, chart windows also update from the live stream; without keys, or if the stream drops, they refresh every 15 seconds.
- Chart windows open when you quit reopen on the next launch with their symbol, interval, size and position.
- The crosshair follows across chart windows, and a link button beside Open in new window keeps the symbol in sync between linked windows.

#### Recent symbols and history

- Open search with nothing typed to see the last 10 symbols you viewed and a few example commands.
- The Back and Forward buttons (or Alt+Left and Alt+Right) step through this session's symbols, and B jumps to the previous one, so pressing it again toggles between two.
- The search window scales open over a lightly blurred view of the app; Escape or a click outside closes it.

#### Chart types

- Line, Area, Baseline, Candles, Hollow candles, Bars (OHLC), Heikin Ashi, Renko, Range bars, Line break, Kagi, Point & Figure, Step line, Line with markers, HLC area, High-low, Columns, Volume candles and TPO, from the **Chart type** menu next to the price scale or by pressing C to cycle.
- HLC area draws the high, low and close lines and fills the bands between them.
- Volume candles are as wide as their volume relative to the bars on screen.
- TPO draws a market profile per session with the point of control and the 70% value area highlighted.
- A TPO session is one day on intraday charts (30-minute periods), one month on daily bars and one year on weekly or longer.
- Volume footprint is not offered: it needs tick data with bid and ask volume.
- Baseline colors the line green above and red below the previous close on 1D, or the first bar on screen otherwise.
- Heikin Ashi and Renko show smoothed prices, so the tooltip values are not traded prices.
- Renko bricks are one 14-bar average true range tall, are built from closes, and are not evenly spaced in time.
- Range bars, Line break, Kagi and Point & Figure work the same way: they are rebuilt from the candles on screen (so replay and practice never see future data), drawn evenly spaced by index, and studies compute on the transformed series.
- Tick data is not available, so a range bar walks each candle as open, low, high, close (or open, high, low, close on a down candle) and splits it into several bars when it covers more than one range; the real intrabar order is unknown.
- Next to the menu, a box takes the range size (0 uses the 14-bar ATR), the Line break count (2 to 5, default 3), the Kagi reversal (0 uses ATR, in price or percent), or the Point & Figure box size (0 uses ATR) and reversal boxes (default 3).
- Kagi and Point & Figure use closes only.
- These settings are kept in local storage and included in settings backups.

#### Price scales

- Linear, logarithmic, or percentage change rebased to the first visible candle as you pan and zoom.
- Press L to cycle scales.
- The **Left price scale** button in the chart bar on the left adds a second scale on the left: the same labels as the right, or percent change from the first visible bar.
- **Indexed to 100** (100 in the scale menu) shows each price relative to the first visible candle, set to 100.
- Settings > Chart > Price scale can invert the scale (higher prices at the bottom), tag the visible high and low on the axis and show dividend-adjusted candles on Yahoo charts.
- Alpaca, imported, spread and ratio charts stay raw, and backtests, alerts and Analyze keep using raw prices.
- The **Compare** button next to it (or `compare spy`) overlays up to 4 other symbols on the percent scale, each a coloured line rebased to the first visible bar where it has data, with its change at the crosshair in the legend.
- Type a symbol and press Enter to add it; click a symbol's chip to remove it.
- Compare lines use the main chart's range and candle length, show only on the percent scale, refresh with the main chart on intraday candles, and the list is saved across launches and in Backup.

#### Panes

- Hover a pane for its buttons at the top right.
- RSI, MACD, Stochastic, OBV and Seasonality panes move up or down, **Merge** puts a pane into the one above (or into the price pane) as an overlay with its own autoscaled range, and **Unmerge** splits them again.
- A merged pane shows the first study's scale on the right and the second's on the left.
- **Maximize** fills the chart with one pane, the price pane included; the same button, Escape, or a double-click on a lower pane's header restores it.
- Order, merges and the left scale are saved and shared by every chart.
- Hover an indicator's name in the legend for Hide/Show, Settings and Remove; hidden indicators keep their place.
- Drag the border between the price chart and RSI, MACD or any other pane, or focus it and use the arrow keys, to resize them; double-click resets.
- Heights are kept in layouts and Backup.

#### Drawings

- The chart bar on the left edge of the chart places levels, trendlines, text, freehand pen strokes, boxes, rays, Fibonacci retracements, long / short positions and anchored VWAPs, saved per symbol.
- Tools are grouped into Lines, Fibonacci and Gann, Patterns, Measure, Shapes and Text.
- Each group shows its last-used tool; hold the button, click its corner or press Right arrow for the rest.
- Star a tool to pin it to a favorites row, which is kept in Backup.
- Keys 1 to 5 pick the level, trendline, text, ruler and pen tools; `[` `]` `;` `'` `/` pick box, ray, Fibonacci, position (R:R) and anchored VWAP.
- A position is drawn from the entry to the stop and shows the stop distance and the 2R target, and its stop and target drag separately with their distance in R; an anchored VWAP starts at the candle you click.
- Drag to move them or adjust trend endpoints, and Delete removes the selection.
- Drawings, notes, targets and Fibonacci extensions can be placed in the empty space right of the latest candle; a future point keeps its date and time, so it stays put as new bars arrive and when you switch intervals.
- Ctrl+Z undoes, Ctrl+Shift+Z redoes, and Escape returns to Cursor (Cmd on macOS).
- Ctrl+C copies the selected drawing and Ctrl+V pastes it a few bars right and a little lower, on this or any other symbol; Ctrl+D or **Clone** in the style row copies it in place the same way.
- A pasted copy is unlocked, selected and can be undone.
- The ruler measures price, percent, bars and elapsed time without saving.
- The other groups add a parallel channel, vertical line, horizontal ray, arrow, price range, date range, trend-based Fibonacci extension and pitchfork.
- Channel, Fibonacci extension and pitchfork take three clicks: the first two set the base move and the third sets the channel width, the projection start, or the second pitchfork tine.
- A **Measured move** (three clicks: A, B and C) projects the A to B move again from C and prints the target price at the end.
- It also has arrow up and arrow down markers (one click), a **Callout** (click the anchor, then where the text box goes, then type; double-click it or use **Edit** to change the text), **Elliott impulse** (six clicks, labelled 0 to 5) and **Elliott correction** (four clicks, 0, A, B, C), an **XABCD harmonic** (five clicks; it shades the XAB and BCD triangles and prints the AB/XA, BC/AB, CD/BC and AD/XA ratios on the dashed XB, AC, BD and XD lines) and **Head and shoulders** (five clicks: left shoulder, first neckline point, head, second neckline point, right shoulder; the neckline is extended across the pattern).
- It also has a **Gann fan** (two clicks: the origin and the 1x1 point; rays from 1x8 to 8x1, labelled), a **Fib fan** (two clicks; rays from the first point through the 0.236 to 0.786 levels of the move at the second point), **Fib time zones** (two clicks set the unit width; vertical lines at 0, 1, 2, 3, 5, 8 … 89 units), an **Ellipse** (two clicks for the corners, lightly filled), a **Polyline** (click to add points, double-click or Enter to finish, Escape cancels), a **Brush** (a wide see-through highlighter stroke, drawn like the pen) and **Icon** stamps (pick check, cross, star, flag, question, exclamation or an up or down triangle in the row under the toolbar, then click; select an icon to change it).
- It also has Fib circles, Fib arcs, Fib channel, Gann box, Schiff and modified Schiff pitchforks, trend angle (shows its angle), info line (shows the price change, percent, bars and time), triangle, arc, curve, ABCD and three drives patterns, bars pattern (pick a range of bars, then drag the copy where you want it) and price label.
- The eraser and every tool in the bar's flyouts can be given a hotkey in Settings > Hotkeys > Draw.
- They are unbound by default.
- Shift-click drawings or Shift-drag a box to select several; drag one to move them all, or press Delete to remove them.
- Dragging across a drawing that is not selected pans the chart; click it to select it, then drag to move it.
- The eraser deletes drawings you click or drag over (Ctrl+Z undoes it).
- The lock-shaped **Stay in tool** button keeps the current tool armed after each drawing.
- **Objects** opens the object tree: every drawing on the chart, newest first, with its price or text.
- Click a row to select it and scroll it into view (a note opens its popover), and each row can be hidden, locked, deleted or, for text and callouts, renamed.
- Hide all / Show all, Lock all / Unlock all and Delete all… (unlocked drawings only, after a confirm) act on the whole chart.
- A locked drawing ignores clicks on the chart, so it cannot be moved, resized or deleted there; select it from the list to unlock it.
- Hidden and locked states are saved with the drawing, and replay and practice runs keep their own lists.
- The **Note** tool (`` ` ``) pins a multi-line note to a candle: it shows as a small marker, hovering shows the text, and clicking opens a popover to edit it, pick a color or delete it. Notes stay on their candle when you change the candle interval, appear on the second chart and chart windows, are hidden by Hide and during bar replay, and are listed under Notes in the Alerts panel, where clicking one scrolls the chart to it. Select a drawing to style it: a row under the toolbar sets its color, line width (1 to 8 px), a dashed line, and **Lock**, which stops it being moved or deleted until unlocked. **Intervals** sets which candle intervals it shows on: All intervals, or any of Minutes, Hours, Days and Weeks/Months. On other intervals it is not drawn and cannot be clicked, and **Objects** greys it out as hidden on this interval. **Default** saves the style as the starting style for new drawings of that tool, and **Templates** lists named styles: type a name and **Save style** to keep the current one, click a template to apply it, or × to delete it (up to 20). **Magnet** snaps new points and dragged endpoints to the open, high, low or close of the candle under the cursor when within 12 pixels, and **Hide** hides every drawing until you click it again. Drawings, Magnet, Hide, the study toggles, indicator favorites and hidden legends are all restored when you relaunch tickr.
- The object tree has **groups**: create named groups, nest them up to eight levels and move drawings in; hiding or locking a group applies to everything inside it.

#### Chart bars

- The row above the chart holds Back and Forward, the interval, chart type, scale and layout controls, the date ranges and Go to date; when the window is narrow the interval-to-layout controls collapse into a **More** menu instead of wrapping.
- A vertical bar on the chart's left edge, styled like the panel rail, holds Show or hide stock overview, Indicators, Compare, extended hours and Overnight (on 1D), the drawing tools and the chart actions (copy image, save image, copy CSV, left price scale, auto price scale and reset zoom when they apply).
- It scrolls when the window is short, and Up, Down, Home and End move along it.
- Nothing sits under the chart, so it uses the full height.

#### Overnight

- On the 1D range with extended hours on, the **Overnight** toggle next to extended hours adds US overnight session candles (8 pm to 4 am Eastern, Sunday to Thursday nights) for US stocks on intraday intervals.
- Yahoo has no overnight data, so these come from Alpaca's `overnight` feed (derived from Blue Ocean ATS, 15 minutes delayed) and need Alpaca keys in Settings, whichever data source is chosen.
- Overnight candles are shaded like extended hours and never count toward the regular session, so the opening range, key levels and `day_high` / `day_low` ignore them.
- When the keys are missing or Alpaca refuses the request (the feed may need a market data subscription), the chart loads without them and says why.
- Crypto, forex, futures, CSV charts and daily or longer intervals never get them.

- **Grid lines and watermark:** turn the chart grid off, or show a faint
  symbol and interval behind the candles, included in saved images.

#### CSV as a symbol

- Every imported CSV dataset opens as `CSV:<name>` from symbol or command search (type `csv` to list them), with studies, drawings, replay, backtest and a 1D view.
- These symbols make no quote, news or fundamentals requests and cannot be added to the watchlist, alerts or live paper trading.

#### Candle interval

- Choose Auto to keep the default resolution for each range, or pick any interval from 1m to 1M at any time.
- Besides Yahoo's intervals the list has 2m, 3m, 10m, 45m, 2h, 3h, 4h, 2D and 3D, and Custom… takes any length you type: minutes (`7m`, 1 to 1440), hours (`4h`, 1 to 24), days (`2D`, 1 to 30), weeks (`3W`, 1 to 8) or months (`2mo`, 1 to 12).
- These are built from the largest native interval that divides them (45m from 15m, 2h and 4h from 30m, or 60m on 6M to 1Y, 2m and 7m from 1m, 2D from 1D) with the same rules for Yahoo and Alpaca, so the base interval's history limits apply: 1m-based lengths only reach back about 30 days.
- Intraday bars start at each day's session open (the pre-market open with extended hours on), so a 4h chart has 09:30 and 13:30 bars and the last bar of the day can be shorter.
- N-day bars count trading days from each year's first session and need YTD, 1Y, 5Y or Max; N-week bars count weeks from Monday 5 January 1970; N-month bars count from January.
- Lengths you type are remembered in the list.
- If the current range cannot show that interval, tickr moves to the nearest range that can (5m on 1Y becomes 5m on 1M) and you scroll back for more.
- The choice is saved, and switching to a range that does not support it returns to Auto.
- On 1D the list also has seconds (1s, 5s, 10s, 15s, 30s) and tick intervals (10T, 100T, 500T, 1000T), built from real trades: Coinbase for crypto, Alpaca for US stocks with keys. They refresh every 2 seconds and give the volume delta studies real buy and sell volume.

#### Scroll back for history

- Drag or scroll past the left edge of the main chart, or zoom out when everything is already on screen, to load older candles at the same interval.
- Each step adds about as much history as is already loaded and the view stays where it was.
- Yahoo limits intraday history (about 30 days of 1m, 60 days of 5m to 30m, two years of 1h); with Alpaca keys, US stocks scroll back through Alpaca's years of history at the same interval.
- Intraday candles you load are also saved on this computer, so scrolling back reaches past Yahoo's limit over time (see [Files](#files)).
- Scrolling stops at 20,000 candles; daily and longer go back to the first listing.
- Analysis overlays and indicator panes are drawn over the older candles too, while the score, signals, targets and patterns stay computed from the range's own candles.
- The second chart does not scroll back.

- **Candle countdown:** on a live intraday chart, the bottom right corner shows
  the time left until the forming candle closes.
- **Tooltip:** hover the chart, or use ← and →, for time, open, high, low,
  close and volume.

#### Legend

- Each indicator label on the chart shows its value at the crosshair, or at the latest bar on screen when nothing is hovered.
- Bollinger shows upper / middle / lower, the opening range high / low, and MACD its line / signal / histogram.

#### Zoom and pan

- Scroll or pinch to zoom at the cursor (down to 10 bars), drag or scroll sideways to pan, and double-click to see the whole range again.
- With the chart focused, + and - zoom and 0 resets.
- The price axis fits the visible bars, and a zoomed view follows new bars at the right edge.
- The chart keeps 3 empty bars right of the latest candle, and you can drag further into the future, up to half the visible bars (at most 200).
- The time axis and crosshair continue there with future bar times, skipping weekends and closed hours like the real bars, and US market holidays, with half-days ending early.

#### Jump to latest

- A button appears at the chart's bottom-right once you scroll back; it, or End, returns to the newest bar and follows new candles again.

#### Go to date

- The calendar button above the chart, after the date ranges, opens a date box with a themed calendar (on intraday charts type the time too, as `YYYY-MM-DD HH:MM`; a date alone means 09:30).
- Picking a date centers the first candle at or after it and puts the crosshair there.
- On the main chart a date before the first loaded candle loads older candles at the same interval until the date is covered, showing "Loading history..." beside the box; closing the box or changing symbol, range or interval cancels it.
- If history runs out first (or at 20,000 candles) it goes to the earliest candle and says where history starts.
- Dates after the last candle are not accepted.
- Other charts, and bar replay, only move within the candles already loaded.

#### Price axis

- Drag the price axis up or down to stretch or compress the price scale.
- While it is set by hand the scale stays locked as you pan and zoom, and dragging the chart also moves it vertically.
- Double-click the axis, or use the **Auto price scale** button in the chart bar on the left, to fit the visible bars again; changing symbol, range or scale type also returns to auto.
- Crypto (Coinbase) and US stocks with Alpaca keys show bid and ask tags and the spread on the price axis; **Bid and ask labels** and **Bid and ask lines** are in Settings > Chart > Price scale.

#### Price menu

- Right-click the chart or the price axis, or click the + that appears when you hover the price axis, for actions at that price: add a price alert, add a level, place a simulated paper limit or stop order (the Paper ticket opens filled in), or copy the price.
- In replay only level and copy are offered.

- **Event dots** along the bottom of the chart; hover the candle for details:

  | Dot | Marks |
  | --- | --- |
  | Blue | Earnings report: quarter and EPS vs estimate (last four quarters) |
  | Orange | Analyst initiation, upgrade or downgrade: firm, ratings, new target |
  | Yellow | One of the 20 latest headlines |
  | Green | Ex-dividend date and amount (6M to Max) |
  | Purple | Stock split and ratio (6M to Max) |

  Dots stack when a candle has more than one. A news dot gets a smaller inner
  circle: green when that candle's headlines lean positive, red when they lean
  negative, and plain when neutral. Earnings, news and rating dots can be
  turned off in Settings.

#### Exports

- The chart actions at the bottom of the left chart bar (on extra grid charts and the chart window, hover the chart for them at its top right).
- One copies the chart as a PNG image, another its candles as CSV (time in UTC, open, high, low, close, volume).
- A button's icon pops to a check mark once the copy lands.
- The download button (or the `save image` command) saves the chart as a PNG file named after the symbol and date.

#### Zen mode

- **Zen mode** (F11 by default, or `zen` / `fullscreen` in search) hides the overview, both chart bars, the panel rail and footer and makes the window fullscreen; the drawing tools and export buttons go back onto the chart.
- Esc or F11 leaves it.

#### Refresh

- The button in the bottom bar fetches the quote and reloads the chart right away, then force-reloads the panel on screen (News, Earnings, Stats, Analysts, Events, Market, Options or the Watchlist cards).
- The bar says "<Panel> refreshed" or shows the error, and a failed refresh keeps what was already shown.
- **Background refresh** in Settings defaults to **Balanced**: quotes update every 15 seconds during regular trading, 60 seconds pre/post-market, and 15 minutes when closed.
- **Low-power** keeps that cadence while visible and slows it to 60 seconds, 5 minutes, and 30 minutes while hidden or minimized.
- Armed alerts keep their usual 15-second cadence in either mode.
- Low-power pauses automatic minute chart and watchlist refreshes while hidden and refreshes stale data when shown.
- Quotes also refresh promptly after system wake or network recovery.

### Replay and trading practice

#### Bar replay

- **Bar replay** (`Y`) starts at a historical date you choose.
- Play at an adjustable speed or step forward and back one candle at a time.
- Indicators use only the candles you've revealed. tickr hides live quotes and research panels during the session.
- Change the candle interval mid-replay to zoom in or out on the same moment: a higher-timeframe candle that is still forming is built from the finer candles revealed so far, never its final close, and stepping back stops at the moment you switched.
- The split layout stays on, and the second chart follows the same moment on its own interval; each step advances one candle of the main chart.

#### Paper trading

- **Paper trading** (`H`) simulates orders for long and short positions.
- Order types are market, limit, stop, stop-limit and trailing stop.
- A stop-limit becomes a limit order once its stop trades; a trailing stop follows the best price since you placed it by a fixed amount or a percent.
- Set commission and slippage, track realized and unrealized P&L, and review fills on the chart.
- A Performance panel shows the equity curve after each closed trade with return, win rate, profit factor, max drawdown, average win and loss, and Sharpe.
- The account used with current quotes is saved to `paper.json`.
- Replay uses a separate account for the session, and simulated market orders fill at the next revealed candle's open.
- Open limit and stop orders for the symbol on screen are drawn on the chart as dashed lines, green for buys and red for sells, with their stop-loss and take-profit when they carry one.
- Drag a line up or down to change that price; a move that would put a stop-loss or take-profit on the wrong side of its entry is refused and the line snaps back.
- A limit dragged through the market fills on the next price check, as it would if typed that way.
- An order can carry an optional **stop-loss** and **take-profit**: when the entry fills, tickr places both as exit orders, and filling one cancels the other (shown as OCO in Open orders).
- If a single candle reaches both, the stop-loss fills.
- The **Position size** row turns an account size, risk %, entry and stop into a share count, the amount at risk and the 2R target; it defaults to the paper account's equity and the current price, and **Use in ticket** copies the side, quantity, stop-loss and 2R take-profit into the order ticket.
- If Alpaca keys are saved (Settings > Market data), choose **Alpaca paper account** in the Paper view's account menu to send the ticket's market, limit, stop, stop-limit and trailing-stop orders (day or good-till-canceled) to your Alpaca paper trading account.
- Equity, positions and open orders then come from Alpaca, refreshed every 15 seconds and after each order, and Alpaca's rejections appear under the ticket. tickr only uses Alpaca's paper host, `https://paper-api.alpaca.markets`, and never the live trading API; live-account keys are rejected.
- Brackets, costs, performance stats, chart order lines, replay and practice stay with the local simulation.
- The **Account** menu at the top of the Paper view creates, renames, switches and deletes paper accounts, each with its own cash, positions, orders, history and journal.
- Your existing account becomes **Main**, and backups carry every account.
- Each account has a currency (USD, CAD, EUR, GBP, JPY, AUD, CHF or HKD); trades in another currency convert at the live rate, and an order is refused when no rate is available.
- Leverage runs from 1x to 100x with a maintenance margin, and the view shows used margin, free margin, margin level and buying power.
- When equity falls below maintenance, a margin call closes positions at market, largest loser first, until the account is back above it.
- Orders are only sent when you press the ticket's button.
- Symbols are limited to plain 1-5 letter tickers.

#### Paper journal

- Add tags, notes and chart snapshots to open and closed paper trades.
- A snapshot is taken at entry while the Paper panel is open; filter by tag and see trades, win rate and P&L per tag.
- The journal is saved to `paper-journal.json`, with snapshots in `paper-journal/` (see [Files](#files)).

#### Random historical practice

- **Random historical practice** (`Q`) draws a symbol and starting point from your watchlist or a group, using the candle interval and date range you pick. 1-, 5- and 15-minute candles use saved bars plus what the provider still serves (about a week of 1m, two months of 5m/15m); **Import CSV…** copies older bars (timestamp, open, high, low, close, volume, such as an Alpaca export named `QQQ_5m.csv`) into tickr, and 15m practice can use 5m or 1m imports.
- Choose **Long**, **Short** or **Skip** with future candles hidden.
- Close at a revealed candle's close to see your return, bars held and how you did against skipping the trade.
- Saved runs feed a **Practice stats** section with trades, win rate, average R, expectancy, profit factor and win/loss streaks, broken down by symbol and by tag, plus a filterable trade history where you can add tags (such as a setup name) and a note to each trade.
- R is the trade's return divided by the 14-bar ATR at the decision candle, since practice trades have no stop.

#### Pattern trainer

- The **Mode** menu in the Practice bar has three quizzes besides Trade.
- **Name the pattern** highlights the candles of a detected candle pattern with its label hidden and offers four choices, then explains the answer.
- **Next move** names the pattern and asks whether the close five candles later is higher or lower.
- **Name the chart pattern** works like Name the pattern, with a confirmed chart pattern (head and shoulders, double top, triangle, flag, wedge and so on).
- The session keeps your score and streak.
- Detected candle patterns: doji, spinning top, hammer, inverted hammer, hanging man, shooting star, bullish and bearish marubozu, bullish and bearish engulfing, bullish and bearish harami, piercing line, dark cloud cover, tweezer top and bottom, morning star, evening star, three white soldiers, three black crows, three inside up and down, bullish and bearish kicker, bullish and bearish abandoned baby, inside bar, bullish and bearish outside bar, dragonfly and gravestone doji, three outside up and down, and rising and falling three methods.
- The three methods patterns are continuations, so they count toward the score only when the trend before them points the same way.

#### Pine Script

- **Pine Script** runs in two places.
- The Strategy panel takes a `strategy()` script instead of menu rules, and indicator scripts draw their plots, levels, fills, shapes and background colors on the chart.
- In the Scripts category of the Indicators overlay, **New script…** and **Edit…** open the Pine editor, which keeps several scripts in a list where you can switch each on or off and edit them; every script that is on draws in its own pane, or on the price with `overlay=true`. tickr runs Pine v5 and v6 with loops, `switch`, your own functions, tuples, arrays, strings, user-defined types (`type`, `Name.new()`, `Name.copy()`, fields, arrays of objects), `method` declarations, every `input.*` type, `request.security` on the same symbol at a higher timeframe and most of `ta.*`, `math.*`, `str.*` and `array.*`; strategies can use stop, limit and trailing orders, quantities, commission and slippage.
- As on TradingView, a v6 script divides whole numbers fractionally (`7 / 2` is 3.5), so wrap clock or date math in `int()`; v5 scripts truncate.
- **Settings…** beside a script opens its inputs as fields and toggles, and for the indicator a Style tab to hide or recolor what it draws.
- `label.new`, `line.new` and `box.new` draw on the chart (the newest 50 of each by default), and `table.*` tables draw at all nine positions.
- Enums with `input.enum`, matrices (`matrix.*`, except eigenvalues, eigenvectors and pinv) and maps run.
- Functions can call themselves or each other, up to 500 levels deep.
- A script that starts with `library("Name")` is saved with your other scripts and never runs by itself.
- `import User/Name/1 as alias` finds a library by name among your saved scripts, since TradingView's published libraries cannot be downloaded.
- `request.security` reads other symbols at the chart's timeframe or higher; the symbol must be a literal, `syminfo.tickerid` or an `input.symbol`.
- Lower timeframes in `request.security` are reported with their line.
- The Pine editor suggests keywords, built-ins and your own names as you type (Ctrl+Space opens the list) and shows a function's signature with the current argument.
- It keeps a version history per script: Ctrl+S or **Save version** adds one, and the History tab shows a diff and restores a version.
- `log.info`, `log.warning` and `log.error` show in the editor's Logs tab, and the Profiler tab times each line of the script.
- As on TradingView, a field cannot take the history operator (`p.price[1]`); `p[1]` gives the object the variable held on the previous bar.
- In the Strategy panel, **Load saved script…** picks a strategy from your saved Pine scripts, and **Save to list** adds the current one.
- Pine `alertcondition()` and `alert()` calls can be armed in the Pine editor for the current symbol and interval.
- They fire once when the condition turns true on the latest bar, are checked while tickr is running (on screen, or in the background when background chart alerts are on), and only for scripts that are on.

#### Imported candles

- Settings > Market data > **Import candles from CSV…** takes 1-, 5- or 15-minute candles (timestamp, open, high, low, close, volume, such as an Alpaca export named `MU_5m.csv`).
- They fill the chart when you scroll back past the provider's history, also as 30- and 60-minute candles, and so reach bar replay, paper trading, practice and backtests.

#### Backtest dates

- The Strategy panel's **From** and **To** pick the span to test.
- Empty dates follow the candles on the chart; with dates, candles at the chart's interval are loaded from imports, cached history and the provider, so a test can cover years of imported intraday candles.

#### Strategy backtesting

- **Strategy backtesting** (`.`) runs entry and exit rules over the loaded chart.
- Build conditions from menus or type expressions such as `crosses_above(sma(20), sma(50)) and rsi(14) < 70`, using price fields, `sma`, `ema`, `rsi`, `crosses_above`, `crosses_below`, comparisons, arithmetic and `and` / `or` / `not`.
- Session terms cover intraday setups: `time` (exchange time as HHMM, so 945 is 9:45), `vwap`, `atr(n)`, `or_high(minutes)` and `or_low(minutes)` for the opening range once it is complete (regular session only), `day_high` and `day_low` for the regular session before the current bar, and `prev_high`, `prev_low`, `prev_close` for the prior day on the chart.
- The study functions `macd(fast, slow, signal)`, `macd_signal`, `macd_hist`, `bb_upper(n, k)`, `bb_mid`, `bb_lower`, `stoch_k(n, smooth, d)`, `stoch_d`, `stochrsi(rsi, stoch, k, d)`, `wma(n)`, `hma(n)`, `vwma(n)`, `aroon_up(n)`, `aroon_down(n)`, `cmf(n)`, `roc(n)`, `cci(n)`, `mfi(n)`, `willr(n)`, `adx(n)`, `supertrend(n, multiplier)`, `donchian_high(n)` and `donchian_low(n)` are in the menus too; numbers left out take the study defaults, so `macd()` is 12, 26, 9 and `bb_upper(20)` is 2 deviations.
- They also work in indicator alerts.
- Entries and exits fill at the next candle's open, with an optional stop-loss and take-profit.
- **Direction** switches to short: entries sell at the next open, the stop-loss sits above the entry and the take-profit below, a trade gains when the price falls, and the chart marks and trade list show sells then buys.
- Buy and hold stays long.
- Set an **Entry stop price** such as `or_high(15)` to buy where a bar trades up through that level instead (at the open if it gaps above); the entry condition then only arms the order.
- The **ORB example** link fills in a 15-minute opening range breakout.
- A stop-loss can trigger on the entry bar, since the order of prices inside one candle is unknown.
- The report lists each trade with win rate, total return, max drawdown, average trade, profit factor, an annualized Sharpe ratio (per-bar equity returns, no risk-free rate) and a buy-and-hold comparison, draws an equity curve with a drawdown strip and a hover readout, and marks trades on the chart.
- The **Parameter sweep** runs the rules across a from/to/step grid of one or two numbers in the rules (indicator periods, thresholds, stop-loss, take-profit) or any Pine input, up to 1,024 runs by default (a 32 × 32 grid), into a table you can sort by return, profit factor, Sharpe, drawdown, win rate or trades, plus a heatmap for two parameters; click a row or cell to apply those values.
- Set a starting capital, a position size (percent of equity, cash per trade or shares per trade), and commission and slippage like the paper account.
- Choose **Long and short** to give shorts their own entry and exit rules.
- Results include a monthly returns table and an **Export CSV** button for the trade list.
- **Export XLSX** saves a workbook with Summary, Trades and Equity sheets that hold real numbers and dates; multi-symbol runs add a per-symbol sheet.
- **Share report** saves one self-contained HTML file with the stats, equity curve and trades; nothing is uploaded.
- **Intrabar fills** (off by default) loads 1m, 5m, 15m or 1h candles under the tested interval and walks them in time order to decide whether a stop, limit or target filled first.
- Bars without lower-timeframe data keep the usual rule, and the report says how many bars were covered.
- Tick-level fills are not offered: tickr has no tick data.
- Under **Run on several symbols**, type symbols or use your watchlist to run the same strategy on each, loading candles for the same dates; the table shows each symbol and a total that averages their returns.
- Every run shows placeholder stats, an equity curve and rows with a progress bar and the seconds elapsed until the report is ready; the run happens in the background, so the window keeps scrolling and responding.
- The **Trades** list is collapsed until you expand it and shows 200 trades at a time.
- **Engine** picks Vectorized (the default, same results, faster) or Bar by bar for rule strategies; the report shows which ran and how long it took.
- The Build tab's **Python** section turns the rules into a pandas/numpy `signals(df)` module (Copy or Save as .py), or has the AI write one from a description, checked for lookahead, unsafe imports and file or network access.
- The strategy name and an icon-only Save sit in the top strip.

#### Strategy research tools

- The backtest has a navbar on the left with **Strategy**, **Build**, **Report**, **Optimize**, **Sweep**, **Robustness**, **Audit** and **Runs**, with a research workflow on top.
- **Run backtest** opens Report, and a category loads the first time you open it.
- **Monthly returns** in the report is a heatmap, greener for gains and redder for losses.
- A tab with no report yet offers **Run backtest** on the current strategy.
- The report reruns when the chart's bars change, not on every chart refresh.
- **Build:** the AI strategy builder.
  - Describe a strategy in plain English and refine it in a chat.
  - Each proposal is a card with instrument, entry, exit, parameters, stop, target, risk:reward and size, with **Run backtest**, **Edit params** and **Save** on the card.
- **Filters:** stack entry filters on a rules strategy (RSI gate, trend filter, volume, volatility, session window), each switchable and set to long, short or both.
- **Futures:** `ES=F`-style symbols and imported CSVs named after a contract are tested as contracts, with stops and targets in ticks and size in contracts or risk percent.
  - The market data import also takes tick files and builds 1-minute candles from them.
- **More metrics:** Sortino, expectancy, average win and loss, payoff ratio, streaks, exposure, CAGR, Calmar and recovery factor.
- **Optimize:** the **AI optimizer** changes parameters, reruns the backtest and logs its reason at each step.
- **Sweep:** the parameter sweep.
  - Its heatmap has its own metric picker (Sharpe first), and a **Best configuration** card applies the winner or saves it as a named variant.
- **Robustness:** **Monte Carlo** (95th-percentile profit, worst-case drawdown, chance of a loss), an **Out-of-sample** split and **Walk-forward** folds.
- **Audit:** grades the strategy Fail, Bronze, Silver, Gold or Platinum and warns on too few trades or overfitting.
  - **Review with AI** asks the Audit model to comment on the result.
- **Runs:** every backtest is kept in a table that shows what changed against a pinned baseline; tick runs to overlay their equity and drawdown curves.
- **Workflow:** a saved strategy moves through build → backtest → optimize → audit → ready, shown as icon buttons that open the matching category.
  - The **Strategy dashboard** (Tools rail) re-runs every active strategy on its own symbol and shows per-strategy P&L and the combined portfolio equity. tickr does not place live orders for strategies.
- **Lookahead checks:** Audit also runs a prefix test, scans Pine scripts for lookahead and checks fill timing.

### Views

The stock overview on the left can be resized: drag its right edge (or focus
it and press ← or →); the width is remembered. Hide or show it with the
button left of the back arrow, or `\`. Under the price it shows 1W, 1M, YTD
and 1Y returns. With **Home currency** set in Settings > Display, foreign
prices also show converted beside the native price in the overview and
watchlist cards, including pence-quoted stocks; charts, paper trading and
backtests stay in native currency.

Every panel sits in one rail on the right edge, grouped as Symbol
(Technicals, Analysts, Earnings, Stats, Ownership, Options, News), Market
(Market, Events, Screener, Watchlist, Portfolio) and Tools (Search, Paper,
Backtest, Strategy dashboard, Replay, Practice). Search opens the same search
and command window as S or Ctrl+K. The Alerts bell and the Changelog button sit at the
bottom left, next to Settings, and open overlays rather than rail panels. Each button shows its hotkey in its tooltip, for example
"Options (O)", and Up, Down, Home and End move along the rail.

Each kind of panel opens in one place. Research panels (Technicals results,
Analysts, Earnings, Stats, Ownership, Options, News, Market, Events, the Screener and Portfolio) open in a dock to the right of the chart, so the chart stays on
screen. Drag the border between them (or focus it and press ← or →) to resize
the dock; the width is remembered. When the window is narrower than 860
pixels the dock takes the full width. Paper, Replay and Practice open in a drawer under the chart.
Alerts, Backtest, Indicators, Settings and the Pine editor stay overlays. Alerts also
opens with its hotkey or the `alerts` command, and has Alerts, History and
Delivery tabs. Click a rail button again, or a range, to close its panel. Zoom on
the chart resets when a panel opens or closes. The extended-hours toggle
stays in the chart bar.
Views fade in, Settings scales open and switching
line / candles fades the chart. Paper, Replay and Practice slide
open and closed like the side panels. Text boxes across the app share one look, and dropdowns share the look of the calendar's country menu. Buttons in the Indicators overlay, the Pine editor and script settings, and the color boxes that open the color picker follow the theme, with hover, press and focus states. With the OS reduced-motion setting on, all of
it is instant.

#### Signals

- The Signals list in Technicals collapses and expands with an animation, shows its count while collapsed, starts collapsed and remembers your choice.

#### Technicals

- Click **Analyze** to run RSI, moving averages, candlestick and chart patterns and volatility/Fibonacci targets on the candles of the selected range, on your machine (same candles, same result).
- You get a score from −100 to +100 with a bias and confidence, upside and downside targets for the next 10 bars, an invalidation level and the signals behind the score.
- Analyze results open in the right dock beside the chart.
- Turn Analyze layers (Bollinger bands, VWAP, opening range, key levels, volume average and profile, Fibonacci, targets, patterns) on or off in the Indicators overlay; hover a pattern marker for what it means.
- Technicals also shows the rating on 5m, 1h, 1D and 1W, loaded while the panel is open.
- **Options positioning** (symbols with options) sums the nearest eight expiries: put/call ratio by open interest and by volume, net gamma exposure (GEX, dollars per 1% move, assuming dealers are long calls and short puts), the gamma regime, the gamma flip and the GEX call and put walls. Gamma is a Black-Scholes estimate from Yahoo's implied volatility. These never change the score or bias: they add signals, alert buttons, cap the upside or downside target at a wall that sits before it, and nudge the confidence shown (−10 in positive gamma between the walls, +5 in negative gamma with a directional bias).
- **Chart patterns** are found from swing highs and lows in the analyzed candles: head and shoulders and its inverse, double and triple tops and bottoms, ascending, descending and symmetrical triangles, bull and bear flags and pennants, rising and falling wedges, rectangles, rising and falling channels, and cup and handle.
- **Fair value gaps** (a gap of at least half the average candle range between the first and third of three candles) are drawn as two lines until price fills them; only the three most recent unfilled gaps on each side are shown.
- A **liquidity sweep** is a wick past a swing high or low that closes back inside; its line marks the swept level.
- Fair value gaps and sweeps are left out of the quiz.
- Each is drawn through its swing points with its neckline or trendlines and a label (a `?` means the breakout has not happened yet); hover it for what it means.
- The Technicals panel lists them with a quality score; click one to bring it into view.

The chart pattern list is sorted newest first and shows when each formed. Like
Signals, it collapses and expands, shows its count while collapsed and
remembers its state.
  **Indicators** (toolbar button, command `indicators`, or a hotkey you
  assign) lists every study, Analyze layer and Pine script by category
  (Trend, Momentum, Volume, Volatility, Levels, Patterns, Candlesticks, Chart
  patterns, Fundamentals, Scripts), with search, favorites and each indicator's
  settings. **Candlesticks** and **Chart patterns** list every pattern with its
  own switch, so you can hide one pattern and keep the rest; turning one on
  while its layer is off shows only that pattern. Besides All,
  **Active** and **Inactive** tabs list what is and is not on the chart and
  update as you toggle; switching tabs slides the list in the direction you
  moved. A study, copy or Pine script can be shown only on minute, hour, day
  or week/month candles from its settings, and templates keep the choice. Templates
  save the Analyze layers, studies, their settings and which Pine scripts are
  on; templates saved by older versions still apply. RSI, MACD and the moving
  averages are studies; Analyze keeps its own fixed lengths for the score.
  Analysis refreshes when new candles arrive. Enable **Auto analyze** (in
  the Indicators overlay only; Settings and Technicals link there)
  to also run it at startup and after symbol, range or interval changes,
  without pressing Analyze; otherwise those changes clear the results until you click Analyze
  again. Auto analyze only runs the local analysis, never the AI, and in
  replay and practice it sees only the revealed candles. The Analyze overlays
  and which patterns to draw, with the chart patterns' minimum candles, are set
  only in the Indicators overlay. Overlay visibility is preserved. VWAP resets each day on intraday charts and is
  anchored to the first candle on daily and longer intervals. Short histories
  show warm-up estimates and reduced confidence. Computed locally; not
  investment advice.
  Once analyzed, the overlays stay on the chart after you close the
  Technicals tab, including in Paper trading and Strategy. Press `Z` there to
  analyze or re-analyze without opening the tab.
  **Volume average** draws a moving average of volume (20 bars by default) over
  the volume bars, and the Analyze readings show **Relative volume**: the
  latest bar's volume divided by the average of the 20 bars before it. The
  latest bar is still forming on a live chart, so its relative volume reads low
  until the bar closes.
  **VWAP bands** (Bands σ in the Indicators overlay, 0 to 5, off at 0) draw lines
  that many volume-weighted standard deviations above and below VWAP.
  **Volume profile** (off by default) shows volume by price for the candles on
  screen as bars along the right edge, with the busiest price band darker. A
  solid line marks the point of control (the price band with the most volume)
  and dashed lines mark the value area high and low, the band around the point
  of control that holds 70% of the volume; bars inside the value area are
  darker, and the levels show in the legend. Set **Value area %** (50 to 95) or
  turn off **Show POC and value area** in the Indicators overlay. The Analyze
  readings also show **ADX 14** next to the existing ATR 14.
  With the opening range or key levels computed, an **Alert when price crosses**
  row offers one-click price alerts at the opening range high and low, PDH, PDL,
  PMH and PML (regular session only, firing once).
  **Opening range** (off by default, intraday charts only) draws the high, low
  and midpoint of the first minutes of each regular session, 15 by default and
  1 to 240 in the Indicators overlay. The lines grow while the range forms and then
  hold until the regular close, never across pre-market or after hours. **Extension** adds target lines that many range
  heights above the high and below the low; 0 hides them. The area between
  the high and low is shaded as a box. After a bar closes beyond the high or
  low, the chart marks a **failed breakout** (✕) if a bar closes back inside
  within 3 bars, or a **held retest** (✓) if a later wick comes within 10% of
  the range height of the level and the bar still closes beyond it. Each side
  is marked once per day, and the tooltip names the mark.
  **Key levels** (off by default, intraday charts only) draws the prior day's
  regular-session high and low (PDH, PDL) and today's premarket high and low
  (PMH, PML), each labeled with its price. Premarket levels need extended
  hours shown on the chart. On a 1D chart the prior day comes from one extra
  daily-candle request per analysis.

  Two more volume profiles sit beside the visible-range one. **Session volume
  profile**, in Studies, draws one profile per day on intraday charts (per
  month on daily charts, per year on longer ones), growing from the start of
  each session. **Volume profile (range)**, in the drawing toolbar's More
  menu, is a two-click drawing that profiles the candles between its two ends
  and is saved with the symbol like any other drawing. Both draw the point of
  control and value area across their own span, with the same settings.
  **Studies** in the Indicators overlay add Stochastic, OBV, CCI, Williams %R,
  MFI, Stoch RSI, Aroon (up and down), CMF and ROC, ATR, ADX, DMI (+DI and
  -DI), Bollinger %B, Bollinger width, Awesome Oscillator, TRIX, TSI, Vortex,
  Choppiness index, historical volatility, Accumulation/Distribution and
  Correlation in their own panes, and Ichimoku, Supertrend, Keltner channels,
  Donchian channels, Parabolic SAR (dots), pivot points (P, R1, R2, S1, S2),
  SMA, EMA, WMA, Hull MA, VWMA, DEMA, TEMA, KAMA, Alligator (jaw, teeth and
  lips shifted forward), Williams fractals, ZigZag and a linear regression
  channel over the price. **Revenue**, **EPS** and **P/E** add panes with
  quarterly revenue, quarterly EPS and the close over trailing-twelve-month
  EPS, drawn as steps from each earnings report. Older quarters without a
  report date step from their fiscal period end. They are drawn on
  both charts without running Analyze, follow replay, and do not feed the
  score. SMA and EMA (length 20) take a **Timeframe** like any study, so a weekly
  20 SMA on a daily chart is drawn as steps. **Seasonality** adds a pane with
  the average return for each calendar month over the symbol's full monthly
  history (the month in progress is left out) and the share of years that month
  closed up. Their parameters (defaults: Stochastic 14/3/3, Ichimoku 9/26/52 with
  a 26-bar displacement, Supertrend 10/3, Keltner 20/10/2, Donchian 20, CCI
  20, Williams %R 14, MFI 14, SAR 0.02/0.2, WMA, Hull MA and VWMA 20, ZigZag
  5%, linear regression 100 bars with bands 2 standard deviations out, Stoch
  RSI 14/14/3/3, Aroon 25, CMF 20, ROC 9, ATR, ADX and DMI 14, Bollinger %B
  and width 20/2, Awesome Oscillator 5/34, TRIX 18, TSI 25/13/13, Vortex and
  Choppiness 14, historical volatility 10 bars annualized over 252 bars per
  year, KAMA 10/2/30, Alligator 13/8/5 shifted 8/5/3, fractals 2 bars each
  side, Correlation 20) and the pivot type (classic, Fibonacci, Camarilla or
  Woodie) are set in the Indicators overlay. Studies that read a single price
  have a **Source** (close, open, high, low, hl2, hlc3 or ohlc4). SMA, EMA,
  WMA, Hull MA, DEMA, TEMA and KAMA can also take another study on the chart
  as their source, for example an SMA of RSI. That average is drawn in the
  study's pane and follows the study's timeframe. Correlation is the rolling
  correlation of the chosen source with the closes of a Compare symbol;
  **Compare #** picks which one. A fractal is marked once two bars on each
  side have closed. ZigZag
  joins swing highs and lows that reversed by at least the set percent; only
  its last leg moves as new bars arrive, so confirmed swings stay put in
  replay. The regression channel covers the latest bars only.
  In the Indicators overlay, **Add a copy** next to a study puts
  another copy of it on the chart (for example two RSIs with different
  lengths), each with its own settings, pane or line, legend entry and
  **Remove** button; a study pane can also be removed with the x in its
  header. Each copy has a **Timeframe**: Chart, or a longer interval such as
  60m, 1d or 1wk built from the chart's own bars and drawn as steps. A bar
  only sees the longer bar formed up to and including it, so replay never
  shows a value from later bars. ZigZag, the regression channel, Ichimoku,
  Alligator, fractals and Correlation always use the chart's bars. Pivots come from the previous day on intraday
  charts, the previous month on daily charts and the previous year on longer
  ones. The Ichimoku cloud is projected by the displacement past the latest bar
  into the empty space on the right, and the lagging line sits that far back.
  Which studies are on and their settings are remembered on this computer and
  are in Backup and indicator templates.

  Seven more indicators are off by default. **Auto support and resistance**
  comes from swing clusters with touch counts, and **auto trendlines** are
  ones price still respects. **Divergence** marks RSI and MACD divergences on
  the chart and on their panes. The **expected move cone** from options draws
  1σ and 2σ from at-the-money IV, or the straddle price. **GEX levels** draw
  the gamma flip and the GEX call and put walls. **Insider trades**
  show buys and sells as dots sized by value. **Anchored VWAPs** start at the
  last earnings report and the 52-week high.

  More studies, all off by default and set up in the Indicators overlay like
  the rest. Volume: **Volume delta** and **Cumulative volume delta (CVD)**,
  Klinger oscillator, Force index, Ease of movement, NVI, PVI, PVT and
  **Relative volume by time of day** (volume against the same time of day in
  the last 10 sessions). Momentum: **TTM Squeeze** (red dots while Bollinger
  bands sit inside Keltner channels, green once they leave), PPO, Ultimate
  oscillator, Fisher transform, Schaff trend cycle, WaveTrend, Coppock curve,
  KST, DPO, Connors RSI, Elder ray, Balance of power, Mass index, CMO,
  Momentum and **Relative strength vs compare** (price divided by a Compare
  symbol). Trend: MA ribbon, MA envelope, McGinley dynamic, LSMA, ALMA,
  Chandelier exit and ATR trailing stop. Volume delta is an estimate: tickr
  has no bid and ask volume, so each lower-timeframe candle inside a bar
  counts all of its volume as bought if it closed up and sold if it closed
  down. The main chart loads those candles (1m to 1h, whatever covers the
  dates); bars they do not cover, and other charts in a grid, use the bar's
  own direction. Relative volume lines sessions up by UTC time of day, so it
  rebuilds for a few sessions after a clock change.
  **Initial balance (TPO)** draws the high and low of the first 60 minutes
  (5 to 240) of each regular session on intraday charts. **Single prints
  (TPO)** shades price rows inside a session's profile that only one period
  traded, and **Naked POCs (TPO)** extends each earlier session's point of
  control until price trades through it. Both use the TPO chart type's
  sessions and row size, on any chart type.

  More patterns, each off until you turn it on in the Candlesticks or Chart
  patterns tab of the Indicators overlay. Candlesticks: three-line strike,
  belt hold, Tasuki gap, mat hold, tri-star, long-legged doji and stick
  sandwich; these never count toward the Analyze score. Chart patterns:
  rounding top and bottom, broadening formation, diamond top and bottom,
  island reversal, breakaway, runaway and exhaustion gaps, order blocks,
  break of structure and change of character, Gartley, Bat, Butterfly and
  Crab harmonics, NR4 and NR7 bars, inverse fair value gaps (a gap price
  closed through, now read the other way until price closes back across it),
  and swing high and low markers labeled HH, LH, HL or LL against the last
  swing on the same side. Structure breaks and order blocks are drawn from
  confirmed swing points, so the latest ones can move as new bars arrive.
  Swing markers are left out of the Technicals pattern list.
- The Indicators list has **Enable all** and **Disable all** icon buttons for whatever is listed (up to 40 studies for Enable all), and the template controls are one toolbar: pick, Apply, then Save as, Rename and Delete; saving or renaming confirms with a check icon and cancels with an X.
- **Auto support and resistance** has a **Max levels** setting (0 to 20, default 4; 0 draws every level). While it is above 0, **Sort by** picks which levels are kept: **Most retests** (default), **Most recent**, **Closest to price**, or **Closest above and below**, which splits them evenly between support and resistance. **Min retests** hides levels touched fewer times than this, the ×N on each label (default 2). **Max age (days)** hides levels not touched within that many days of the last bar, while their older touches still count (0 keeps every level). **Merge within** (default 0.5% of price, or a dollar amount; 0 never merges). Levels within that distance of the band's lowest level become one shaded band labeled with its range and combined touches, such as `R 710-717 ×46`. On intraday charts the levels also use the last month of hourly bars before the chart's first bar.
- Each chart pattern has a **Style** box: color (or the theme's bullish, bearish and neutral colors), solid, dashed or dotted lines, 1 to 3 px, and for patterns with a zone (fair value gaps, order blocks, gaps, NR bars, flags, pennants, triangles, wedges, channels, rectangles and broadening formations) a **Shade zone** switch with its own fill color. **Apply to all chart patterns** copies one style everywhere; styles are saved per device and in templates.
- Each candlestick pattern has a **Marker** box for its shape (triangle, arrow, circle, square, diamond, cross) and size (0.5x to 3x); the default is a 1x triangle, and several patterns on one candle stack.

#### Analysts

- The rating (Strong buy to Sell), average 12-month target and its upside also sit under the price on the left.
- The tab adds the target range against the current price and the count of each rating.
- Cached for 12 hours; ETFs, indices and crypto have no coverage.

#### Earnings

- The next report date (confirmed or estimated) with EPS and revenue estimates, and the last four quarters with estimate, actual and surprise % (green beat, red miss).
- Older quarters follow, up to 12 in all, with the reported EPS and revenue only (estimate and surprise show as —).
- An **Implied move** card prices the at-the-money straddle of the first options expiry after the next report (± $ and %) and lists each past report's actual move, close before to close after from daily bars, with the average absolute move.
- The straddle uses bid/ask mids, falling back to the last price; the before/after split assumes a US-style 6.5 hour session.

#### Stats

- Key statistics in Valuation, Trading, Dividends & splits, Shares & short interest, Profitability and Financials.
- ETFs get a Fund section and crypto a Crypto section.
- Changes, growth and returns are green or red.

#### Peers and price statistics

- Stats lists same-sector S&P 500 peers with price, change, market cap and performance against the sector ETF, plus the symbol's relative strength against its SPDR sector ETF over 1M, 3M, 6M and 1Y.
- It also adds day-of-week and hour-of-day seasonality, gap statistics for gaps of 1% or more (same-day fill rate, share filled and time to fill) and a dividend history chart with trailing 12-month yield.

#### Financials

- **Financials** (below the statistics in Stats): revenue, net income, free cash flow and gross, operating and net margins over the reported periods, with an Annual / Quarterly toggle, two small trend charts and a table.
- Switch from Overview to the full Income, Balance sheet or Cash flow statement: line items as rows, periods as columns, scrolling sideways when narrow.
- Margins are computed from revenue, and figures Yahoo does not report show as — (lines with no data are hidden).
- Cached for 12 hours; ETFs, indices and crypto have no statements.

- **News feed:** choose Watchlist or a named group in News to combine headlines,
  deduplicate stories and filter by ticker, publisher and topic.

#### News

- The 20 latest headlines, newest first, with publisher, time and a Positive / Negative / Neutral pill.
- The sentiment is guessed on your machine from the headline's words, so take it as a hint.
- Click one to open it in your browser.
- **Why is it moving?** (also the `why is it moving` command) gives a short AI summary of today's move from the headlines on screen, with the headlines it used, cached for 5 minutes; it uses the AI endpoint you already configured.
- The **Newswire** tab merges public Reuters (via Google News), MarketWatch and WSJ RSS feeds into one live flow with auto-refresh (30 seconds to 5 minutes), pause, a new-headline count and filters by source, text or your watchlist symbols. These are public feeds, not the licensed terminal wires.

#### Hover peek

- Hover or tab to a ticker in News, the screener or the watchlist to see its price, day change and a one-month sparkline.
- Turn it off in Settings > Display.

#### Market

- The S&P 500, Nasdaq, Dow, Russell 2000 and VIX; the 10-year yield, crude oil, gold, the dollar index and Bitcoin; the 11 S&P sector ETFs by day change; and hotlists of up to 25 names (gainers, losers, most active, gap up, gap down, 52-week highs and lows; the gap and 52-week lists rank within Yahoo's top gainers, losers and most-active names); a Heatmap switch shows the stocks of the index you pick (S&P 500, Nasdaq 100, Russell 1000 or Crypto) as tiles grouped by sector.
- Tiles are sized by market cap, day change, 1W, 1M or volume and colored by day change, 1W, 1M or volume; the index and both metrics are remembered and kept in Backup.
- Click a row or tile to chart it.
- The overview also shows S&P 500 advancers, decliners and the share of members above their 50-day and 200-day SMA, from the rows the screener loads (run the screener on the S&P 500 to fill it), and a Correlation tab shows the correlation of daily returns across up to 20 watchlist symbols over 60, 120 or 250 days.
- The Heatmap also has an **ETFs** universe (194 funds in 16 categories), sizing by dollar volume, equal or custom weights, **custom heatmaps** built from your own symbols, **Save image** (PNG) and a share code another tickr can import.
- **Macro** has a world tile map of 186 countries for 12 World Bank indicators (region filter, table, history chart) and **Yield curves**: the US Treasury curve from FRED, the euro area AAA curve from the ECB and 3-month and 10-year points for 44 economies, up to six curves at once.

#### Options

- The option chain for the current symbol, for any expiry (type a YYYY-MM-DD date or pick from the list).
- Switch between Calls, Puts and Both; Both shows calls on the left and puts on the right (stacked when the panel is narrow), scrolling together, with a draggable divider (arrow keys move it, double-click resets it to 50/50).
- Strikes sit above or below the current price, in-the-money rows are tagged, and each row shows last, bid/ask, change, volume, open interest, implied volatility and last trade time.
- The Greeks toggle adds Delta, Gamma, Theta (per day) and Vega (per vol point), estimated with Black-Scholes from Yahoo's implied volatility (European-style, 4% risk-free rate, no dividends).
- Add legs from the chain to build a strategy (presets include spreads, straddles and iron condors) and see its expiration payoff, break-evens and max profit and loss.
- The payoff chart also draws a dashed **Today (T+0)** curve beside the at-expiry line: the theoretical profit or loss if the price moved today, priced per leg with Black-Scholes from that leg's implied volatility.
- The strategy summary shows net Delta, Gamma, Theta per day and Vega per vol point for the whole position, and the probability of profit at expiry (lognormal price from at-the-money IV).
- The **Analytics** tab shows the max pain strike, open interest by strike (calls against puts), the IV smile for the expiry and the at-the-money IV term structure (other expiries load one by one, up to eight, and are kept for 10 minutes), plus unusual activity: contracts whose volume is above their open interest with at least 100 contracts traded.
- Those contracts also carry an Unusual tag in the chain.
- **Strategy** has what-if sliders (days, implied volatility, price, rate) with a what-if curve, Greeks and a P/L grid.
- **Compare** shows up to four saved strategies per symbol side by side, overlaid and in a table.
- **Profile** charts call and put volume or open interest by strike for one expiry or the nearest eight, with walls, the put/call ratio and max pain.
- Chart buttons open an option contract in the main chart, and clicking a strike shows a one-month sparkline.

#### Ownership

- Insiders (recent insider transactions and the share held by insiders), Holders (institutional and fund holders with shares, % held and change, plus the institutional share of the stock) and Filings (recent SEC EDGAR filings; click a form to open it on sec.gov).
- Open it from the Ownership button in the rail or by typing `ownership`, `insiders`, `holders` or `filings` in search; it has no keybind by default.
- Filings need a contact email: the SEC requires one in the User-Agent, so the tab stays off until you fill in **SEC contact email** under Settings, Market data (stored in your settings and included in Backup; tickr ships none).
- EDGAR requests are spaced under its 10 per second limit, the ticker map is cached for 24 hours and a company's filings for 6.
- Funds, ETFs, indices, crypto, futures and forex without data show "No ownership data".

### Watchlist

Click the star next to the ticker to add or remove it. The watchlist is a
collapsible list on the right that stays open beside the chart (the star in
the rail hides or shows it). It shows starred stocks as cards with price and
percent move for the current session, including pre-market or after-hours when
available. Sort by change, price or volume, or switch to a heatmap whose tiles
are colored by day change and sized by the magnitude of the move.

#### Screen

- **Screen** filters the watchlist into a table.
- Its **Pine** segment scans a watchlist, group or index with a saved indicator script.
- Each plot's latest value and each alert condition become columns you can sort and filter (above, below, equals, crossed above or below, true or false).
- A **Describe it in plain English** box turns text such as "large caps down 3% on high volume" into filter rules; each reply is strictly checked and only fills the form for you to review.
- Add any number of conditions with **Add filter…**; a stock must match all of them.
- Each picks a field, a condition (above, below or between a range) and a value; **Sector** uses **is** or **is any of**.
- Fields are price, volume, relative volume, gap and daily change; performance over 1W, 1M, 3M, 6M, YTD and 1Y, distance from the 52-week high and low, and ATR %; RSI, price versus SMA 20/50/200 and the MACD histogram; and market cap, P/E, EPS, dividend yield, revenue growth, profit margin, beta and sector.
- Technical and performance fields come from the daily bars of the past year.
- Fundamentals come from Yahoo and are fetched only while a fundamentals column or condition is in use, then cached for six hours.
- Rows with a missing value never match a condition.
- **Columns** chooses what the results show (kept between sessions), and clicking a header sorts by it, with missing values last.
- Type a name and click **Save** to keep a filter; saved filters appear as buttons above the conditions.
- The **Universe** choice picks what to screen (kept between sessions): Watchlist, S&P 500, Nasdaq 100, Russell 1000, Crypto (32 major coins) or Forex (24 pairs).
- A **Timeframe** choice can evaluate the rules on 1h, 15m or 5m candles instead of daily bars.
- The S&P 500 is fetched in batches of 25 with a progress count; **Cancel** stops it and keeps what has loaded, and **Retry** refetches symbols that failed.
- Daily bars are cached for 15 minutes, so switching back is quick, and fundamentals are fetched only when a fundamentals column or condition is in use.
- Click a symbol to open its chart and the star to add or remove it from the watchlist.
- The Screen tab is split into **Stocks, ETFs, Bonds, CEX and DEX**: ETFs from Nasdaq, US Treasury auction data from TreasuryDirect, exchange pairs from Coinbase, Kraken and OKX, and DEX pools on eight networks from GeckoTerminal.
- **More universes…** adds the whole US market, Nasdaq, NYSE, NYSE American and 18 global regions (largest 2,000 names each); large universes scan in two stages, loading daily bars for the top 300 by market cap.
- The field picker searches 461 fields by group, with favourites and recents, for up to 40 columns.

#### Pattern filter

- Match any of 35 candlestick patterns, or any chart pattern (head and shoulders, double bottom, flags, triangles, fair value gaps and others), found on the latest bars.
- The AI **Describe a screen** box understands pattern requests.

#### Auto-refresh

- **Auto-refresh** re-runs the screen every 1, 5 or 15 minutes while it is open.
- Turn on **Alert on new match** to be notified when a refresh finds a symbol that newly matches; the first run only sets the baseline.
- Placeholder rows show while the screener loads.

Yahoo futures (`ES=F`, `CL=F`, `GC=F`) and forex pairs (`EURUSD=X`, `USDJPY=X`)
work like any symbol: search has a **Futures** filter, they trade nearly around
the clock so the chart has no pre-market or after-hours shading, forex shows no
volume, and forex prices use 4 to 5 decimals (2 to 3 for JPY pairs). Analysts,
Earnings, Financials, Options and Ownership say they are not available for them.

#### Groups

- **Groups** split the watchlist into tabs such as "Tech" or "Crypto"; **All** always shows every starred stock.
- Click **+** and type a name to add a group.
- In a group tab, **Edit** shows every starred stock: click cards to add or remove them, rename the group, or **Delete** it.
- Unstarring a stock removes it from every group.
- Press `G` to cycle through All and each group (opening the Watchlist if it is closed).

#### Table

- **Table** shows the watchlist as rows with price and change, plus optional columns you switch on: analysis **Score**, **RSI** (14), **days to earnings**, **IV rank**, **52-week range** and **extended-hours change**.
- The Earnings column shows a badge when earnings are within 14 days.
- IV rank is an estimate: the at-the-money implied volatility placed within the past year's range of 30-day realized volatility, since Yahoo has no implied-volatility history.
- Column data is only fetched while the column is on.

Each row shows the last month's daily closes as a sparkline, in the list and in the table's **Trend** column.

#### Order, flags, dividers and notes

- The **Order** sort lets you drag rows or move them with Alt+Up and Alt+Down, saved for All and for each group.
- Flag a symbol with one of six colors from the row menu (right-click or ⋯), then sort or filter by flag.
- Add named section dividers between rows, and give any symbol a short note that shows in its tooltip.
- All of it is kept in Backup.

**Import and export:** export the current list as text (one symbol per line) or as CSV (symbol, flag, note), and import from pasted text or a .txt or .csv file. Duplicates and invalid symbols are skipped and counted.

### Price alerts

Click the bell at the bottom left, next to Settings (or press `P`), to open
**Alerts** as an overlay over the app, which has three tabs: **Alerts** (the list and the form), **History** and **Delivery**. Use it to add an alert for the selected
symbol. Pick a kind: **Price** (at or above or below a level, in the trading
currency), **Day move %** (up or down X% from yesterday's close), **Move since
armed %** (up or down X% from the price when armed), **Trailing %** or
**Trailing amount** (falls by that much from the high since arming, or rises
from the low). The list includes alerts for every symbol. **Pause**, **Rearm**
and **Delete** manage them, **Edit** changes an alert's direction and level, and
**Duplicate** copies it. Click an alert's ticker to open its chart, and filter
the list by All, Armed, Triggered or Paused. Triggered alerts show the trigger
price and time. By default an alert fires once and then shows
**Triggered**; tick **Recurring** to keep it armed, with a cooldown in minutes
(default 15) during which it stays quiet. A recurring alert needs a fresh
crossing to fire again. **Regular session only** ignores extended-hours
prices and checks nothing outside the regular session.

**Indicator and drawing alerts** sit under the price alerts. Pick a preset or
type a condition in the Strategy syntax, such as
`crosses_above(rsi(14), 70)` or `crosses_below(sma(20), sma(50))`, or choose a
trendline, ray or horizontal level drawn on the symbol and whether the close
should cross above or below it. A **Describe it in plain English** box turns
text into an alert for you to review; nothing is saved for you. Each alert belongs to the symbol and candle interval on screen
when it was added. These alerts are checked each time the chart refreshes
while that symbol and interval are on the main chart. Turn on **Check
indicator and drawing alerts in the background** (Settings, Chart, off by
default) to check every symbol and interval that has an armed alert for as
long as tickr runs, even while the window is hidden in the tray or shows
another symbol. Each symbol and interval is downloaded about once per bar,
at most every 15 minutes and at least a minute apart (1m every minute, 5m
every 5 minutes, 15m and longer every 15 minutes; a custom interval follows
the interval it is built from), using regular-session candles. With it on, minimizing or closing the window hides it instead of
unloading it, and the window loads hidden at startup when tickr starts in
the tray, so expect the memory of an open window. Each alert in the list
says whether it is checked in the background or only on screen. They fire
once with a desktop notification, then show **Triggered** until you **Rearm**
them. A line alert follows its drawing: moving a trendline, ray or level
updates the alert, and deleting the drawing pauses it. They are saved on this computer and are included in Backup.

**Zone alerts** work the same way for a box or channel drawing: they fire when a candle closes into or out of the box's price range or the channel, follow the drawing when it is moved and pause if it is deleted.

With an Alpaca stream connected, alerts on the symbol on screen are also
checked on each streamed trade, about four times a second.
Armed symbols are checked about every 15 seconds while tickr is running,
including with the window closed and when viewing a different stock. The
first successful price after arming or restarting establishes a baseline;
the next crossing sends a native desktop notification. Move-since-armed and
trailing alerts take their reference price from the first price after arming
and save it, so a trailing stop breached while tickr was closed fires on the
first price after restart. Extended-hours prices are used when available.
Alerts and their triggered state are saved across restarts. Allow tickr
notifications in your OS settings; on Windows, use an
installed build for notifications. Quotes can be delayed and crossings between
polls can be missed.

**Economic release alerts** notify you a chosen number of minutes before
CPI, PPI, payrolls, FOMC, GDP, PCE, retail sales or jobless claims.

#### Event alerts

- **Event alerts** use the same list and the same desktop notification.
- Pick **Earnings in N days** or **Ex-dividend in N days** (fires once the date is within N days, today counts as 0; checked against the calendar dates), **Market open** or **Market close** (the regular session of the symbol's exchange, fires on the change; tick **Recurring** for every day, and holidays are handled by the exchange's session data), **Relative volume** (today's volume against the 20-day average, fires when it reaches the level you set, and a recurring one needs it to dip below first) or **News headline** (a headline newer than the moment you armed it).
- Event alerts are checked about every poll, with news and volume at most every 5 minutes, and are saved and included in Backup like the rest.

**Combined conditions:** an indicator alert can hold several conditions. Type
one, press **Add another condition**, repeat, then choose **All (AND)** or
**Any (OR)** and add the alert. Each condition uses the Strategy syntax, so
`close > 200` with `rsi(14) < 70` becomes `(close > 200) and (rsi(14) < 70)`.

**Group alerts:** one alert covers every symbol in a watchlist group and follows the group as symbols are added or removed. Each symbol fires on its own and counts toward the 50-alert limit.

**History:** the History tab lists the last 200 alerts that fired, with time, symbol, what triggered and price. Click a symbol to open its chart; the list can be cleared.

#### Delivery

- The Delivery tab sets the alert sound (None, Chime, Bell, Beep or Alarm, with a preview; the sounds are generated in the app and stay silent during Do not disturb) and webhooks: Discord (webhook URL), Telegram (bot token and chat id) or ntfy (topic URL), each with a **Send test** button.
- Webhook URLs and tokens are stored in `.env.local` like the Alpaca keys, not in settings or Backup, and a failed post never blocks the desktop notification.

#### Snooze and expiry

- Every armed alert has a **Snooze** menu (1 hour, 4 hours, until the next market open, or a date and time); it is quiet until then and a price alert takes a fresh baseline afterwards.
- Adding an alert can set an **Expires** date and time, after which it stops and shows **Expired**; Rearm clears the expiry.
- The next-open snooze skips weekends and US market holidays.

### Settings and keybinds

The gear at the bottom left opens Settings. A menu on the left switches between
Display, Hotkeys, Chart, Notifications, Market data, AI, Backup and
Connections. The window
keeps one size: a section longer than it scrolls inside, sections slide in as
you switch, and the Hotkeys categories fold open and shut (click Hotkeys again
to fold them). The search box beside the Settings title suggests settings as
you type (or the first few when empty); pick one with the mouse or ↑ ↓ and
Enter to open its section, scroll to it and flash it. Hotkeys holds
the global hotkey (click the field and press a new combination; **Reset**
restores the default) and the in-window keybinds; Chart holds the session
shading and chart dot toggles, the R:R reward multiple and the price scale
options. Notifications has its own section. Auto analyze and the Analyze
overlays are set only in the Indicators overlay; Settings links there, and
settings search opens the right item. Esc or a click outside closes it.

Display also has **Home currency** (see the stock overview), and a **Clock and
date order** choice of 12 or 24-hour time and month-day-year, day-month-year
or year-month-day dates for chart axes and tooltips, news, alerts, events and
trade tables. System keeps the current look.

Chart > Sessions > **Remember interval and type per symbol** (off by
default) opens each symbol with its last candle interval and chart type, for
up to 200 symbols.

#### Notifications

- **Notifications** holds two options, both off by default.
- **Do not disturb** takes a start and end time, overnight ranges included (22:00 to 07:00): desktop notifications, including chart alerts, are suppressed in that window, while alerts still check and record Triggered.
- **Daily digest** sends one notification at the time you choose with the top watchlist movers, watchlist earnings in the next 5 days and the number of alerts triggered in the last 24 hours; it follows Do not disturb, is skipped if tickr was not running within three hours of that time, and clicking it does not open the window.
- Times use your computer's time zone, including daylight saving changes as they happen.

Press **?** for the keyboard shortcut sheet: every hotkey grouped by area, with
a filter box (also `keyboard shortcuts` in the command search). It can be
rebound. Settings > Hotkeys and button tooltips list every action. Besides the
keys below, these actions are rebindable and unset until you assign a key:
Open Ownership, Open Screener, Open Portfolio, chart layouts, chart sync, go to date, compare,
reset zoom, auto scale, left scale, save image, copy image, copy CSV, magnet,
stay in tool, hide drawings and the object tree. Settings > Hotkeys also holds
the quick quote hotkey.

Keybinds are grouped by category. Click a keybind and press a new key to rebind it (an action already on that
key takes the old one), or Backspace to unbind it. Keybinds are ignored while
typing in a text field.

| Category | Key | Action |
| --- | --- | --- |
| Chart | `C` | Cycle chart type |
| | `L` | Cycle price scale (Lin, Log, %) |
| | `I` | Cycle candle length (Auto, then the lengths the range allows, including presets and remembered custom lengths) |
| | `1` | Draw level (press again for Cursor) |
| | `2` | Draw trendline |
| | `3` | Draw text |
| | `4` | Ruler |
| | `5` | Pen |
| | `[` | Draw box |
| | `]` | Draw ray |
| | `;` | Draw Fibonacci retracement |
| | `'` | Draw long / short position |
| | `/` | Anchored VWAP |
| | `` ` `` | Pin a note |
| | `J` | Toggle second chart |
| | `=` | Open in new window |
| | `Y` | Toggle bar replay |
| | `H` | Open Paper trading |
| | `Q` | Start random practice |
| | `V` | Cycle date range |
| | `R` | Refresh |
| | `F4` | Toggle extended hours |
| Indicators | `6` | Toggle opening range |
| | `7` | Toggle key levels |
| | `8` | Toggle volume average |
| | `9` | Toggle volume profile |
| | (unbound) | Open Indicators |
| Panels | `T` | Open Technicals |
| | `Z` | Analyze / re-analyze |
| | `A` | Open Analysts |
| | `E` | Open Earnings |
| | `P` | Toggle Alerts |
| | `M` | Open Market |
| | `K` | Open Events |
| | `N` | Open News |
| | `O` | Open Options |
| | `.` | Open Strategy backtest |
| | `F2` | Open Stats and financials |
| Options | `U` | Cycle calls / puts / both |
| | `D` | Next expiry date (wraps around) |
| Watchlist | `W` | Toggle Watchlist |
| | `X` | Next watchlist stock |
| | `G` | Next watchlist group (opens the Watchlist) |
| | `F` | Add stock to Watchlist |
| General | `S` | Open search |
| | `B` | Previous symbol (toggles between two) |
| | `,` | Toggle Settings |
| | `\` | Toggle stock overview |
| | `?` | Keyboard shortcut sheet |
| | `F11` | Toggle zen mode (fullscreen chart) |
| Fixed | `Ctrl+K` (`Cmd+K` on macOS) | Open search |
| | `Alt+←` | Back to the previous symbol in history |
| | `Alt+→` | Forward in history |
| | `End` | Jump to the latest bar |
| | `Up`, `Down`, `Home`, `End` | Move along the panel rail when it has focus |

#### Backup

- **Backup** exports your settings, watchlists, groups, drawings, alerts, saved screens, screener and heatmap choices, portfolio, keybinds, indicator templates, indicator alerts, study toggles, indicator favorites, hidden legends, chart layouts, theme colors and fonts, drawing default styles and templates, favorite drawing tools, pane heights, and the magnet and hide-drawings toggles to a JSON file, and **Import** restores one after checking it (older backups without those parts leave them as they are).
- Saved Pine scripts, their inputs and styles, and the strategy script are included.
- API keys stay in `.env` and are never exported; the data provider, window position and start-at-login setting are kept on import.

Settings > Backup > **Scheduled backup** saves a backup to a folder of your
choice daily or weekly and keeps the newest N files (named tickr-auto-…).
Type or paste the folder path. Data that lives only in the window, such as
drawing styles, is included as of the last time the window was open.

### AI news analysis

Headline tone (the dots on the chart and the News view) comes from a local
keyword lexicon by default. Optionally, Settings > AI > News analysis sends new
headlines to an AI model to classify them as positive, neutral or negative.
Pick a Provider: **Claude** (Anthropic, `https://api.anthropic.com/v1`),
**ChatGPT** (OpenAI, `https://api.openai.com/v1`) or **OpenAI compatible**
(Ollama, LM Studio or any other chat-completions endpoint). Base URL is shown
only for OpenAI compatible, and is kept when you switch provider. Fill in the
model and, if the endpoint needs one, the API key (Claude and ChatGPT do). The
key may stay empty for local endpoints. A saved key is never sent back to
the page: the field shows "Key saved", leaving it blank keeps the key, and Clear
removes it. **Test connection** saves the settings and checks each configured
model with the same request shape real calls use. Calls ask for temperature 0;
a model that rejects that with HTTP 400 is retried once at its default
temperature. Errors show the provider's own message, with the key redacted.

Model is the master model. Every AI feature has its own model field: News
model (headline tone), Events model (event analysis), Ask AI model, Why it's
moving model, Strategy builder model, Optimizer model and Audit model. A blank field uses Model.

These are saved to `.env.local` in the settings folder (see [Files](#files)),
not to `settings.json`, as `TICKR_AI_PROVIDER` (`claude`, `chatgpt` or
`openai_compatible`, the default when missing), `TICKR_AI_BASE_URL`, `TICKR_AI_MODEL`,
one `TICKR_AI_<FEATURE>_MODEL` per feature (`NEWS`, `EVENTS`, `ASK`, `WHY`,
`STRATEGIST`, `OPTIMIZER`) and `TICKR_AI_API_KEY`; other
lines in that file are left alone. Results are cached
per model and headline in the cache folder, so each headline is sent once. If
AI is off, not configured or a call fails, the keyword tone is used.
News labels each tone **AI** or **Keyword**; hover for the model and generation time.

Settings > Connections shows quote, news and AI status, last successes and
readable errors, with a Retry action for each service. **Copy diagnostics**
copies app and OS versions and connection details with credentials redacted,
plus the latest crash report if there is one. **Save crash reports** (off by
default) writes a report for each Rust panic and uncaught UI error to a
`crashes` folder inside the log folder, keeping the newest 10; **Clear crash
reports** deletes them. Nothing is uploaded.

### First-run tour

A fresh install shows a short skippable tour of the search, chart types,
panels, watchlist star, alerts and Settings (Esc or Skip to close, arrow keys
to move). Upgrading users do not see it. Replay it from Settings > Display >
Show tour or with the `tour` command in search.

### Market events

The Events panel (rail button or `K`) has four tabs: Economic, Earnings &
dividends, Calendar and IPOs. **Export** saves the listed earnings and economic
events as an .ics file (also `export ics` in the command search); importing it
again updates events instead of duplicating them.

#### Economic

- **Economic** lists seven days of releases from Yahoo's economic calendar, grouped by day, each with its local release time and, where Yahoo has them, the actual, expected and prior figures.
- It starts with the next 7 days; the arrows step a week back or forward (up to about a year either way) and **Today** returns.
- The country menu picks which countries to show (US by default, or all) and **High / Medium+ / All** limits the list by importance.
- Yahoo does not rate importance, so each release gets a high, medium or low rating (three bars) from a curated table of release names, one level lower for non-US releases.
- It is a rough guide.
- Both choices are saved in settings.
- The list needs no AI and is refreshed every 15 minutes or with the Refresh button.

#### Earnings & dividends

- **Earnings & dividends** merges the upcoming earnings dates and ex-dividend dates into one list by day, with an All / Earnings / Ex-dividend toggle and a Watchlist or Market switch.
- Watchlist covers your starred symbols; Market lists market-wide earnings and ex-dividend dates by week, from Nasdaq.
- Click a row to open that symbol.
- Estimated earnings dates are marked and the EPS estimate is shown when Yahoo has one.
- Watchlist dates are cached for 6 hours and fetched three symbols at a time; ETFs, indices and crypto have none.

**IPOs** lists upcoming, priced and filed IPOs by month, from Nasdaq.

**Calendar** combines both: your watchlist's earnings and ex-dividend dates
next to the macro releases, grouped by day, with the same week arrows and the
saved country and importance filters applied to the macro rows.

Clicking an event asks the AI configured in Settings, as above, using the
Events model or else Model, to analyze that
one release: a summary and the affected stocks and sectors, each with a score,
confidence and reasoning. Only the opened event is sent, along with its figures
and a few current Yahoo headlines about it. Analyses are cached for 6 hours per
model, and a new one is made once the actual figure is out. Details show the model
and generation time; **Regenerate** requests a fresh analysis for that event.

## Screenshots

The demo and screenshots use sample data. Click an image to view it at full
size.

| | |
| :---: | :---: |
| [![Five-year and one-year AAPL charts with linked crosshairs](assets/screenshots/split-charts.png)](assets/screenshots/split-charts.png)<br>**Linked charts** let you inspect the same date in two date ranges. | [![Historical AAPL chart with bar replay controls](assets/screenshots/bar-replay.png)](assets/screenshots/bar-replay.png)<br>**Bar replay** reveals candles at your pace. |
| [![Replay chart with a buy fill and the simulated position panel](assets/screenshots/paper-trading.png)](assets/screenshots/paper-trading.png)<br>**Paper trading** shows the filled order and open position. | [![Historical practice result with return, bars held and a Skip comparison](assets/screenshots/historical-practice.png)](assets/screenshots/historical-practice.png)<br>**Historical practice** shows how a trade performed against skipping. |
| [![AAPL candle chart with an OHLC tooltip and event markers](assets/screenshots/chart.png)](assets/screenshots/chart.png)<br>**Chart** shows candle details and lets you copy or save a PNG, or copy CSV. | [![AAPL chart with indicator overlays, RSI and a technical analysis score](assets/screenshots/technicals.webp)](assets/screenshots/technicals.webp)<br>**Technicals** computes signals and targets from the chart's candles. |
| [![Market overview with indices, macro quotes, sectors and movers](assets/screenshots/market.png)](assets/screenshots/market.png)<br>**Market** groups indices, sectors and daily movers. | [![Stock watchlist with session prices and named groups](assets/screenshots/watchlist.png)](assets/screenshots/watchlist.png)<br>**Watchlist** keeps prices and session moves for starred symbols together. |
| [![Bar replay with a daily chart and a weekly second chart stopped at the same date](assets/screenshots/multi-timeframe-replay.png)](assets/screenshots/multi-timeframe-replay.png)<br>**Multi-timeframe replay** keeps the second chart on the replay moment at its own interval. | [![Practice view with saved runs, a stats card, breakdowns by symbol and tag, and a trade history](assets/screenshots/practice-stats.png)](assets/screenshots/practice-stats.png)<br>**Practice stats** summarize saved runs and list each trade with its tags and note. |
| [![Name the pattern quiz with four choices and the explanation of the correct answer](assets/screenshots/pattern-trainer.png)](assets/screenshots/pattern-trainer.png)<br>**Pattern trainer** asks you to name the highlighted candles, then explains the answer. | [![Chart with a double top and a falling wedge drawn on it and listed in Technicals](assets/screenshots/chart-patterns.png)](assets/screenshots/chart-patterns.png)<br>**Chart patterns** are drawn on the chart and listed in Technicals with a quality score. |
| [![Strategy backtest with trade markers, an equity curve with drawdown and a parameter sweep heatmap](assets/screenshots/backtest-report.png)](assets/screenshots/backtest-report.png)<br>**Backtest report** charts equity and drawdown and sweeps two parameters into a heatmap. | [![Chart with Keltner channels, Parabolic SAR dots and a CCI pane](assets/screenshots/studies.png)](assets/screenshots/studies.png)<br>**Studies** add channels, Parabolic SAR and oscillator panes without running Analyze. |
| [![Watchlist screener with three conditions and a results table sorted by one-month performance](assets/screenshots/screener.png)](assets/screenshots/screener.png)<br>**Screener** filters the watchlist by conditions you build and shows the columns you pick. | [![Point and Figure chart with X and O columns and a column tooltip](assets/screenshots/point-and-figure.png)](assets/screenshots/point-and-figure.png)<br>**Chart types** include Point & Figure, Kagi, Line break and Range bars. |
| [![Chart with an Elliott impulse, an XABCD pattern and a callout, and the Objects list open](assets/screenshots/drawing-objects.png)](assets/screenshots/drawing-objects.png)<br>**Objects** lists every drawing so you can hide, lock, rename or delete it. | [![Search overlay over a blurred chart with the command add alert nvda >= 170 and its preview row](assets/screenshots/search-commands.png)](assets/screenshots/search-commands.png)<br>**Search and commands** open a symbol or run a command, with a preview of what Enter will do. |
| [![Option chain with calls on the left and puts on the right, split by a divider](assets/screenshots/options-split.png)](assets/screenshots/options-split.png)<br>**Options** can show calls and puts side by side, with greeks. | [![Income statement table with four fiscal years next to the chart](assets/screenshots/financial-statements.png)](assets/screenshots/financial-statements.png)<br>**Financial statements** add income, balance sheet and cash flow tables. |
| [![Chart with Hull MA, ZigZag and a regression channel, and Stoch RSI and Aroon panes](assets/screenshots/study-library.png)](assets/screenshots/study-library.png)<br>**More studies** include Hull MA, ZigZag, a regression channel, Stoch RSI and Aroon. | |

## Data

Quotes, charts, news and fundamentals come from Yahoo Finance's public chart,
search and quoteSummary endpoints. They are not an official API and can change
or rate-limit without notice, and quotes may be delayed. Logos come from
[Elbstream](https://elbstream.com/logos)'s logo API (formerly Parqet); the
**Logos by Elbstream** link in the footer is the attribution its free tier
requires. Filings come from SEC EDGAR's public submissions API and are only
requested after you enter a contact email. Market-wide earnings, dividend and
IPO calendars come from Nasdaq's public calendar endpoints. Economic series come from FRED and the World Bank, yield curves from FRED and the ECB, Treasury auctions from TreasuryDirect, crypto screeners and tick data from Coinbase, Kraken, OKX and GeckoTerminal, market-wide symbol lists from Nasdaq, and the Newswire from public Google News and Dow Jones RSS feeds; all are keyless public endpoints. Analysis and sentiment run on your machine. Not investment advice.

## Files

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

## Development

### Build

Requirements: Rust 1.85+, Node 20+, and the
[Tauri 2 prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev          # dev build with hot reload
npx tauri build            # installer (NSIS on Windows, .app and .dmg on macOS)
```

`npx tauri build` also signs the updater bundles, which needs the private key
(see [Updater key](#updater-key)). Without it, skip the updater artifacts:

```bash
npx tauri build -c '{"bundle":{"createUpdaterArtifacts":false}}'
```

The Windows installer installs per user (no UAC prompt), in English. On
macOS, `src-tauri/Info.plist` sets `LSUIElement` so tickr never shows a Dock
icon; the minimum version is macOS 10.15.

### Releasing

Releases are built by GitHub Actions. Bump the version in `package.json`,
`src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, add a `CHANGELOG.md`
entry, then push a tag:

```bash
git tag v0.11.84
git push origin v0.11.84
```

`.github/workflows/release.yml` builds the Windows NSIS installer and a
universal macOS `.app`/`.dmg` with `tauri-apps/tauri-action`, and attaches them
to a **draft** release for that tag, along with the signed updater bundles and
`latest.json`. Failed asset uploads are retried twice. A last job checks that
`latest.json` lists Windows and both macOS architectures; if it fails, re-run
the failed jobs from the Actions tab, which re-uploads into the same draft. Once that check passes the workflow publishes the
release and marks it latest. Installed copies only see it once it is published and marked
latest (not a pre-release), because the updater reads
`releases/latest/download/latest.json`.

You rarely need to push the tag yourself: when CI passes on `main` and the
version in `package.json` has no tag yet, CI creates the tag and starts the
Release workflow, so merging a version bump publishes it.

#### Updater key

Updates are signed with a minisign key pair, separate from code signing and
free. The public key is `plugins.updater.pubkey` in
`src-tauri/tauri.conf.json`. The private key stays off the repo, in
`~/.tauri/tickr.key`, and CI reads it from the `TAURI_SIGNING_PRIVATE_KEY`
repository secret. Set it to the file's contents, unchanged (one base64 line):

```bash
gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/tickr.key
```

The key has no password, so leave `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` unset.
If the secret is missing or mangled, tauri fails at the end of the build with
"Missing comment in secret key"; the release workflow checks the secret first
and fails right away instead.

Back the key up somewhere safe. If it is lost, installed copies reject every
future update and users have to reinstall by hand. A local `npx tauri build`
needs the same two variables, or it fails at the updater signing step.

`.github/workflows/ci.yml` runs `npm run check`, `npm test`,
`cargo clippy -- -D warnings` and `cargo test` (Windows and macOS) on every
push to `main` and every pull request.

#### Code signing

Releases are not code-signed yet (see [First launch](#first-launch)). macOS
builds are ad-hoc signed (`bundle.macOS.signingIdentity: "-"`), so Gatekeeper
reports an unidentified developer rather than a damaged app. Signing needs
certificates, so it is set up through environment variables at build time
rather than in the repo.

**macOS** needs a Developer ID Application certificate in the keychain and an
Apple ID app-specific password (or an App Store Connect API key) for
notarization. Remove `"signingIdentity": "-"` from `tauri.conf.json` first;
`tauri build` signs, notarizes and staples when these are set:

```bash
export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export APPLE_ID="you@example.com"
export APPLE_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="TEAMID"
npx tauri build --target universal-apple-darwin
```

**Windows** can use an Authenticode certificate (set
`bundle.windows.certificateThumbprint`, `digestAlgorithm: "sha256"` and a
`timestampUrl` in `tauri.conf.json`) or Azure Trusted Signing (set
`bundle.windows.signCommand` to a `trusted-signing-cli` call). See
[Windows code signing](https://v2.tauri.app/distribute/sign/windows/) and
[macOS code signing](https://v2.tauri.app/distribute/sign/macos/). In CI, add
the Apple values as repository secrets (plus `APPLE_CERTIFICATE`, the base64
`.p12`, and `APPLE_CERTIFICATE_PASSWORD`) and uncomment them in
`release.yml`.

`npm run icon` regenerates the app icons from `scripts/make-icon.mjs`.

### Tests

```bash
cd src-tauri && cargo test # technical analysis (indicators, patterns, Fibonacci, scoring), quote, analyst, earnings, rating change, stats, financials, market and news parsing, headline sentiment, sessions, tray tooltip and title, icon compositing, settings, watchlist symbols and groups, economic calendar and watchlist dates, update menu labels, Alpaca paper orders
cd src-tauri && cargo test -- --ignored live   # analyst, market, financials, economic calendar and watchlist date fetches against Yahoo (network)
npm test                   # formatters, watchlist sort, calendar filters and dates, hotkey recording and display, keybinds, studies, Pine scripts, paper orders and stats, backtests, chart grids, layouts, market holidays, floating ticker
npm run check              # svelte-check
```

### Layout

```
src-tauri/src/
  quote.rs      Yahoo chart/search: fetch, parse, market session, extended-hours price
  analysis/     local technical analysis: indicators (RSI, SMA/EMA, ATR, σ), patterns, Fibonacci swing, score and targets
  analyst.rs    Yahoo quoteSummary: cookie/crumb session, consensus and price targets, 12 h cache
  earnings.rs   Yahoo quoteSummary: past EPS reports and next report date
  ownership.rs  Yahoo quoteSummary: insider transactions, institution and fund holders
  sec.rs        SEC EDGAR: ticker to CIK map (24 h) and recent filings (6 h), rate limited
  events.rs     Yahoo economic calendar: any week, all countries, paged; AI analysis of one event on demand, 6 h cache
  calendar.rs   Yahoo quoteSummary calendarEvents: earnings and ex-dividend dates per watchlist symbol, 6 h cache
  grades.rs     Yahoo quoteSummary: analyst upgrades, downgrades and initiations
  stats.rs      Yahoo quoteSummary: key statistics in labeled sections
  financials.rs Yahoo fundamentals-timeseries: annual and quarterly income statement, balance sheet and cash flow line items, 12 h cache
  market.rs     Yahoo batch quotes and screeners: indices, macro, sectors, top movers
  news.rs       Yahoo search news: 20 latest headlines, newest first, web links only
  sentiment.rs  headline tone (positive, negative, neutral) from a financial keyword list
  poller.rs     Balanced/Low-power refresh, alert cadence, system wake and network recovery
  tray.rs       tooltip text, macOS menu bar title, and the right-click menu
  trayicon.rs   icon (32 px, 36 px on macOS): logo in a rounded square plus a direction badge
  logo.rs       Elbstream logo fetch with a disk cache
  window.rs     create, OS theme background, reveal after first paint, unload on minimize, geometry
  hotkey.rs     global shortcut register/swap with rollback
  commands.rs   window commands and the injected first-frame payload
  settings.rs   JSON settings in the OS config dir
  autostart.rs  launch at login: restores the Run entry after upgrades
  updater.rs    background update checks, tray menu state, install and restart
  broker.rs     Alpaca paper trading: place, list and cancel orders, positions, account (paper host only)
    alert_center.rs  alert webhooks (Discord, Telegram, ntfy), sound, history and group alerts
  portfolio.rs  portfolio lots, saved in Backup
  watchmeta.rs  watchlist flags, notes and dividers, saved in Backup
  universe.rs   screener and heatmap symbol lists: S&P 500, Nasdaq 100, Russell 1000, crypto and forex (.txt files beside it)
  ticker.rs     floating ticker window
src-tauri/windows/hooks.nsh   NSIS uninstall hook: autostart entry and app data
.github/workflows/  ci.yml (checks on push/PR), release.yml (installers, updater bundles and latest.json on tag push)
ui/index.html, ui/ticker.html   entries for the main window and the floating ticker
ui/src/         App, Left (ticker and details), Chart (canvas, analysis overlays), ExtraChart (second and grid charts), Technicals, Indicators (Indicators overlay), PineEditor, Layouts, Analysts, Earnings, Ownership, Stats, Market, Events, WatchCalendar, News, Watchlist, WatchDivider, WatchIO, WatchRowMenu, Portfolio, AlertsOverlay, AlertDelivery, GroupAlerts, FoldSection, Broker (Alpaca paper account), Ticker (floating ticker), CommandSearch (search and commands), UndoFuse (Undo pill), Search (extra chart symbol box), Settings, Footer
ui/src/lib/holidays.ts   US market holidays and half-days for the future time axis and snooze
```

### Memory (Windows 11, release build)

| State | Processes | Private |
| --- | --- | --- |
| Window open | 7 | 132 MB |
| Window unloaded (tray only) | 1 | 7 MB |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports should include
`tickr.log`, your OS and the tickr version.

## Market data

- Yahoo is the default; no provider configuration is required.
- To use Alpaca, open Settings > Market data, choose Alpaca, select a feed, enter your key ID and secret, then Save and Test connection.
- Blank key fields keep saved credentials.
- Clear keys removes them and switches back to Yahoo.
- The same keys can route paper-view orders to your Alpaca paper account (see [Replay and trading practice](#replay-and-trading-practice)).

- Free Alpaca keys provide real-time IEX trades for US stocks.
- IEX covers one exchange; the paid SIP feed provides consolidated US market data and requires the appropriate subscription.
- Only symbols of one to five uppercase letters use Alpaca.
- Indices, crypto, foreign listings and symbols such as BRK-B continue to use Yahoo.
- Yahoo also supplies company metadata, sessions, corporate actions and quote volume.
- Alpaca supplies prices for the selected stock, the watchlist and alerts, chart candles, and older intraday candles when you scroll the chart back (split-adjusted, from your selected feed), with automatic Yahoo fallback on failure.
- The footer shows the actual quote source and stream status.

- Watchlist and alert prices take one Alpaca snapshot request per refresh for all their stocks, since free Alpaca keys allow 200 requests per minute.
- The stream subscribes only to the selected stock, using one connection (the free plan allows one connection and 30 symbols).
- Polling continues as a backstop.
- Authentication, connection-limit and subscription errors pause stream retries until the symbol or provider configuration changes.

- Keys are stored in `.env.local` in tickr's OS configuration directory, alongside the AI configuration, and are never returned to the page.
- `settings.json` stores only the provider and feed.
- Changing market data settings reloads the chart.

## License

MIT. Company logos are provided by [Elbstream](https://elbstream.com/logos).
