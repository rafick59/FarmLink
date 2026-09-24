from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, require_system_admin
from app.core.exceptions import SpatialRuleViolation
from app.models.user import User
from app.schemas.telemetry import IoTIngestResult, IoTMessage
from app.services.telemetry_service import TelemetryService

router = APIRouter()


@router.post("/messages", response_model=IoTIngestResult, status_code=status.HTTP_201_CREATED)
async def ingest_message(
    data: IoTMessage,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _administrator: Annotated[User, Depends(require_system_admin)],
) -> IoTIngestResult:
    try:
        return await TelemetryService(session).ingest(data)
    except SpatialRuleViolation as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)
        ) from error
