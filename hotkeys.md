# Hotkeys

- [Global hotkeys](#global-hotkeys)
- [In-window keybinds](#in-window-keybinds)
- [Fixed keys](#fixed-keys)
- [Search and commands](#search-and-commands)

## Global hotkeys

- **Global hotkey** (default `Ctrl+Alt+K` on Windows, `⌘⇧K` on macOS) opens the window, or minimizes it if it is focused. See [Global hotkey](features.md#global-hotkey).
- **Quick quote** is a second global hotkey, unset by default, that opens a small quote box. See [Quick quote](features.md#quick-quote).
- Both are set in Settings > Hotkeys: click the field and press a new combination; **Reset** restores the default.

## In-window keybinds

Press **?** for the keyboard shortcut sheet: every hotkey grouped by area, with a filter box (also `keyboard shortcuts` in the command search). The shortcut key itself can be rebound. Settings > Hotkeys and button tooltips list every action.

Click a keybind in Settings > Hotkeys and press a new key to rebind it (an action already on that key takes the old one), or Backspace to unbind it. Keybinds are ignored while typing in a text field.

With the chart focused, typing a letter or digit that is not a keybind opens search with that text.

| Category | Key | Action |
| --- | --- | --- |
| Chart | `C` | Cycle chart type |
| | `L` | Cycle price scale (Lin, Log, %) |
| | `I` | Cycle candle length (Auto, then the lengths the range allows, including presets and remembered custom lengths) |
| | `J` | Toggle second chart |
| | `=` | Open in new window |
| | `Y` | Toggle bar replay |
| | `Q` | Practice on a random setup |
| | `V` | Cycle date range |
| | `R` | Refresh |
| | `F4` | Toggle extended hours |
| | (unbound) | Go to date, compare symbols, reset zoom, auto price scale, cycle left price scale, open chart layouts, toggle chart sync, save chart image, copy chart image, copy candles as CSV |
| Draw | `1` | Draw level (press again for Cursor) |
| | `2` | Draw trendline |
| | `3` | Draw text |
| | `4` | Ruler |
| | `5` | Draw freehand |
| | `[` | Draw box |
| | `]` | Draw ray |
| | `;` | Draw Fibonacci retracement |
| | `'` | Draw long / short position |
| | `/` | Anchored VWAP |
| | `` ` `` | Pin a note |
| | (unbound) | Eraser, every other tool in the drawing bar's flyouts, toggle magnet, toggle stay in tool, hide / show drawings, toggle object tree |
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
| | `H` | Open Paper trading |
| | `.` | Open Strategy backtest |
| | `F2` | Open Stats and financials |
| | (unbound) | Open Strategy dashboard, Ownership, Screener, Portfolio, Order book |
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

Actions marked unbound have no key until you assign one in Settings > Hotkeys.

## Fixed keys

These cannot be rebound.

| Key | Action |
| --- | --- |
| `Ctrl+K` (`Cmd+K` on macOS) | Open search |
| `Alt+←` / `Alt+→` | Back and forward through symbol history |
| `Esc` | Close a dialog, leave zen mode, replay or practice |
| `Space` | Play or pause bar replay |
| `←` / `→` | Step bar replay |
| `End` | Jump to the latest bar |
| `Up`, `Down`, `Home`, `End` | Move along the panel rail when it has focus |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo and redo drawings (and Undo after a command) |
| `Delete` / `Backspace` | Delete the selected drawing |
| `Ctrl+C` / `Ctrl+V` / `Ctrl+D` | Copy, paste and clone a drawing |
| `Enter` | Finish a polyline |

## Search and commands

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
