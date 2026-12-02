"""
All settings in one place.

Values can be overridden in a `.env` file next to this project (see .env.example).
Paths use pathlib everywhere, so Windows backslashes and forward slashes both work.
"""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent      # web-dashboard/
PROJECT_ROOT = BASE_DIR.parent                         # usually D:/results


def _load_dotenv() -> None:
    """Tiny .env reader so we do not need an extra dependency."""
    env_file = BASE_DIR / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()


def _default_results_dir() -> Path:
    """Default to ./results, but fall back to the folder that holds the data."""
    local = BASE_DIR / "results"
    if (local / "comparison_table.csv").exists():
        return local
    if (PROJECT_ROOT / "comparison_table.csv").exists():
        return PROJECT_ROOT
    return local


RESULTS_DIR = Path(os.getenv("RESULTS_DIR") or _default_results_dir()).resolve()
WEIGHTS_DIR = Path(os.getenv("WEIGHTS_DIR") or (RESULTS_DIR / "weights")).resolve()

# Optional: original dataset test/ folder (one sub-folder per class).
TEST_DIR = Path(os.getenv("TEST_DIR")).resolve() if os.getenv("TEST_DIR") else None

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
ASSET_EXTENSIONS = (".png", ".jpg", ".jpeg")
IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png")

HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8000"))
