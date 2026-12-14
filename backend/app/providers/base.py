"""Market-data provider contract.

Phase 3 adds broker connectors by implementing this same interface, so the API,
the streaming layer and the whole frontend stay untouched.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass


class ProviderError(Exception):
    """Upstream failure that may be temporary (network, rate limit)."""


class SymbolNotFound(ProviderError):
    """The symbol does not exist for this provider. Never retried."""


@dataclass(frozen=True, slots=True)
class Candle:
    time: int  # bar open time, unix seconds (UTC)
    open: float
    high: float
    low: float
    close: float
    volume: float


@dataclass(frozen=True, slots=True)
class SymbolInfo:
    symbol: str
    description: str
    category: str
    digits: int


@dataclass(frozen=True, slots=True)
class Quote:
    symbol: str
    bid: float
    ask: float
    last: float
    change_pct: float
    high: float
    low: float
    time: int


class MarketDataProvider(ABC):
    id: str
    name: str
    description: str
    is_simulated: bool = False

    @abstractmethod
    async def symbols(self) -> list[SymbolInfo]: ...

    @abstractmethod
    async def candles(self, symbol: str, timeframe: str, limit: int, before: int | None) -> list[Candle]:
        """Ascending candles. `before` (unix s) returns only bars opened strictly earlier."""

    @abstractmethod
    async def quotes(self, symbols: list[str]) -> list[Quote]: ...

    @abstractmethod
    def stream(self, symbol: str, timeframe: str) -> AsyncIterator[Candle]:
        """Yield the forming candle every time it changes."""

    async def aclose(self) -> None:  # pragma: no cover - default no-op
        return None

    async def info_for(self, symbol: str) -> SymbolInfo:
        for s in await self.symbols():
            if s.symbol == symbol:
                return s
        raise SymbolNotFound(f"Unknown symbol '{symbol}' for provider '{self.id}'")
