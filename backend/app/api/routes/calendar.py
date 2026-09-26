from __future__ import annotations

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import FarmAccess, get_async_session, require_role
from app.api.errors import http_error
from app.core.exceptions import FarmPulseError
from app.schemas.calendar import CalendarRead
from app.services.calendar_service import CalendarService

router = APIRouter()


@router.get("/farms/{farm_id}/calendar", response_model=CalendarRead)
async def farm_calendar(
    farm_id: UUID,
    start: date,
    end: date,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    access: Annotated[FarmAccess, Depends(require_role())],
    actor_id: UUID | None = None,
    role: str | None = None,
    types: Annotated[list[str] | None, Query()] = None,
    kind: Literal["done", "todo"] | None = None,
) -> CalendarRead:
    """Activity (done) and planned things (todo) between two farm days, by role."""
    try:
        return await CalendarService(session).calendar(
            farm_id,
            access.user,
            start,
            end,
            actor_id=actor_id,
            role=role,
            types=set(types) if types else None,
            kind=kind,
        )
    except FarmPulseError as error:
        raise http_error(error) from error
