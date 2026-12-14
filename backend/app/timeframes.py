from __future__ import annotations

# Timeframe id -> seconds. Ids follow the MetaTrader naming users already know.
TIMEFRAMES: dict[str, int] = {
    "M1": 60,
    "M5": 300,
    "M15": 900,
    "M30": 1800,
    "H1": 3600,
    "H4": 14400,
    "D1": 86400,
    "W1": 604800,
}

BINANCE_INTERVALS: dict[str, str] = {
    "M1": "1m",
    "M5": "5m",
    "M15": "15m",
    "M30": "30m",
    "H1": "1h",
    "H4": "4h",
    "D1": "1d",
    "W1": "1w",
}


def seconds(tf: str) -> int:
    try:
        return TIMEFRAMES[tf]
    except KeyError as exc:
        raise ValueError(f"Unknown timeframe '{tf}'. Valid: {', '.join(TIMEFRAMES)}") from exc
