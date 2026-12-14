# SHANQUANTX TERMINAL - Architecture (Phase 1)

## 1. Process model

```
 Electron main (electron/main.ts)
   |- picks a free port + random API token
   |- spawns Python backend (stdin pipe kept open = parent watchdog)
   |- opens the window (sandboxed, contextIsolation, CSP in production)
   |
   |  preload.ts exposes only { apiBase, token, savePng }  (no Node in the page)
   v
 Renderer (React + TS + Vite)  --- HTTP + WebSocket on 127.0.0.1 --->  Backend (FastAPI)
   chart engine (Lightweight Charts)                                    providers (demo, binance)
   zustand stores                                                       SQLite via SQLAlchemy
```

- The backend is a separate process because broker/MT5 work (Phases 3-4) is Python-native and must not
  block the UI. If Electron dies the backend exits by itself (stdin pipe closes).
- Everything is bound to 127.0.0.1. Every API call needs the per-launch token (header `X-SQX-Token`, or `?token=` for the WebSocket).
  A web page in your browser cannot call the API: it has no token and CORS only allows the app's own origin.

## 2. Backend (`backend/app`)

| Module | Job |
|---|---|
| `config.py` | Settings from `SQX_*` environment variables |
| `db.py`, `models.py` | SQLAlchemy 2.0. Tables: `key_value` (workspace JSON), `watchlist_items`. Any SQLAlchemy URL works, so PostgreSQL is a config change (`SQX_DATABASE_URL`) |
| `providers/base.py` | `MarketDataProvider` contract: `symbols`, `candles`, `quotes`, `stream` |
| `providers/demo.py` | Deterministic simulator: one continuous price function per symbol sampled by every timeframe |
| `providers/binance.py` | Public REST klines / 24h ticker / exchangeInfo + kline WebSocket, with endpoint fallback |
| `routers/market.py` | `GET /api/providers, /symbols, /candles, /quotes` |
| `routers/workspace.py` | `GET/PUT /api/workspace, /api/watchlist` |
| `streaming.py` | `/ws`: `subscribe` / `unsubscribe` per chart; retries with backoff; stale-message safe |
| `security.py` | Token check |

Candle API: `GET /api/candles?provider&symbol&timeframe&limit<=5000&before=<unix>` returns ascending bars and `has_more`.
The newest bar is the still-forming one; the stream replaces it until a new bar opens.

## 3. Chart engine (`src/chart`)

- `ChartController` is the only code that touches Lightweight Charts. React calls it; it never calls React.
  It owns: series per chart type, derived data (Heikin Ashi / Renko), live updates, lazy history, replay, legend.
- `transform.ts`: pure functions (unit tested): Heikin Ashi, ATR, Renko, binary search.
- Live update path: simple types use `series.update` on the last bar; Heikin Ashi recomputes the last bar from the trailing 60 candles (exact to float precision because HA open decays by half every bar); Renko rebuilds because bricks can appear or vanish.
- Lazy history: when the visible range nears the left edge the pane requests `before=<first bar time>`, prepends, and restores the exact visible bars (anchor by time, so it does not jump).
- Replay: the controller keeps the full candle array and a cursor. Every chart type is derived from `candles[0..cursor]`, so Renko/HA replay is correct. Live candles keep arriving into the array while replaying.
- Renko brick times reuse the source candle time (+1 s when one candle makes several bricks) because Lightweight Charts needs strictly increasing times; spacing is by index, so this is invisible.

## 4. Decisions and trade-offs

- **Lightweight Charts 4.2.3 pinned** (v5 changed the series API). The attribution link must stay (see THIRD_PARTY_NOTICES.md).
- **Demo data is synthetic and labelled everywhere.** There is no free, official, keyless feed for XAUUSD/forex, so Phase 1 does not pretend to have one.
- **Provider selection is stateless**: every request names its provider, so the backend holds no "current source" state.
- **One upstream WebSocket per chart** for Binance (simple, fine for 4 charts). A shared multiplexer is a Phase 3 candidate.
- **Workspace is one JSON document** validated on load (`sanitizeWorkspace`), so a corrupt or old saved state never blocks start-up.

## 5. Where the next phases plug in

| Phase | Plug-in point |
|---|---|
| 2 Drawings + indicators | New `src/chart/drawings/*` and `indicators/*` attached through `ChartController` (custom series primitives); persistence = new table `drawings(symbol, provider, json)`; the left toolbar already exists |
| 3 Brokers | New classes implementing `MarketDataProvider` (+ symbol-mapping table); they appear in the Data source menu automatically |
| 4 MT5 trading | New `routers/trading.py` + `trading/` service (official `MetaTrader5` Python package, Windows only); fills the Terminal panel's Trading section; credentials via Windows Credential Manager, never plaintext; demo-first, explicit confirm before live orders |
| 5 ICT/SMC | Pure functions over `Candle[]` (like `transform.ts`) so confirmed signals never repaint; rendered by Phase 2's drawing layer |
| 6 Installer | PyInstaller build of `run_server.py` into `resources/backend/` (`main.ts` already looks there when packaged) + electron-builder |

## 6. Known limits of Phase 1

- Developed and tested on Linux (Electron 45 under Xvfb). The Windows-specific paths (`.bat` scripts, `taskkill`, `Scripts\python.exe`) follow standard Windows behaviour but have not been executed on a real Windows machine.
- The Binance provider is covered by mocked-network tests only (the build sandbox had no access to Binance).
- Demo data has no weekends, sessions or news gaps (24/7 continuous).
- No installer yet (Phase 6); no app icon yet.
