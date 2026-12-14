import pytest
from starlette.websockets import WebSocketDisconnect


def test_health_is_open(client):
    r = client.get("/api/health", headers={"X-SQX-Token": ""})
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_token_required(client):
    assert client.get("/api/symbols", headers={"X-SQX-Token": "wrong"}).status_code == 401
    assert client.get("/api/symbols", headers={"X-SQX-Token": ""}).status_code == 401
    assert client.get("/api/symbols").status_code == 200


def test_providers_symbols_quotes(client):
    ids = {p["id"]: p for p in client.get("/api/providers").json()}
    assert ids["demo"]["is_simulated"] is True and ids["binance"]["is_simulated"] is False
    syms = client.get("/api/symbols", params={"provider": "demo"}).json()
    assert any(s["symbol"] == "XAUUSD" and s["digits"] == 2 for s in syms)
    q = client.get("/api/quotes", params={"provider": "demo", "symbols": "XAUUSD,EURUSD"}).json()
    assert len(q) == 2 and q[0]["bid"] < q[0]["ask"]


def test_candles_shape_and_errors(client):
    r = client.get("/api/candles", params={"symbol": "XAUUSD", "timeframe": "M5", "limit": 50})
    assert r.status_code == 200
    body = r.json()
    assert body["provider"] == "demo" and len(body["candles"]) == 51 and body["has_more"] is True
    assert set(body["candles"][0]) == {"time", "open", "high", "low", "close", "volume"}
    older = client.get(
        "/api/candles",
        params={"symbol": "XAUUSD", "timeframe": "M5", "limit": 50, "before": body["candles"][0]["time"]},
    ).json()
    assert older["candles"][-1]["time"] < body["candles"][0]["time"]

    assert client.get("/api/candles", params={"symbol": "XAUUSD", "timeframe": "M2"}).status_code == 422
    assert client.get("/api/candles", params={"symbol": "XAUUSD", "limit": 0}).status_code == 422
    assert client.get("/api/candles", params={"symbol": "NOPE"}).status_code == 404
    assert client.get("/api/candles", params={"symbol": "XAUUSD", "provider": "x"}).status_code == 404


def test_workspace_roundtrip(client):
    assert client.get("/api/workspace").json() == {"data": None}
    doc = {"layout": "2h", "panes": [{"id": "p1", "symbol": "XAUUSD"}]}
    assert client.put("/api/workspace", json={"data": doc}).status_code == 200
    assert client.get("/api/workspace").json() == {"data": doc}
    doc["layout"] = "4"
    client.put("/api/workspace", json={"data": doc})
    assert client.get("/api/workspace").json()["data"]["layout"] == "4"


def test_watchlist_defaults_replace_and_dedupe(client):
    first = client.get("/api/watchlist", params={"provider": "demo"}).json()["symbols"]
    assert first[0] == "XAUUSD"
    r = client.put("/api/watchlist", params={"provider": "demo"}, json={"symbols": ["EURUSD", "XAUUSD", "EURUSD"]})
    assert r.json()["symbols"] == ["EURUSD", "XAUUSD"]
    assert client.get("/api/watchlist", params={"provider": "demo"}).json()["symbols"] == ["EURUSD", "XAUUSD"]
    assert client.get("/api/watchlist", params={"provider": "binance"}).json()["symbols"][0] == "BTCUSDT"


def test_websocket_stream(client):
    with client.websocket_connect("/ws?token=test-token") as ws:
        ws.send_json({"action": "subscribe", "id": "p1", "provider": "demo", "symbol": "XAUUSD", "timeframe": "M1"})
        seen_live = seen_candle = False
        for _ in range(10):
            msg = ws.receive_json()
            assert msg["id"] == "p1"
            if msg["type"] == "status" and msg["state"] == "live":
                seen_live = True
            if msg["type"] == "candle":
                assert msg["candle"]["close"] > 0
                seen_candle = True
                break
        assert seen_live and seen_candle
        ws.send_json({"action": "unsubscribe", "id": "p1"})
        ws.send_json({"action": "ping"})
        while True:
            m = ws.receive_json()
            if m["type"] == "pong":
                break


def test_websocket_rejects_bad_input_and_token(client):
    with client.websocket_connect("/ws?token=test-token") as ws:
        ws.send_json({"action": "subscribe", "id": "a", "provider": "demo", "symbol": "XAUUSD", "timeframe": "M2"})
        m = ws.receive_json()
        assert m["state"] == "error"
        ws.send_json({"action": "subscribe", "id": "b", "provider": "demo", "symbol": "NOPE", "timeframe": "M1"})
        states = [ws.receive_json()["state"] for _ in range(2)]
        assert states[-1] == "error"
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws?token=bad") as ws:
            ws.receive_json()
