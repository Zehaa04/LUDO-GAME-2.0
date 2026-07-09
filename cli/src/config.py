import os
from pathlib import Path

BACKEND_URL = os.environ.get("LUDO_BACKEND_URL", "http://localhost:3000")
TOKEN_PATH = Path.home() / ".ludo-token"
SESSION_DIR = Path.home() / ".ludo-sessions"


def get_session_path(player_name: str = None) -> Path:
    SESSION_DIR.mkdir(parents=True, exist_ok=True)
    if player_name:
        safe_name = "".join(c if c.isalnum() else "_" for c in player_name)
        return SESSION_DIR / f"{safe_name}.json"
    return SESSION_DIR / "_default.json"
