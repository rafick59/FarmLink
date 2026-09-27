from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

# Keep unit tests independent from a developer's local .env file.
os.environ["APP_ENV"] = "test"
os.environ["DEBUG"] = "false"
os.environ["SECRET_KEY"] = "test-only-signing-key"
# A fresh RS256 pair for the test run (the developer's keys are never used).
from app.core.jwt_keys import generate_pair, pem_for_env  # noqa: E402

_private, _public = generate_pair()
os.environ["JWT_PRIVATE_KEY"] = pem_for_env(_private)
os.environ["JWT_PUBLIC_KEY"] = pem_for_env(_public)
# No real Web Push from the tests, even when the developer configured it.
os.environ["VAPID_PUBLIC_KEY"] = ""
os.environ["VAPID_PRIVATE_KEY"] = ""
