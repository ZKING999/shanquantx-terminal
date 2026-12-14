from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import delete, select

from ..models import KeyValue, WatchlistItem
from ..schemas import WatchlistIn, WorkspaceIn
from ..security import require_token

router = APIRouter(prefix="/api", dependencies=[Depends(require_token)])

WORKSPACE_KEY = "workspace"

DEFAULT_WATCHLISTS: dict[str, list[str]] = {
    "demo": ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "US30", "NAS100", "BTCUSD"],
    "binance": ["BTCUSDT", "ETHUSDT", "PAXGUSDT", "SOLUSDT"],
}


@router.get("/workspace")
async def get_workspace(request: Request):
    with request.app.state.db.session() as s:
        row = s.get(KeyValue, WORKSPACE_KEY)
        return {"data": row.value if row else None}


@router.put("/workspace")
async def put_workspace(body: WorkspaceIn, request: Request):
    with request.app.state.db.session() as s:
        row = s.get(KeyValue, WORKSPACE_KEY)
        if row:
            row.value = body.data
        else:
            s.add(KeyValue(key=WORKSPACE_KEY, value=body.data))
        s.commit()
    return {"ok": True}


@router.get("/watchlist")
async def get_watchlist(request: Request, provider: str = Query(default="demo")):
    with request.app.state.db.session() as s:
        rows = s.scalars(
            select(WatchlistItem).where(WatchlistItem.provider == provider).order_by(WatchlistItem.position)
        ).all()
        if not rows and provider in DEFAULT_WATCHLISTS:
            for i, sym in enumerate(DEFAULT_WATCHLISTS[provider]):
                s.add(WatchlistItem(provider=provider, symbol=sym, position=i))
            s.commit()
            return {"symbols": list(DEFAULT_WATCHLISTS[provider])}
        return {"symbols": [r.symbol for r in rows]}


@router.put("/watchlist")
async def put_watchlist(body: WatchlistIn, request: Request, provider: str = Query(default="demo")):
    seen: list[str] = []
    for sym in body.symbols:
        if sym not in seen:
            seen.append(sym)
    with request.app.state.db.session() as s:
        s.execute(delete(WatchlistItem).where(WatchlistItem.provider == provider))
        for i, sym in enumerate(seen):
            s.add(WatchlistItem(provider=provider, symbol=sym, position=i))
        s.commit()
    return {"symbols": seen}
