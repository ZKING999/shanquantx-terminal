"""WebSocket sessions. Each subscription is one asyncio task that pumps a provider stream
to the client, retrying temporary failures with backoff."""
from __future__ import annotations

import asyncio
import logging
from dataclasses import asdict
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

from .providers.base import SymbolNotFound
from .providers.registry import ProviderRegistry
from .timeframes import TIMEFRAMES

log = logging.getLogger("sqx.stream")


class StreamSession:
    def __init__(self, ws: WebSocket, registry: ProviderRegistry) -> None:
        self.ws = ws
        self.registry = registry
        self._tasks: dict[str, asyncio.Task] = {}
        self._send_lock = asyncio.Lock()

    async def _send(self, payload: dict[str, Any]) -> None:
        async with self._send_lock:
            await self.ws.send_json(payload)

    async def _status(self, sub_id: str, symbol: str, tf: str, state: str, message: str = "") -> None:
        await self._send(
            {"type": "status", "id": sub_id, "symbol": symbol, "timeframe": tf, "state": state, "message": message}
        )

    async def run(self) -> None:
        await self.ws.accept()
        try:
            while True:
                msg = await self.ws.receive_json()
                await self._handle(msg)
        except WebSocketDisconnect:
            pass
        finally:
            for t in self._tasks.values():
                t.cancel()
            await asyncio.gather(*self._tasks.values(), return_exceptions=True)

    async def _handle(self, msg: dict[str, Any]) -> None:
        action = msg.get("action")
        sub_id = str(msg.get("id", ""))
        if action == "ping":
            await self._send({"type": "pong"})
        elif action == "unsubscribe":
            task = self._tasks.pop(sub_id, None)
            if task:
                task.cancel()
        elif action == "subscribe":
            old = self._tasks.pop(sub_id, None)
            if old:
                old.cancel()
            provider_id, symbol, tf = msg.get("provider"), msg.get("symbol"), msg.get("timeframe")
            if tf not in TIMEFRAMES or not symbol:
                await self._send({"type": "status", "id": sub_id, "state": "error", "message": "Invalid subscription"})
                return
            try:
                provider = self.registry.get(str(provider_id))
            except KeyError:
                await self._send({"type": "status", "id": sub_id, "state": "error", "message": f"Unknown provider '{provider_id}'"})
                return
            self._tasks[sub_id] = asyncio.create_task(self._pump(sub_id, provider, str(symbol), tf))

    async def _pump(self, sub_id: str, provider, symbol: str, tf: str) -> None:
        backoff = 1.0
        try:
            while True:
                try:
                    await self._status(sub_id, symbol, tf, "connecting")
                    first = True
                    async for candle in provider.stream(symbol, tf):
                        if first:
                            await self._status(sub_id, symbol, tf, "live")
                            first, backoff = False, 1.0
                        await self._send(
                            {"type": "candle", "id": sub_id, "symbol": symbol, "timeframe": tf, "candle": asdict(candle)}
                        )
                    reason = "Stream closed by server"
                except SymbolNotFound as exc:
                    await self._status(sub_id, symbol, tf, "error", str(exc))
                    return
                except (asyncio.CancelledError, WebSocketDisconnect):
                    raise
                except Exception as exc:  # noqa: BLE001 - report and retry
                    reason = str(exc) or exc.__class__.__name__
                    log.warning("stream %s %s/%s failed: %s", provider.id, symbol, tf, reason)
                await self._status(sub_id, symbol, tf, "reconnecting", reason)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 30.0)
        except asyncio.CancelledError:
            raise
        except Exception:  # client socket gone
            return
