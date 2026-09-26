from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import SYSTEM_ADMIN, has_global_role, is_system_administrator
from app.core.security import decode_token, oauth2_scheme, optional_oauth2_scheme
from app.database.session import async_session
from app.models.farm import Farm
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.user_repository import UserRepository


async def get_async_session():
    async with async_session() as session:
        yield session


async def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)],
    session: Annotated[AsyncSession, Depends(get_async_session)],
) -> User:
    payload = decode_token(token)
    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
        )
    subject = payload.get("sub")
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
        )

    repository = UserRepository(session)
    user = await repository.get_by_id(UUID(subject))
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials",
        )
    return user


async def get_optional_user(
    token: Annotated[str | None, Depends(optional_oauth2_scheme)],
    session: Annotated[AsyncSession, Depends(get_async_session)],
) -> User | None:
    """The signed-in user when a bearer token is sent, otherwise None."""
    if token is None:
        return None
    return await get_current_user(token, session)


async def require_system_admin(
    current_user: Annotated[User, Depends(get_current_user)],
) -> User:
    if current_user.is_superuser or has_global_role(current_user, SYSTEM_ADMIN):
        return current_user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="System administrator role required",
    )


@dataclass(frozen=True)
class FarmAccess:
    user: User
    farm_id: UUID
    role_name: str  # SYSTEM_ADMIN for system administrators


def require_role(*roles: str) -> Callable[..., Awaitable[FarmAccess]]:
    """Route dependency for paths with a {farm_id}.

    The signed-in user must be an active member of that farm with one of `roles`
    (any role when none is given). System administrators always pass.
    """

    async def dependency(
        farm_id: UUID,
        current_user: Annotated[User, Depends(get_current_user)],
        session: Annotated[AsyncSession, Depends(get_async_session)],
    ) -> FarmAccess:
        if await session.get(Farm, farm_id) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Farm not found")
        if is_system_administrator(current_user):
            return FarmAccess(current_user, farm_id, SYSTEM_ADMIN)
        member = await FarmPermissionRepository(session).get_assignment(current_user.id, farm_id)
        if member is None or not member.active or not member.can_view:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="You are not assigned to this farm"
            )
        if roles and member.role_name not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your role on this farm does not allow this action",
            )
        return FarmAccess(current_user, farm_id, member.role_name)

    return dependency
