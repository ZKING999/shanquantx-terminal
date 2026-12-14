"""Entry point used by Electron (and by `python run_server.py` for manual runs)."""
import os
import sys
import threading

import uvicorn

from app.config import get_settings
from app.main import create_app


def exit_when_parent_dies() -> None:
    """Electron keeps our stdin pipe open. If Electron crashes or is killed, the pipe closes,
    read() returns, and we exit instead of lingering as an orphan process."""
    if sys.stdin is None:
        return

    def wait() -> None:
        try:
            while sys.stdin.buffer.read(4096):
                pass
        except Exception:  # noqa: BLE001 - any failure also means the parent is gone
            pass
        os._exit(0)

    threading.Thread(target=wait, name="parent-watch", daemon=True).start()


if __name__ == "__main__":
    if os.environ.get("SQX_EXIT_WITH_PARENT") == "1":
        exit_when_parent_dies()
    s = get_settings()
    uvicorn.run(create_app(s), host=s.host, port=s.port, log_level=s.log_level)
