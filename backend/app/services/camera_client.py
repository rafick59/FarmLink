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


async def lines_using_zone(zone_id: UUID) -> list[dict[str, str]]:
    """The camera drawings that use this zone: crossing lines going from or to it, places
    drawn in it, and the cameras watching it ([{camera, name}]). Unreachable service →
    ServiceUnavailable: a zone is never deleted without knowing, or a drawing would point to
    a vanished zone."""
    settings = get_settings()
    if not settings.CAMERA_SERVICE_URL or not settings.INTERNAL_SERVICE_TOKEN:
        raise ServiceUnavailable("Camera service not configured")
    url = f"{settings.CAMERA_SERVICE_URL.rstrip('/')}/internal/zones/{zone_id}/lines"
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.get(
                url, headers={"Authorization": f"Bearer {settings.INTERNAL_SERVICE_TOKEN}"}
            )
            response.raise_for_status()
            body = response.json()
            return [
                {"camera": str(item["camera_name"]), "name": str(item["line_name"])}
                for item in body["lines"]
            ] + [
                {"camera": str(item["camera_name"]), "name": str(item["place_name"])}
                for item in body.get("places", [])
            ] + [
                {"camera": str(item["camera_name"]), "name": "watched zone"}
                for item in body.get("cameras", [])
            ]
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
        logger.warning("Camera service unreachable for a zone's drawings: %s", type(error).__name__)
        raise ServiceUnavailable("Camera service unreachable") from error
