"""Demo provider: simulated, deterministic price data. NOT real market data.

Why it exists: lets every chart feature (timeframes, replay, live updates) be tested
offline and on weekends. The UI labels it "SIMULATED" everywhere.

Design: each symbol is ONE continuous function of time, price(t) = base * exp(sum of
sinusoids + small hash noise). Every timeframe samples that same function, so:
  * H1/M15/M1 candles always agree on open/close at the same timestamps,
  * history and the live (forming) candle join without gaps,
  * the same request always returns the same candles.
"""
from __future__ import annotations

import asyncio
import hashlib
import math
import time
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass

from ..timeframes import seconds
from .base import Candle, MarketDataProvider, Quote, SymbolInfo, SymbolNotFound

TWO_PI = 2 * math.pi
N_COMPONENTS = 41  # periods 30 s .. ~363 days, two per octave
N_SUB = 6  # samples per bar used to find high/low
HISTORY_START = 1_514_764_800  # 2018-01-01 UTC
WEEK_OFFSET = 345_600  # weekly bars open Monday 00:00 UTC (epoch was a Thursday)


@dataclass(frozen=True, slots=True)
class _Spec:
    symbol: str
    description: str
    category: str
    digits: int
    base: float
    daily_vol: float
    spread: float


SPECS: tuple[_Spec, ...] = (
    _Spec("XAUUSD", "Gold vs US Dollar (simulated)", "Metals", 2, 2350.0, 0.010, 0.25),
    _Spec("EURUSD", "Euro vs US Dollar (simulated)", "Forex", 5, 1.0850, 0.005, 0.00012),
    _Spec("GBPUSD", "British Pound vs US Dollar (simulated)", "Forex", 5, 1.2700, 0.006, 0.00015),
    _Spec("USDJPY", "US Dollar vs Japanese Yen (simulated)", "Forex", 3, 151.50, 0.006, 0.015),
    _Spec("AUDUSD", "Australian Dollar vs US Dollar (simulated)", "Forex", 5, 0.6600, 0.006, 0.00014),
    _Spec("US30", "Dow Jones 30 index (simulated)", "Indices", 2, 39000.0, 0.008, 2.0),
    _Spec("NAS100", "Nasdaq 100 index (simulated)", "Indices", 2, 18000.0, 0.012, 1.5),
    _Spec("BTCUSD", "Bitcoin vs US Dollar (simulated)", "Crypto", 2, 65000.0, 0.030, 25.0),
)


def _hash01(seed: int, n: int) -> float:
    x = (seed * 0x9E3779B1 + n * 0x85EBCA6B) & 0xFFFFFFFF
    x ^= x >> 15
    x = (x * 0x2C1B3C6D) & 0xFFFFFFFF
    x ^= x >> 12
    x = (x * 0x297A2D39) & 0xFFFFFFFF
    x ^= x >> 15
    return x / 4294967296.0


def _align(t: int, step: int) -> int:
    off = WEEK_OFFSET if step == 604_800 else 0
    return ((t - off) // step) * step + off


class _Model:
    def __init__(self, spec: _Spec) -> None:
        self.spec = spec
        self.seed = int.from_bytes(hashlib.sha256(spec.symbol.encode()).digest()[:4], "big")
        sigma = spec.daily_vol / math.sqrt(86400)  # vol per sqrt(second)
        self.comps = []
        for k in range(N_COMPONENTS):
            period = 30.0 * 2 ** (k / 2)
            amp = 0.17 * sigma * math.sqrt(period)
            self.comps.append((TWO_PI / period, amp, _hash01(self.seed, 1000 + k) * TWO_PI))
        self.jitter = sigma * math.sqrt(10) * 0.8
        self.tick_jitter = sigma * math.sqrt(0.5) * 0.8

    def level(self, t: float) -> float:
        x = 0.0
        for w, a, ph in self.comps:
            x += a * math.sin(w * t + ph)
        x += (_hash01(self.seed, int(t // 10)) - 0.5) * 2 * self.jitter
        return self.spec.base * math.exp(x)

    def live_level(self, now: float) -> float:
        """Price right now: the smooth model plus half-second tick noise."""
        noise = (_hash01(self.seed ^ 0x5BD1E995, int(now * 2)) - 0.5) * 2 * self.tick_jitter
        return self.level(now) * math.exp(noise)

    def volume(self, idx_time: int, step: int, rng_rel: float) -> float:
        u = _hash01(self.seed ^ 0xC2B2AE35, idx_time // 60)
        return float(round((60 + 140 * u) * math.sqrt(step / 60) * min(3.0, 0.5 + rng_rel)))


class DemoProvider(MarketDataProvider):
    id = "demo"
    name = "Demo (simulated data)"
    description = "Offline simulated prices for testing charts, replay and live updates. Not real market data."
    is_simulated = True

    def __init__(self, tick_seconds: float = 0.5, clock: Callable[[], float] = time.time) -> None:
        self.tick_seconds = tick_seconds
        self._clock = clock
        self._models = {s.symbol: _Model(s) for s in SPECS}

    def _model(self, symbol: str) -> _Model:
        try:
            return self._models[symbol]
        except KeyError:
            raise SymbolNotFound(f"Unknown symbol '{symbol}' for provider 'demo'") from None

    async def symbols(self) -> list[SymbolInfo]:
        return [SymbolInfo(s.symbol, s.description, s.category, s.digits) for s in SPECS]

    # ---- candle construction -------------------------------------------------
    @staticmethod
    def _rel_range(model: _Model, hi: float, lo: float, o: float, step: int) -> float:
        expected = model.spec.daily_vol * math.sqrt(step / 86400) * o
        return (hi - lo) / expected if expected else 0.0

    def _closed_bars(self, model: _Model, first_open: int, count: int, step: int) -> list[Candle]:
        sub = step // N_SUB
        d = model.spec.digits
        pts = [model.level(first_open + k * sub) for k in range(count * N_SUB + 1)]
        out: list[Candle] = []
        for i in range(count):
            seg = pts[i * N_SUB : (i + 1) * N_SUB + 1]
            o, c, hi, lo = seg[0], seg[-1], max(seg), min(seg)
            t = first_open + i * step
            vol = model.volume(t, step, self._rel_range(model, hi, lo, o, step))
            out.append(Candle(t, round(o, d), round(hi, d), round(lo, d), round(c, d), vol))
        return out

    def _forming_bar(self, model: _Model, step: int, now: float) -> Candle:
        t0 = _align(int(now), step)
        sub = step // N_SUB
        d = model.spec.digits
        samples = [model.level(t0 + k * sub) for k in range(N_SUB + 1) if t0 + k * sub <= now]
        last = model.live_level(now)
        samples.append(last)
        o, hi, lo = samples[0], max(samples), min(samples)
        vol = model.volume(t0, step, self._rel_range(model, hi, lo, o, step)) * ((now - t0) / step)
        return Candle(t0, round(o, d), round(hi, d), round(lo, d), round(last, d), float(round(vol)))

    async def candles(self, symbol: str, timeframe: str, limit: int, before: int | None) -> list[Candle]:
        model = self._model(symbol)
        step = seconds(timeframe)
        now = self._clock()
        last_open = _align(int(now), step) - step  # newest closed bar
        if before is not None:
            last_open = min(last_open, _align(before - 1, step))
        first_open = max(last_open - (limit - 1) * step, _align(HISTORY_START, step) + step)
        bars: list[Candle] = []
        if last_open >= first_open:
            bars = self._closed_bars(model, first_open, (last_open - first_open) // step + 1, step)
        if before is None:
            bars.append(self._forming_bar(model, step, now))
        return bars

    # ---- quotes and streaming ---------------------------------------------------
    async def quotes(self, symbols: list[str]) -> list[Quote]:
        now = self._clock()
        out = []
        for sym in symbols:
            m = self._model(sym)
            d = m.spec.digits
            last = m.live_level(now)
            ref = m.level(now - 86400)
            window = [m.level(now - 86400 + k * 300) for k in range(0, 289)]
            out.append(
                Quote(
                    symbol=sym,
                    bid=round(last - m.spec.spread / 2, d),
                    ask=round(last + m.spec.spread / 2, d),
                    last=round(last, d),
                    change_pct=round((last / ref - 1) * 100, 3),
                    high=round(max(window + [last]), d),
                    low=round(min(window + [last]), d),
                    time=int(now),
                )
            )
        return out

    async def stream(self, symbol: str, timeframe: str) -> AsyncIterator[Candle]:
        model = self._model(symbol)
        step = seconds(timeframe)
        while True:
            yield self._forming_bar(model, step, self._clock())
            await asyncio.sleep(self.tick_seconds)
