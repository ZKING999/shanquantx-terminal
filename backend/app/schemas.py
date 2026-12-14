from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class CandleOut(BaseModel):
    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float


class CandlesResponse(BaseModel):
    provider: str
    symbol: str
    timeframe: str
    candles: list[CandleOut]
    has_more: bool


class SymbolOut(BaseModel):
    symbol: str
    description: str
    category: str
    digits: int


class QuoteOut(BaseModel):
    symbol: str
    bid: float
    ask: float
    last: float
    change_pct: float
    high: float
    low: float
    time: int


class ProviderOut(BaseModel):
    id: str
    name: str
    description: str
    is_simulated: bool


class HealthOut(BaseModel):
    status: str
    version: str
    default_provider: str


class WorkspaceIn(BaseModel):
    data: dict[str, Any]


class WatchlistIn(BaseModel):
    symbols: list[str] = Field(max_length=200)
