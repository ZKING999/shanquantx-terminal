"""Runtime settings. Every value can be overridden with an SQX_* environment variable."""
from __future__ import annotations

import os
import sys
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

VERSION = "0.1.0"


def default_data_dir() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))
        return base / "SHANQUANTX Terminal"
    return Path.home() / ".shanquantx-terminal"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SQX_", extra="ignore")

    host: str = "127.0.0.1"
    port: int = 8765
    log_level: str = "info"

    # Empty token = auth disabled (plain browser development only).
    # Electron always generates a random token per launch.
    api_token: str = ""

    data_dir: Path = Field(default_factory=default_data_dir)
    # Empty -> sqlite file inside data_dir. Any SQLAlchemy URL works, e.g.
    # postgresql+psycopg://user:pass@localhost/sqx  (PostgreSQL-ready).
    database_url: str = ""

    default_provider: str = "demo"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "null",  # Electron loading the built app from file://
    ]

    # Binance public market data (no API key). Tried in order.
    binance_rest_urls: list[str] = [
        "https://data-api.binance.vision",
        "https://api.binance.com",
    ]
    binance_ws_urls: list[str] = [
        "wss://data-stream.binance.vision",
        "wss://stream.binance.com:9443",
    ]

    demo_tick_seconds: float = 0.5

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        self.data_dir.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{(self.data_dir / 'sqx.db').as_posix()}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
