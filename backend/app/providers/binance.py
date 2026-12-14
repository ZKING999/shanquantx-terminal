"""Binance public market data (REST + WebSocket). No account, no API key.

Endpoints used (all documented, unauthenticated market-data endpoints):
  GET  /api/v3/klines          candles
  GET  /api/v3/ticker/24hr     bid/ask/last/24h change, high, low
  GET  /api/v3/exchangeInfo    price precision (PRICE_FILTER.tickSize)
  WSS  /ws/<symbol>@kline_<interval>   live candle updates
"""
from __future__ import annotations

import json
import time
from collections.abc import AsyncIterator, Callable
from typing import Any

import httpx

from ..timeframes import BINANCE_INTERVALS
from .base import Candle, MarketDataProvider, ProviderError, Quote, SymbolInfo, SymbolNotFound

# (symbol, description, category, fallback digits)
_CATALOG: tuple[tuple[str, str, str, int], ...] = (
    ("BTCUSDT", "Bitcoin / Tether", "Crypto", 2),
    ("ETHUSDT", "Ethereum / Tether", "Crypto", 2),
    ("BNBUSDT", "BNB / Tether", "Crypto", 2),
    ("SOLUSDT", "Solana / Tether", "Crypto", 2),
    ("XRPUSDT", "XRP / Tether", "Crypto", 4),
    ("DOGEUSDT", "Dogecoin / Tether", "Crypto", 5),
    ("ADAUSDT", "Cardano / Tether", "Crypto", 4),
    ("PAXGUSDT", "PAX Gold (gold-backed token) / Tether", "Commodity", 2),
)


def parse_kline_row(row: list[Any]) -> Candle:
    return Candle(
        time=int(row[0]) // 1000,
        open=float(row[1]),
        high=float(row[2]),
        low=float(row[3]),
        close=float(row[4]),
        volume=float(row[5]),
    )


def parse_kline_event(raw: str | bytes) -> Candle | None:
    msg = json.loads(raw)
    data = msg.get("data", msg) if isinstance(msg, dict) else None
    if not isinstance(data, dict) or data.get("e") != "kline":
        return None
    k = data["k"]
    return Candle(
        time=int(k["t"]) // 1000,
        open=float(k["o"]),
        high=float(k["h"]),
        low=float(k["l"]),
        close=float(k["c"]),
        volume=float(k["v"]),
    )


def digits_from_tick_size(tick: str) -> int:
    s = tick.rstrip("0")
    return len(s.split(".")[1]) if "." in s else 0


class BinanceProvider(MarketDataProvider):
    id = "binance"
    name = "Binance (public market data)"
    description = "Real crypto prices and history from Binance's public market-data API. No account or key needed."
    is_simulated = False

    def __init__(
        self,
        rest_urls: list[str],
        ws_urls: list[str],
        client: httpx.AsyncClient | None = None,
        ws_connect: Callable[..., Any] | None = None,
    ) -> None:
        self._rest_urls = rest_urls
        self._ws_urls = ws_urls
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=6.0))
        if ws_connect is None:
            import websockets

            ws_connect = websockets.connect
        self._ws_connect = ws_connect
        self._digits: dict[str, int] = {s: d for s, _, _, d in _CATALOG}
        self._digits_ok = False
        self._digits_retry_at = 0.0

    def _check(self, symbol: str) -> str:
        if symbol not in {s for s, *_ in _CATALOG}:
            raise SymbolNotFound(f"Unknown symbol '{symbol}' for provider 'binance'")
        return symbol

    async def _get(self, path: str, params: dict[str, Any]) -> Any:
        failures: list[str] = []
        for base in self._rest_urls:
            try:
                resp = await self._client.get(f"{base}{path}", params=params)
            except httpx.HTTPError as exc:
                failures.append(f"{base}: {exc.__class__.__name__} {exc}")
                continue
            if resp.status_code == 200:
                return resp.json()
            if resp.status_code == 451:
                failures.append(f"{base}: blocked in your region (HTTP 451)")
            elif resp.status_code in (418, 429):
                failures.append(f"{base}: rate limited (HTTP {resp.status_code})")
            else:
                failures.append(f"{base}: HTTP {resp.status_code} {resp.text[:120]}")
        raise ProviderError("Binance request failed. " + " | ".join(failures or ["no endpoint configured"]))

    async def _load_digits(self) -> None:
        if self._digits_ok or time.monotonic() < self._digits_retry_at:
            return
        try:
            names = json.dumps([s for s, *_ in _CATALOG], separators=(",", ":"))
            data = await self._get("/api/v3/exchangeInfo", {"symbols": names})
            for item in data.get("symbols", []):
                for f in item.get("filters", []):
                    if f.get("filterType") == "PRICE_FILTER" and "tickSize" in f:
                        self._digits[item["symbol"]] = digits_from_tick_size(f["tickSize"])
            self._digits_ok = True
        except ProviderError:
            self._digits_retry_at = time.monotonic() + 60

    async def symbols(self) -> list[SymbolInfo]:
        await self._load_digits()
        return [SymbolInfo(s, desc, cat, self._digits[s]) for s, desc, cat, _ in _CATALOG]

    async def candles(self, symbol: str, timeframe: str, limit: int, before: int | None) -> list[Candle]:
        sym = self._check(symbol)
        interval = BINANCE_INTERVALS[timeframe]
        end = before * 1000 - 1 if before is not None else None
        out: list[Candle] = []
        remaining = limit
        while remaining > 0:
            n = min(remaining, 1000)
            params: dict[str, Any] = {"symbol": sym, "interval": interval, "limit": n}
            if end is not None:
                params["endTime"] = end
            rows = await self._get("/api/v3/klines", params)
            if not rows:
                break
            out = [parse_kline_row(r) for r in rows] + out
            remaining -= len(rows)
            if len(rows) < n:
                break
            end = int(rows[0][0]) - 1
        return out[-limit:]

    async def quotes(self, symbols: list[str]) -> list[Quote]:
        for s in symbols:
            self._check(s)
        if not symbols:
            return []
        data = await self._get("/api/v3/ticker/24hr", {"symbols": json.dumps(symbols, separators=(",", ":"))})
        return [
            Quote(
                symbol=d["symbol"],
                bid=float(d["bidPrice"]),
                ask=float(d["askPrice"]),
                last=float(d["lastPrice"]),
                change_pct=float(d["priceChangePercent"]),
                high=float(d["highPrice"]),
                low=float(d["lowPrice"]),
                time=int(d["closeTime"]) // 1000,
            )
            for d in data
        ]

    async def stream(self, symbol: str, timeframe: str) -> AsyncIterator[Candle]:
        sym = self._check(symbol)
        name = f"{sym.lower()}@kline_{BINANCE_INTERVALS[timeframe]}"
        last_error: Exception | None = None
        for base in self._ws_urls:
            try:
                async with self._ws_connect(f"{base}/ws/{name}", open_timeout=10, ping_interval=20) as ws:
                    async for raw in ws:
                        candle = parse_kline_event(raw)
                        if candle is not None:
                            yield candle
                return
            except Exception as exc:  # noqa: BLE001 - try the next endpoint
                last_error = exc
        raise ProviderError(f"Binance stream unavailable: {last_error}")

    async def aclose(self) -> None:
        await self._client.aclose()
