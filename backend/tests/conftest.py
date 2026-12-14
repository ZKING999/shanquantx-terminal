import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

TOKEN = "test-token"


@pytest.fixture
def client(tmp_path):
    settings = Settings(data_dir=tmp_path, api_token=TOKEN, demo_tick_seconds=0.02)
    with TestClient(create_app(settings)) as c:
        c.headers.update({"X-SQX-Token": TOKEN})
        yield c
