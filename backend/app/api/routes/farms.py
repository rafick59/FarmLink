from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    FarmAccess,
    get_async_session,
    get_current_user,
    require_role,
    require_system_admin,
)
from app.api.errors import http_error
from app.core.exceptions import (
    Conflict,
    FarmPulseError,
    PermissionDenied,
    ResourceNotFound,
    SpatialRuleViolation,
)
from app.core.permissions import FARM_ADMINS, FARM_MANAGER
from app.models.user import User
from app.schemas.farm import (
    FarmCreate,
    FarmEmployeeCreate,
    FarmFeatureCollectionRead,
    FarmLayoutUpdate,
    FarmMemberAssign,
    FarmMemberPasswordUpdate,
    FarmMemberRead,
    FarmMemberStatus,
    FarmMemberUpdate,
    FarmRead,
    FarmTopologyRead,
    FarmUpdate,
    FarmZoneCreate,
    FarmZoneRead,
    PolygonGeometry,
)
from app.services.farm_layout_service import FarmLayoutService
from app.services.farm_service import FarmService

router = APIRouter()

# Role checks on farm routes (the services keep their own, finer checks).
any_member = require_role()
team_managers = require_role(*FARM_ADMINS, FARM_MANAGER)


@router.get("", response_model=list[FarmRead])
async def list_farms(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(get_current_user)],
    include_archived: bool = False,
) -> list[FarmRead]:
    return await FarmService(session).list_farms(_current_user, include_archived)


@router.post("", response_model=FarmTopologyRead, status_code=status.HTTP_201_CREATED)
async def create_farm(
    data: FarmCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(require_system_admin)],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).create_farm(data, administrator)
    except SpatialRuleViolation as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)
        ) from error


@router.get("/geojson", response_model=FarmFeatureCollectionRead)
async def farm_feature_collection(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(get_current_user)],
) -> FarmFeatureCollectionRead:
    return await FarmService(session).farm_feature_collection(_current_user)


@router.get("/{farm_id}", response_model=FarmTopologyRead)
async def get_farm(
    farm_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(any_member)],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).get_farm(farm_id, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error


@router.get("/{farm_id}/map", response_model=FarmTopologyRead)
async def get_farm_map(
    farm_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(any_member)],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).get_farm(farm_id, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error


@router.patch("/{farm_id}", response_model=FarmTopologyRead)
async def update_farm(
    farm_id: UUID,
    data: FarmUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(require_role(*FARM_ADMINS))],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).update_farm(farm_id, data, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error


@router.put("/{farm_id}/layout", response_model=FarmTopologyRead)
async def update_farm_layout(
    farm_id: UUID,
    data: FarmLayoutUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(require_system_admin)],
) -> FarmTopologyRead:
    """The full edit (platform administrator): details, outline, zones and LoRa gateways, saved
    together or not at all. 409: a zone or gateway with history, a zone used by a camera, an
    identifier already taken; 422: an outline or a zone the map rules refuse."""
    try:
        return await FarmLayoutService(session).update(farm_id, data, administrator)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.put("/{farm_id}/boundary", response_model=FarmTopologyRead)
async def update_farm_boundary(
    farm_id: UUID,
    boundary: PolygonGeometry,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(require_system_admin)],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).update_farm_boundary(farm_id, boundary, administrator)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except SpatialRuleViolation as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)
        ) from error


@router.get("/{farm_id}/zones", response_model=list[FarmZoneRead])
async def list_zones(
    farm_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(any_member)],
) -> list[FarmZoneRead]:
    try:
        return await FarmService(session).list_zones(farm_id, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error


@router.post("/{farm_id}/zones", response_model=FarmZoneRead, status_code=status.HTTP_201_CREATED)
async def create_zone(
    farm_id: UUID,
    data: FarmZoneCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> FarmZoneRead:
    try:
        return await FarmService(session).create_zone(farm_id, data, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except SpatialRuleViolation as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)
        ) from error


@router.get("/{farm_id}/members", response_model=list[FarmMemberRead])
async def list_farm_members(
    farm_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> list[FarmMemberRead]:
    try:
        return await FarmService(session).list_members(farm_id, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error


@router.put("/{farm_id}/members", response_model=FarmMemberRead)
async def assign_farm_member(
    farm_id: UUID,
    data: FarmMemberAssign,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> FarmMemberRead:
    try:
        return await FarmService(session).assign_member(farm_id, data, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except Conflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except SpatialRuleViolation as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.post(
    "/{farm_id}/employees", response_model=FarmMemberRead, status_code=status.HTTP_201_CREATED
)
async def create_farm_employee(
    farm_id: UUID,
    data: FarmEmployeeCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> FarmMemberRead:
    try:
        return await FarmService(session).create_employee(farm_id, data, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except Conflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except SpatialRuleViolation as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.patch("/{farm_id}/members/{user_id}", response_model=FarmMemberRead)
async def update_farm_member(
    farm_id: UUID,
    user_id: UUID,
    data: FarmMemberUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> FarmMemberRead:
    try:
        return await FarmService(session).update_member(farm_id, user_id, data, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except Conflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except SpatialRuleViolation as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.patch("/{farm_id}/members/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_farm_member_password(
    farm_id: UUID,
    user_id: UUID,
    data: FarmMemberPasswordUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> None:
    try:
        await FarmService(session).change_member_password(farm_id, user_id, data, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except Conflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.delete("/{farm_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_farm_member(
    farm_id: UUID,
    user_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> None:
    try:
        await FarmService(session).remove_member(farm_id, user_id, access.user)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except Conflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.patch("/{farm_id}/members/{user_id}/status", response_model=FarmMemberRead)
async def set_farm_member_status(
    farm_id: UUID,
    user_id: UUID,
    data: FarmMemberStatus,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(team_managers)],
) -> FarmMemberRead:
    try:
        return await FarmService(session).set_member_active(
            farm_id, user_id, data.active, access.user
        )
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except PermissionDenied as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except Conflict as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.post("/{farm_id}/archive", response_model=FarmTopologyRead)
async def archive_farm(
    farm_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(require_system_admin)],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).set_archived(farm_id, True, administrator)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error


@router.post("/{farm_id}/restore", response_model=FarmTopologyRead)
async def restore_farm(
    farm_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(require_system_admin)],
) -> FarmTopologyRead:
    try:
        return await FarmService(session).set_archived(farm_id, False, administrator)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
