from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user, require_system_admin
from app.core.exceptions import ResourceNotFound
from app.models.user import User
from app.schemas.site import FarmSiteRead, FarmSiteUpdate
from app.services.site_service import SiteService

router = APIRouter()


@router.get("", response_model=FarmSiteRead)
async def read_site(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    _current_user: Annotated[User, Depends(get_current_user)],
) -> FarmSiteRead:
    return await SiteService(session).status()


@router.put("", response_model=FarmSiteRead)
async def configure_site(
    data: FarmSiteUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    administrator: Annotated[User, Depends(require_system_admin)],
) -> FarmSiteRead:
    try:
        return await SiteService(session).configure(data, administrator)
    except ResourceNotFound as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
