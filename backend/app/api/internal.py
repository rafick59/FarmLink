"""Service-to-service API (/internal/*): never routed by nginx, never for the screens.

The other farm services (cameras…) call it with INTERNAL_SERVICE_TOKEN.
"""

from __future__ import annotations

import secrets
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session
from app.api.errors import http_error
from app.core.config import get_settings
from app.core.exceptions import FarmPulseError
from app.schemas.sector import InternalSector
from app.services.sector_service import SectorService


def require_service_token(authorization: Annotated[str | None, Header()] = None) -> None:
    expected = get_settings().INTERNAL_SERVICE_TOKEN
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Internal API not configured")
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not secrets.compare_digest(token, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid service token")


router = APIRouter(prefix="/internal", dependencies=[Depends(require_service_token)])
Session = Annotated[AsyncSession, Depends(get_async_session)]


@router.get("/farms/{farm_id}/sectors/{sector_id}", response_model=InternalSector)
async def internal_sector(farm_id: UUID, sector_id: UUID, session: Session) -> InternalSector:
    """404 when the sector does not exist or belongs to another farm."""
    try:
        return await SectorService(session).internal_get(farm_id, sector_id)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/farms/{farm_id}/sectors", response_model=list[InternalSector])
async def internal_sectors(farm_id: UUID, session: Session) -> list[InternalSector]:
    return await SectorService(session).internal_list(farm_id)
