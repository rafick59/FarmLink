from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user, require_system_admin
from app.models.user import User
from app.schemas.farm import FarmRead
from app.schemas.operations import DashboardRead, InfrastructureRead, PermissionRead
from app.services.operations_service import OperationsService

router = APIRouter()


@router.get("/dashboard", response_model=DashboardRead)
async def read_dashboard(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(get_current_user)],
) -> DashboardRead:
    return await OperationsService(session).dashboard(_current_user)


@router.get("/farms", response_model=list[FarmRead])
async def read_farms(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(get_current_user)],
    include_archived: bool = False,
) -> list[FarmRead]:
    return await OperationsService(session).farms(_current_user, include_archived)


@router.get("/infrastructure", response_model=InfrastructureRead)
async def read_infrastructure(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(get_current_user)],
) -> InfrastructureRead:
    return await OperationsService(session).infrastructure(_current_user)


@router.get("/permissions", response_model=PermissionRead)
async def read_permissions(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(require_system_admin)],
) -> PermissionRead:
    return await OperationsService(session).permissions()
