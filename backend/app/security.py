"""Local API token. Electron generates a random token at launch and hands it to both the
backend (env) and the renderer (preload). Any other local process or web page lacks it."""
from __future__ import annotations

import hmac

from fastapi import HTTPException, Request, WebSocket


def token_ok(expected: str, given: str | None) -> bool:
    if not expected:
        return True
    return given is not None and hmac.compare_digest(expected, given)


async def require_token(request: Request) -> None:
    expected = request.app.state.settings.api_token
    if not token_ok(expected, request.headers.get("x-sqx-token")):
        raise HTTPException(status_code=401, detail="Missing or invalid API token")


def ws_token_ok(ws: WebSocket) -> bool:
    return token_ok(ws.app.state.settings.api_token, ws.query_params.get("token"))
