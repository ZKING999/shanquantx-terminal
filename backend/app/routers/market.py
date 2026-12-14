from __future__ import annotations

from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from ..providers.base import MarketDataProvider, ProviderError, SymbolNotFound
from ..schemas import CandleOut, CandlesResponse, ProviderOut, QuoteOut, SymbolOut
from ..security import require_token
from ..timeframes import TIMEFRAMES

router = APIRouter(prefix="/api", dependencies=[Depends(require_token)])


def get_provider(request: Request, provider: str | None = Query(default=None)) -> MarketDataProvider:
    pid = provider or request.app.state.settings.default_provider
    try:
        return request.app.state.registry.get(pid)
    except KeyError:
        raise HTTPException(404, f"Unknown provider '{pid}'") from None


ProviderDep = Annotated[MarketDataProvider, Depends(get_provider)]


def _provider_call_errors(exc: ProviderError) -> HTTPException:
    if isinstance(exc, SymbolNotFound):
        return HTTPException(404, str(exc))
    return HTTPException(502, str(exc))


@router.get("/providers", response_model=list[ProviderOut])
async def providers(request: Request):
    return [
        ProviderOut(id=p.id, name=p.name, description=p.description, is_simulated=p.is_simulated)
        for p in request.app.state.registry.all()
    ]


@router.get("/symbols", response_model=list[SymbolOut])
async def symbols(provider: ProviderDep):
    try:
        return [SymbolOut(**asdict(s)) for s in await provider.symbols()]
    except ProviderError as exc:
        raise _provider_call_errors(exc) from exc


@router.get("/candles", response_model=CandlesResponse)
async def candles(
    provider: ProviderDep,
    symbol: str,
    timeframe: str = "H1",
    limit: int = Query(default=1000, ge=1, le=5000),
    before: int | None = Query(default=None, ge=0, description="Only bars opened before this unix time"),
):
    if timeframe not in TIMEFRAMES:
        raise HTTPException(422, f"Unknown timeframe '{timeframe}'. Valid: {', '.join(TIMEFRAMES)}")
    try:
        rows = await provider.candles(symbol, timeframe, limit, before)
    except ProviderError as exc:
        raise _provider_call_errors(exc) from exc
    return CandlesResponse(
        provider=provider.id,
        symbol=symbol,
        timeframe=timeframe,
        candles=[CandleOut(**asdict(c)) for c in rows],
        has_more=len(rows) >= limit,
    )


@router.get("/quotes", response_model=list[QuoteOut])
async def quotes(provider: ProviderDep, symbols: str = Query(description="Comma separated")):
    wanted = [s.strip() for s in symbols.split(",") if s.strip()]
    try:
        return [QuoteOut(**asdict(q)) for q in await provider.quotes(wanted)]
    except ProviderError as exc:
        raise _provider_call_errors(exc) from exc
