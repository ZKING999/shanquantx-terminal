import asyncio
import json

import httpx
import pytest

from app.providers.base import ProviderError, SymbolNotFound
from app.providers.binance import (
    BinanceProvider,
    digits_from_tick_size,
    parse_kline_event,
    parse_kline_row,
)


def run(coro):
    return asyncio.run(coro)


def row(t_ms, o=1.0, h=2.0, l=0.5, c=1.5, v=10.0):
    return [t_ms, str(o), str(h), str(l), str(c), str(v), t_ms + 59999, "0", 1, "0", "0", "0"]


def make(handler, ws_connect=None):
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return BinanceProvider(["https://a.test", "https://b.test"], ["wss://a.test", "wss://b.test"], client, ws_connect)


def test_parsers():
    c = parse_kline_row(row(1_700_000_000_000, 1, 2, 0.5, 1.5, 9))
    assert (c.time, c.open, c.high, c.low, c.close, c.volume) == (1_700_000_000, 1, 2, 0.5, 1.5, 9)
    ev = {"e": "kline", "k": {"t": 1_700_000_060_000, "o": "1", "h": "3", "l": "1", "c": "2", "v": "5"}}
    assert parse_kline_event(json.dumps(ev)).high == 3
    assert parse_kline_event(json.dumps({"stream": "x", "data": ev})).time == 1_700_000_060
    assert parse_kline_event(json.dumps({"result": None, "id": 1})) is None
    assert digits_from_tick_size("0.01000000") == 2
    assert digits_from_tick_size("1.00000000") == 0
    assert digits_from_tick_size("0.00001000") == 5


def test_candles_request_and_order():
    seen = []

    def handler(req: httpx.Request):
        seen.append(dict(req.url.params))
        return httpx.Response(200, json=[row(1_700_000_000_000 + i * 60_000) for i in range(3)])

    out = run(make(handler).candles("BTCUSDT", "M1", 3, None))
    assert [c.time for c in out] == [1_700_000_000, 1_700_000_060, 1_700_000_120]
    assert seen[0] == {"symbol": "BTCUSDT", "interval": "1m", "limit": "3"}


def test_candles_before_and_pagination_over_1000():
    calls = []

    def handler(req: httpx.Request):
        p = dict(req.url.params)
        calls.append(p)
        n = int(p["limit"])
        end = int(p["endTime"]) if "endTime" in p else 2_000_000_000_000
        rows = [row(end - 60_000 * (n - i)) for i in range(n)]
        return httpx.Response(200, json=rows)

    out = run(make(handler).candles("ETHUSDT", "M1", 1500, 1_700_000_000))
    assert len(out) == 1500 and len(calls) == 2
    assert calls[0]["limit"] == "1000" and calls[0]["endTime"] == str(1_700_000_000 * 1000 - 1)
    assert calls[1]["limit"] == "500"
    assert [c.time for c in out] == sorted(c.time for c in out)
    assert len({c.time for c in out}) == 1500


def test_endpoint_fallback_and_failure_messages():
    def handler(req: httpx.Request):
        if req.url.host == "a.test":
            return httpx.Response(451, text="restricted")
        return httpx.Response(200, json=[row(1_700_000_000_000)])

    assert len(run(make(handler).candles("BTCUSDT", "M1", 1, None))) == 1

    with pytest.raises(ProviderError, match="429"):
        run(make(lambda r: httpx.Response(429)).candles("BTCUSDT", "M1", 1, None))

    def boom(req):
        raise httpx.ConnectError("no network")

    with pytest.raises(ProviderError, match="ConnectError"):
        run(make(boom).candles("BTCUSDT", "M1", 1, None))


def test_symbol_whitelist():
    p = make(lambda r: httpx.Response(200, json=[]))
    with pytest.raises(SymbolNotFound):
        run(p.candles("DOGEBTC", "M1", 1, None))


def test_quotes_and_digits_from_exchange_info():
    def handler(req: httpx.Request):
        if req.url.path.endswith("/exchangeInfo"):
            return httpx.Response(
                200, json={"symbols": [{"symbol": "XRPUSDT", "filters": [{"filterType": "PRICE_FILTER", "tickSize": "0.00010000"}]}]}
            )
        assert json.loads(req.url.params["symbols"]) == ["BTCUSDT", "XRPUSDT"]
        return httpx.Response(
            200,
            json=[
                {"symbol": s, "bidPrice": "9.9", "askPrice": "10.1", "lastPrice": "10", "priceChangePercent": "-1.5",
                 "highPrice": "11", "lowPrice": "9", "closeTime": 1_700_000_000_999}
                for s in ("BTCUSDT", "XRPUSDT")
            ],
        )

    p = make(handler)
    q = run(p.quotes(["BTCUSDT", "XRPUSDT"]))
    assert q[0].change_pct == -1.5 and q[0].time == 1_700_000_000
    xrp = next(s for s in run(p.symbols()) if s.symbol == "XRPUSDT")
    assert xrp.digits == 4


class FakeWS:
    def __init__(self, url, messages=None, fail=False):
        self.url, self.messages, self.fail = url, messages or [], fail

    async def __aenter__(self):
        if self.fail:
            raise OSError("connect failed")
        return self

    async def __aexit__(self, *a):
        return False

    def __aiter__(self):
        async def gen():
            for m in self.messages:
                yield m

        return gen()


def test_stream_uses_fallback_and_parses():
    urls = []
    ev = json.dumps({"e": "kline", "k": {"t": 1_700_000_000_000, "o": "1", "h": "2", "l": "1", "c": "2", "v": "3"}})

    def connect(url, **kw):
        urls.append(url)
        return FakeWS(url, fail=url.startswith("wss://a.test"), messages=[ev, json.dumps({"result": None})])

    async def collect():
        return [c async for c in make(lambda r: httpx.Response(200, json=[]), connect).stream("BTCUSDT", "M5")]

    out = run(collect())
    assert [c.close for c in out] == [2.0]
    assert urls == ["wss://a.test/ws/btcusdt@kline_5m", "wss://b.test/ws/btcusdt@kline_5m"]


def test_stream_raises_when_all_endpoints_fail():
    async def collect():
        p = make(lambda r: httpx.Response(200, json=[]), lambda url, **kw: FakeWS(url, fail=True))
        return [c async for c in p.stream("BTCUSDT", "M1")]

    with pytest.raises(ProviderError, match="stream unavailable"):
        run(collect())
