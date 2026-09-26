from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.models.user import User
from app.schemas.farm import FarmZoneRead, FarmZoneUpdate
from app.services.farm_service import FarmService

router = APIRouter()


@router.get("", response_model=list[FarmZoneRead])
async def list_zones(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[FarmZoneRead]:
    service = FarmService(session)
    zones: list[FarmZoneRead] = []
    for farm in await service.list_farms(current_user):
        zones.extend(await service.list_zones(farm.id, current_user))
    return zones


@router.get("/{zone_id}", response_model=FarmZoneRead)
async def get_zone(
    zone_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> FarmZoneRead:
    try:
        return await FarmService(session).get_zone(zone_id, current_user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error


@router.patch("/{zone_id}", response_model=FarmZoneRead)
async def update_zone(
    zone_id: UUID,
    data: FarmZoneUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(get_current_user)],
) -> FarmZoneRead:
    try:
        return await FarmService(session).update_zone(zone_id, data, administrator)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except SpatialRuleViolation as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)
        ) from error


@router.delete("/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_zone(
    zone_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(get_current_user)],
) -> Response:
    try:
        await FarmService(session).delete_zone(zone_id, administrator)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
