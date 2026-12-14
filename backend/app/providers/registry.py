from __future__ import annotations

from ..config import Settings
from .base import MarketDataProvider
from .binance import BinanceProvider
from .demo import DemoProvider


class ProviderRegistry:
    def __init__(self, providers: list[MarketDataProvider]) -> None:
        self._providers = {p.id: p for p in providers}

    def get(self, provider_id: str) -> MarketDataProvider:
        try:
            return self._providers[provider_id]
        except KeyError:
            raise KeyError(provider_id) from None

    def all(self) -> list[MarketDataProvider]:
        return list(self._providers.values())

    async def aclose(self) -> None:
        for p in self._providers.values():
            await p.aclose()


def build_registry(settings: Settings) -> ProviderRegistry:
    return ProviderRegistry(
        [
            DemoProvider(tick_seconds=settings.demo_tick_seconds),
            BinanceProvider(settings.binance_rest_urls, settings.binance_ws_urls),
        ]
    )
