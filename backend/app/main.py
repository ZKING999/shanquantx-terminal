from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from .config import VERSION, Settings, get_settings
from .db import Database
from .providers.registry import build_registry
from .routers import market, workspace
from .schemas import HealthOut
from .security import ws_token_ok
from .streaming import StreamSession


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.db.init()
        yield
        await app.state.registry.aclose()
        app.state.db.dispose()

    app = FastAPI(title="SHANQUANTX Terminal API", version=VERSION, lifespan=lifespan)
    app.state.settings = settings
    app.state.db = Database(settings.resolved_database_url)
    app.state.registry = build_registry(settings)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "PUT", "POST", "DELETE"],
        allow_headers=["Content-Type", "X-SQX-Token"],
    )

    @app.get("/api/health", response_model=HealthOut)
    async def health():
        return HealthOut(status="ok", version=VERSION, default_provider=settings.default_provider)

    app.include_router(market.router)
    app.include_router(workspace.router)

    @app.websocket("/ws")
    async def ws_endpoint(ws: WebSocket):
        if not ws_token_ok(ws):
            await ws.close(code=4401)
            return
        await StreamSession(ws, app.state.registry).run()

    return app
