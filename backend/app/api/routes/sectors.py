from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.exceptions import FarmPulseError
from app.models.sector import Sector
from app.models.user import User
from app.schemas.sector import SectorCreate, SectorRead, SectorUpdate
from app.services.sector_service import SectorService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/farms/{farm_id}/sectors", response_model=list[SectorRead])
async def list_sectors(farm_id: UUID, session: Session, user: CurrentUser) -> list[Sector]:
    try:
        return await SectorService(session).list(farm_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post(
    "/farms/{farm_id}/sectors", response_model=SectorRead, status_code=status.HTTP_201_CREATED
)
async def create_sector(
    farm_id: UUID, data: SectorCreate, session: Session, user: CurrentUser
) -> Sector:
    try:
        return await SectorService(session).create(farm_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.patch("/sectors/{sector_id}", response_model=SectorRead)
async def update_sector(
    sector_id: UUID, data: SectorUpdate, session: Session, user: CurrentUser
) -> Sector:
    try:
        return await SectorService(session).update(sector_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.delete("/sectors/{sector_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_sector(sector_id: UUID, session: Session, user: CurrentUser) -> Response:
    try:
        await SectorService(session).delete(sector_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
