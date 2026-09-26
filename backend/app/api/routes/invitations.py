from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    FarmAccess,
    get_async_session,
    get_current_user,
    get_optional_user,
    require_role,
)
from app.api.errors import http_error
from app.core.exceptions import FarmPulseError
from app.core.permissions import FARM_ADMINS
from app.models.user import User
from app.schemas.invitation import (
    InvitationAccept,
    InvitationAccepted,
    InvitationCreate,
    InvitationCreated,
    InvitationPreview,
    MyFarmRead,
)
from app.services.invitation_service import InvitationService

router = APIRouter()


@router.post(
    "/farms/{farm_id}/invitations",
    response_model=InvitationCreated,
    status_code=status.HTTP_201_CREATED,
)
async def create_invitation(
    farm_id: UUID,
    data: InvitationCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(require_role(*FARM_ADMINS))],
) -> InvitationCreated:
    try:
        return await InvitationService(session).create(farm_id, data, access.user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/invitations/{code}", response_model=InvitationPreview)
async def preview_invitation(
    code: str,
    session: Annotated[AsyncSession, Depends(get_async_session)],
) -> InvitationPreview:
    try:
        return await InvitationService(session).preview(code)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/invitations/{code}/accept", response_model=InvitationAccepted)
async def accept_invitation(
    code: str,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User | None, Depends(get_optional_user)],
    data: InvitationAccept | None = None,
) -> InvitationAccepted:
    try:
        return await InvitationService(session).accept(
            code, data or InvitationAccept(), current_user
        )
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/me/farms", response_model=list[MyFarmRead])
async def my_farms(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[MyFarmRead]:
    return await InvitationService(session).my_farms(current_user)
