# SHANQUANTX TERMINAL
**Professional Trading Workstation** - Developed by ShanQuantX | Shan Creative Studio

Phase 1 of 6: desktop application + charting engine.

## What works in Phase 1

- Electron desktop app (Windows 10/11) with a Python FastAPI data service and SQLite storage
- Charts: Candlesticks, Heikin Ashi, Bars, Line, Area, Renko (custom, close-based, ATR or manual brick)
- Timeframes M1, M5, M15, M30, H1, H4, D1, W1; crosshair (normal / magnet), zoom, scroll, price + time scale, log scale, volume
- Layouts: 1 chart, 2 side by side, 2 stacked, 4 charts. Each chart has its own symbol, timeframe and type
- Historical data that loads more automatically as you scroll left
- Live candle updates over WebSocket
- Chart replay: pick a start bar, then play / pause / step / change speed / scrub
- Watchlist with live prices (add, remove, saved), market-info panel, event log, UTC / local time switch, PNG screenshot
- Workspace (layout, symbols, timeframes, chart types, watchlist) is saved automatically and restored on restart

Not in Phase 1 on purpose (so nothing here is a dead button): drawing tools and indicators (Phase 2),
broker feeds (Phase 3), trading panel / MT5 (Phase 4), ICT/SMC tools (Phase 5), installer (Phase 6).

## Data sources

| Source | What it is |
|---|---|
| **Demo (simulated data)** | Built-in simulator. Works offline, always labelled "Simulated". NOT real prices. Use it to test charts and replay. |
| **Binance (public market data)** | Real crypto prices and history (BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT, XRPUSDT, DOGEUSDT, ADAUSDT, PAXGUSDT). No key needed. |

Real forex / gold broker data (Exness, IC Markets, Pepperstone, XM, OANDA) arrives in Phase 3, after each
broker's real integration options are verified.

## Install (Windows)

You need: **Node.js 20+** (https://nodejs.org) and **Python 3.10+** (https://www.python.org, tick "Add python.exe to PATH").

1. Unzip this folder anywhere (a path without special characters is best).
2. Double-click **setup.bat** (installs Python + npm packages, about 5 minutes; downloads Electron).
3. Double-click **start.bat** to open SHANQUANTX TERMINAL.

`dev.bat` starts development mode with hot reload (F12 opens DevTools).

Your saved data lives in `%APPDATA%\SHANQUANTX TERMINAL\sqx.db`.

## Using it

- **Symbol**: top-left button or click a watchlist row. **Timeframe / chart type / layout / data source**: top bar.
- Click a chart to make it the active one (brass outline); the top bar and left tools control the active chart.
- **Left tools**: magnet crosshair, volume, log scale, fit all, jump to latest, save PNG.
- **Replay**: press *Replay*, click the bar to start from. Space = play/pause, Left/Right = step, Esc = exit.
- Renko: choose the type, then set *Brick* (price units) or leave it on *Auto*.
- Bottom-right of the window: click the clock to switch between UTC and local time.

## Testing

Double-click **test.bat**, or run:

```
npm run typecheck        TypeScript (renderer, config, Electron)
npm test                 chart math: Heikin Ashi, Renko, ATR (vitest)
npm run test:backend     Python: providers, REST API, auth, WebSocket (pytest)
npm run build && npm run smoke
                         end-to-end: launches the real app, drives the UI, saves screenshots to smoke-output/
```

`npm run smoke` on Linux needs a display: `xvfb-run -a npx electron scripts/smoke.js --no-sandbox`.
Set `SQX_PYTHON` to a Python that has `backend/requirements.txt` installed if you did not use setup.bat.

## Troubleshooting

- **"Could not start python"**: run setup.bat again; it creates `backend\.venv`.
- **Binance shows an error**: your network or region blocks Binance's public API. Switch the data source to Demo.
- **Blank window after an update**: delete `dist` and `dist-electron`, then run start.bat again.

## Project layout

```
backend/     FastAPI service: providers, REST, WebSocket, SQLite, tests
electron/    Electron main + preload (starts/stops the backend, secure bridge)
src/         React UI: components, stores, API client, chart engine (src/chart)
scripts/     smoke test, backend test runner
docs/        ARCHITECTURE.md
```

See `docs/ARCHITECTURE.md` for the design and how Phases 2-6 plug in. Third-party licences: `THIRD_PARTY_NOTICES.md`.
