from __future__ import annotations

import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, require_system_admin
from app.core.config import get_settings
from app.models.user import User
from app.schemas.sync import SyncEventBatch, SyncReceiveResult, SyncStatusRead
from app.services.sync_service import SyncService

router = APIRouter()


@router.get("/status", response_model=SyncStatusRead)
async def sync_status(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _administrator: Annotated[User, Depends(require_system_admin)],
) -> SyncStatusRead:
    return await SyncService(session).status()


@router.post("/events", response_model=SyncReceiveResult)
async def receive_sync_events(
    batch: SyncEventBatch,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    sync_token: Annotated[str | None, Header(alias="X-FarmPulse-Sync-Token")] = None,
) -> SyncReceiveResult:
    settings = get_settings()
    if (
        settings.DEPLOYMENT_ROLE != "cloud"
        or not settings.CLOUD_SYNC_TOKEN
        or not sync_token
        or not secrets.compare_digest(sync_token, settings.CLOUD_SYNC_TOKEN)
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid sync token")
    return await SyncService(session).receive(batch)
