from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.models.user import User
from app.services.search_service import SearchService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/search")
async def search(
    session: Session, user: CurrentUser, q: Annotated[str, Query(max_length=100)] = ""
) -> dict[str, list[dict[str, Any]]]:
    """Animals, tasks, documents, people and farms matching the words, as the role allows."""
    return await SearchService(session).search(user, q)
