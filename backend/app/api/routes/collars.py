from __future__ import annotations

import secrets
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.config import get_settings
from app.core.exceptions import FarmPulseError
from app.models.user import User
from app.schemas.collar import (
    CollarIngestResult,
    CollarMessageIn,
    FarmCollarRead,
    FarmCollarUpdate,
    HerdCurvesRead,
)
from app.services.collar_service import CollarService

router = APIRouter()
Session = Annotated[AsyncSession, Depends(get_async_session)]


def require_collar_token(
    token: Annotated[str | None, Header(alias="X-Collar-Token")] = None,
) -> None:
    """The collars share one key, set in the server's .env (COLLAR_INGEST_TOKEN)."""
    expected = get_settings().COLLAR_INGEST_TOKEN
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Collar reception is not configured (COLLAR_INGEST_TOKEN)",
        )
    if not token or not secrets.compare_digest(token, expected):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid collar key")


@router.post(
    "/ingestion/collar",
    response_model=CollarIngestResult,
    dependencies=[Depends(require_collar_token)],
)
async def receive_collar_message(
    message: Annotated[CollarMessageIn, Body()], session: Session
) -> CollarIngestResult:
    """What an ESP32 collar sends over WiFi: a 15-minute report or an immediate alert."""
    try:
        return await CollarService(session).ingest(message)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/farms/{farm_id}/herd/collar-curves", response_model=HerdCurvesRead)
async def herd_collar_curves(
    farm_id: UUID,
    session: Session,
    user: Annotated[User, Depends(get_current_user)],
    period: Annotated[Literal["24h", "7d"], Query()] = "24h",
) -> HerdCurvesRead:
    """The dashboard: activity, rest and rumination of every cow of the farm, and the
    collar alerts still open."""
    try:
        return await CollarService(session).herd_curves(farm_id, user, period)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/farms/{farm_id}/collars", response_model=list[FarmCollarRead])
async def farm_collars(
    farm_id: UUID, session: Session, user: Annotated[User, Depends(get_current_user)]
) -> list[FarmCollarRead]:
    """The Infrastructure page: the farm's collars, their cow and whether they report."""
    try:
        return await CollarService(session).farm_collars(farm_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.patch("/farms/{farm_id}/collars/{collar_id}", response_model=FarmCollarRead)
async def switch_collar(
    farm_id: UUID,
    collar_id: UUID,
    data: FarmCollarUpdate,
    session: Session,
    user: Annotated[User, Depends(get_current_user)],
) -> FarmCollarRead:
    """Administrator only: switch a collar on or off (off: its messages are refused)."""
    try:
        return await CollarService(session).set_collar_active(
            farm_id, collar_id, data.is_active, user
        )
    except FarmPulseError as error:
        raise http_error(error) from error
