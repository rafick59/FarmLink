from __future__ import annotations

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

FARM_TIMEZONE = "Africa/Tunis"


def farm_today() -> date:
    """Today's date on the farm (Africa/Tunis), whatever the server's time zone."""
    try:
        return datetime.now(ZoneInfo(FARM_TIMEZONE)).date()
    except ZoneInfoNotFoundError:
        return datetime.now(UTC).date()
