import asyncio
from datetime import datetime, timezone

import pytest

from app.providers.base import SymbolNotFound
from app.providers.demo import DemoProvider
from app.timeframes import TIMEFRAMES

NOW = 1_790_000_123.0  # fixed clock -> reproducible


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def p():
    return DemoProvider(clock=lambda: NOW)


@pytest.mark.parametrize("tf", list(TIMEFRAMES))
def test_structure_per_timeframe(p, tf):
    step = TIMEFRAMES[tf]
    bars = run(p.candles("XAUUSD", tf, 300, None))
    assert len(bars) == 301  # 300 closed + the forming bar
    times = [b.time for b in bars]
    assert times == sorted(set(times))
    assert all(b - a == step for a, b in zip(times, times[1:]))
    for b in bars:
        assert b.high >= max(b.open, b.close) and b.low <= min(b.open, b.close)
        assert b.volume >= 0
    # chain continuity: next open == previous close (within one price tick)
    tick = 10 ** -2
    assert all(abs(b.open - a.close) <= tick for a, b in zip(bars, bars[1:]))


def test_is_deterministic(p):
    a = run(p.candles("EURUSD", "M15", 200, None))
    b = run(DemoProvider(clock=lambda: NOW).candles("EURUSD", "M15", 200, None))
    assert a[:-1] == b[:-1]


def test_pagination_is_contiguous(p):
    page1 = run(p.candles("XAUUSD", "H1", 100, None))
    page2 = run(p.candles("XAUUSD", "H1", 100, page1[0].time))
    assert len(page2) == 100
    assert page2[-1].time == page1[0].time - 3600
    assert page2[-1].close == page1[0].open or abs(page2[-1].close - page1[0].open) <= 0.01
    assert {b.time for b in page1}.isdisjoint({b.time for b in page2})
    assert all(b.time < page1[0].time for b in page2)


def test_timeframes_agree_on_prices(p):
    m1 = run(p.candles("XAUUSD", "M1", 1000, None))
    h1 = run(p.candles("XAUUSD", "H1", 12, None))
    by_time = {b.time: b for b in m1}
    checked = 0
    for h in h1[:-1]:
        first, last = by_time.get(h.time), by_time.get(h.time + 3540)
        if first and last:
            assert abs(first.open - h.open) <= 0.01
            assert abs(last.close - h.close) <= 0.01
            checked += 1
    assert checked >= 3


def test_forming_bar_joins_history(p):
    bars = run(p.candles("GBPUSD", "M5", 50, None))
    forming, last_closed = bars[-1], bars[-2]
    assert forming.time == (int(NOW) // 300) * 300
    assert abs(forming.open - last_closed.close) <= 1e-5


def test_weekly_bars_open_on_monday(p):
    for b in run(p.candles("XAUUSD", "W1", 20, None)):
        assert datetime.fromtimestamp(b.time, timezone.utc).weekday() == 0


def test_history_has_a_floor(p):
    assert run(p.candles("XAUUSD", "D1", 100, 1_514_764_800 + 86400)) == []


def test_errors(p):
    with pytest.raises(SymbolNotFound):
        run(p.candles("NOPE", "M1", 10, None))
    with pytest.raises(ValueError):
        run(p.candles("XAUUSD", "M2", 10, None))


def test_quotes_and_stream(p):
    q = run(p.quotes(["XAUUSD", "EURUSD"]))
    assert {x.symbol for x in q} == {"XAUUSD", "EURUSD"}
    for x in q:
        assert x.bid < x.last < x.ask and x.low <= x.last <= x.high

    async def first_two():
        got = []
        async for c in DemoProvider(tick_seconds=0.01).stream("XAUUSD", "M1"):
            got.append(c)
            if len(got) == 2:
                return got

    a, b = asyncio.run(first_two())
    assert a.time == b.time or b.time > a.time
