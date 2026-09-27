"""FarmLink asking the camera service (farmlink-camera-service), service to service."""

from __future__ import annotations

import logging
from uuid import UUID

import httpx

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailable

logger = logging.getLogger(__name__)
TIMEOUT_SECONDS = 5


async def cameras_in_sector(sector_id: UUID) -> int:
    """How many cameras the sector holds. Unreachable service → ServiceUnavailable:
    a sector is never deleted without knowing (the owner's choice)."""
    settings = get_settings()
    if not settings.CAMERA_SERVICE_URL or not settings.INTERNAL_SERVICE_TOKEN:
        raise ServiceUnavailable("Camera service not configured")
    url = f"{settings.CAMERA_SERVICE_URL.rstrip('/')}/internal/sectors/{sector_id}/cameras/count"
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.get(
                url, headers={"Authorization": f"Bearer {settings.INTERNAL_SERVICE_TOKEN}"}
            )
            response.raise_for_status()
            return int(response.json()["count"])
    except (httpx.HTTPError, KeyError, ValueError) as error:
        logger.warning("Camera service unreachable for a sector count: %s", type(error).__name__)
        raise ServiceUnavailable("Camera service unreachable") from error
