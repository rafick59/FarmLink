from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import FarmAccess, get_async_session, get_current_user, require_role
from app.core.permissions import FARM_ADMINS
from app.models.farm import Farm, UserFarmPermission
from app.models.user import User
from app.services.audit import record_action
from app.services.notification_service import NotificationService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
# Only the admin (farm owner or system administrator) stops or restarts notifications.
FarmAdmin = Annotated[FarmAccess, Depends(require_role(*FARM_ADMINS))]


class Switch(BaseModel):
    enabled: bool


@router.get("/me/notifications")
async def my_notifications(
    session: Session, user: CurrentUser, unread_only: bool = False, limit: int = 50
) -> dict[str, Any]:
    return await NotificationService(session).mine(user, unread_only, min(max(limit, 1), 200))


@router.post("/me/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def read_all(session: Session, user: CurrentUser) -> Response:
    await NotificationService(session).mark_read(user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/me/notifications/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def read_one(notification_id: UUID, session: Session, user: CurrentUser) -> Response:
    await NotificationService(session).mark_read(user, notification_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/farms/{farm_id}/notification-settings")
async def notification_settings(
    farm_id: UUID, session: Session, _admin: FarmAdmin
) -> dict[str, Any]:
    farm = await session.get(Farm, farm_id)
    rows = await session.execute(
        select(
            User.id,
            User.full_name,
            UserFarmPermission.role_name,
            UserFarmPermission.notifications_enabled,
        )
        .join(UserFarmPermission, UserFarmPermission.user_id == User.id)
        .where(UserFarmPermission.farm_id == farm_id, UserFarmPermission.active.is_(True))
        .order_by(User.full_name)
    )
    return {
        "enabled": farm.notifications_enabled if farm else True,
        "members": [
            {"user_id": str(user_id), "name": name, "role": role, "enabled": enabled}
            for user_id, name, role, enabled in rows
        ],
    }


@router.put("/farms/{farm_id}/notification-settings", status_code=status.HTTP_204_NO_CONTENT)
async def set_farm_notifications(
    farm_id: UUID, data: Switch, session: Session, admin: FarmAdmin
) -> Response:
    farm = await session.get(Farm, farm_id)
    if farm is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Farm not found")
    farm.notifications_enabled = data.enabled
    await record_action(
        session,
        actor=admin.user,
        farm_id=farm_id,
        action="notifications.enabled" if data.enabled else "notifications.disabled",
        resource_type="farm",
        resource_id=farm_id,
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/farms/{farm_id}/members/{user_id}/notifications", status_code=status.HTTP_204_NO_CONTENT
)
async def set_member_notifications(
    farm_id: UUID, user_id: UUID, data: Switch, session: Session, admin: FarmAdmin
) -> Response:
    member = await session.scalar(
        select(UserFarmPermission).where(
            UserFarmPermission.farm_id == farm_id, UserFarmPermission.user_id == user_id
        )
    )
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Farm member not found")
    member.notifications_enabled = data.enabled
    person = await session.get(User, user_id)
    await record_action(
        session,
        actor=admin.user,
        farm_id=farm_id,
        action="notifications.enabled" if data.enabled else "notifications.disabled",
        resource_type="member",
        resource_id=user_id,
        details={"member": person.full_name if person else None},
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
