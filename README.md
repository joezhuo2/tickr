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
  <a href="#documentation">Documentation</a> •
  <a href="features.md">All features</a> •
  <a href="hotkeys.md">Hotkeys</a> •
  <a href="screenshots.md">Screenshots</a> •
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

<p align="center"><img src="assets/tickr-demo.webp" alt="Tickr demo: the crosshair moves across linked AAPL and NVDA charts, a typed command sets a price alert, the Technicals panel opens, and a simulated buy fills during bar replay" width="100%"></p>

## Download

Get the latest installer from
[Releases](https://github.com/joezhuo2/tickr/releases/latest):

- **Windows:** `tickr_x.y.z_x64-setup.exe`. Installs per user, no admin prompt.
- **macOS:** `tickr_x.y.z_universal.dmg` (Apple silicon and Intel), macOS 10.15
  or later. Drag tickr into Applications.

### First launch

**Windows:** the app and its installer are code-signed since v0.12.33. If
SmartScreen still says "Windows protected your PC" on a new release, click
**More info**, then **Run anyway**.

> [!TIP]
> If Microsoft Defender removes a version before v0.12.33 as
> `Trojan:Win32/Bearfoos` (a false positive on the unsigned builds), install
> the newest release.

> [!WARNING]
> The macOS app is not notarized yet, so macOS warns the first time you open
> it. The builds come from the public
> [build workflow](.github/workflows/build.yml), so you can check what went
> into them.

**macOS 15 (Sequoia) or later:** open tickr and close the warning that it can't
be verified. Go to **System Settings > Privacy & Security**, scroll down to the
message about tickr, click **Open Anyway**, then confirm with your password.

- **macOS 14 or earlier:** right-click tickr in Applications, choose
  **Open**, then **Open** again.
- **macOS says tickr "is damaged and can't be opened":** the download was
  quarantined. Run this, then open it again:

  ```bash
  xattr -dr com.apple.quarantine /Applications/tickr.app
  ```

### Updates

From v0.5.1, tickr checks GitHub 30 seconds after launch and every 12 hours.
When a new version is out, the tray menu item reads **Install vX.Y.Z and
restart**. **Check for updates** checks right away, and **Check for updates
automatically** turns the background checks off. Versions before v0.5.1 can't
update themselves: install v0.5.1 once from Releases.

> [!IMPORTANT]
> Nothing installs until you click the update item. tickr then checks the
> update's signature against the key built into the app, installs it and
> restarts. The first-launch warnings don't come back after an update.

## Features

- **Charts:** live prices, candles, Heikin Ashi, Renko, Point & Figure and more, with linked second charts, grids and saved layouts.
- **Drawings and studies:** dozens of drawing tools, built-in studies, chart patterns and a Pine Script editor.
- **Replay and practice:** bar replay, simulated paper trading, random historical practice and a pattern trainer.
- **Backtesting:** test entry and exit rules, sweep parameters and run walk-forward and Monte Carlo checks.
- **Watchlist and screener:** groups, notes, flags, filters by conditions or chart patterns, and a portfolio view.
- **Alerts:** price, indicator and event alerts with sound, webhooks, snooze and expiry.
- **Research:** technicals with a score and targets, analysts, earnings, financials, options, ownership and news.
- **Market:** indices, sectors, movers, economic and earnings calendars, and a live newswire.
- **Command search:** type a symbol or a short command such as `alert nvda >= 170` and see what Enter will do first.
- **Web pages in tickr:** a toolbar dropdown opens Yahoo, TradingView, SEC and news pages in place of the chart.
- **Tray and hotkeys:** a quote on hover, a global hotkey, a floating ticker, and rebindable in-window keys.
- **Themes and backup:** light, dark and custom colors and fonts, and a JSON backup of your settings.

> [!NOTE]
> Paper trading, replay and practice are simulated. tickr is not investment
> advice.

The full breakdown is in [features.md](features.md).

## Documentation

| File | What it covers |
| --- | --- |
| [features.md](features.md) | Every feature in detail |
| [hotkeys.md](hotkeys.md) | Global hotkeys, in-window keybinds and the command search list |
| [screenshots.md](screenshots.md) | Screenshots of the main views |
| [market-data.md](market-data.md) | Data sources, the Alpaca option and attribution |
| [project-structure.md](project-structure.md) | Source layout, tests, memory use and where files are stored |
| [APP-MAP.md](APP-MAP.md) | Which source file draws each part of the screen |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Reporting bugs and opening pull requests |

> [!NOTE]
> Quotes, charts and news come from Yahoo Finance's public endpoints. They are
> not an official API, can change or rate-limit without notice, and may be
> delayed. See [market-data.md](market-data.md).

## Development

### Build

Requirements: Rust 1.85+, Node 20+, and the
[Tauri 2 prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev          # dev build with hot reload
npx tauri build            # installer (NSIS on Windows, .app and .dmg on macOS)
```

To build without the updater artifacts, which need a private signing key:

```bash
npx tauri build -c '{"bundle":{"createUpdaterArtifacts":false}}'
```

The Windows installer installs per user (no UAC prompt), in English. On
macOS, `src-tauri/Info.plist` sets `LSUIElement` so tickr never shows a Dock
icon; the minimum version is macOS 10.15. `npm run icon` regenerates the app
icons from `scripts/make-icon.mjs`.

### Checks

```bash
npm run check              # svelte-check
npm test                   # frontend tests
cd src-tauri && cargo test # backend tests
```

More test commands are in [project-structure.md](project-structure.md#tests).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports should include
`tickr.log`, your OS and the tickr version.

## License

MIT. Company logos are provided by [Elbstream](https://elbstream.com/logos).
