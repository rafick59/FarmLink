"""Notifications: created with the change that causes them, delivered after it is saved.

A notification is only created when the farm's switch AND the member's switch are
on: the admin (owner or system administrator) can stop them until switched back on.
Delivery: the open screens (WebSocket) at once, and the phone's push service when
it is configured (see push_service).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import FARM_MANAGER, FARM_OWNER
from app.core.time import FARM_TIMEZONE, farm_today
from app.models.farm import Farm, UserFarmPermission
from app.models.notification import Notification
from app.models.user import User
from app.websocket.manager import manager

NOTIFICATION_CREATED = "notification.created"
# The veterinarian's acts are sent to the people who decide on the farm.
DECIDERS = (FARM_OWNER, FARM_MANAGER)


def _plain(value: Any) -> Any:
    if isinstance(value, UUID):
        return str(value)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def notification_view(notification: Notification) -> dict[str, Any]:
    return {
        "id": str(notification.id),
        "farm_id": str(notification.farm_id) if notification.farm_id else None,
        "kind": notification.kind,
        "data": notification.data,
        "link": notification.link,
        "read_at": notification.read_at.isoformat() if notification.read_at else None,
        "created_at": (notification.created_at or datetime.now(timezone.utc)).isoformat(),
    }


async def notify(
    session: AsyncSession,
    *,
    farm_id: UUID,
    user_ids: Sequence[UUID | None],
    kind: str,
    data: dict[str, Any],
    link: str | None = None,
    exclude: UUID | None = None,
) -> list[Notification]:
    """Add notifications to the current transaction; deliver them with `publish` after commit."""
    wanted = {user_id for user_id in user_ids if user_id and user_id != exclude}
    if not wanted:
        return []
    farm_enabled = await session.scalar(
        select(Farm.notifications_enabled).where(Farm.id == farm_id)
    )
    if not farm_enabled:
        return []
    recipients = await session.scalars(
        select(UserFarmPermission.user_id).where(
            UserFarmPermission.farm_id == farm_id,
            UserFarmPermission.user_id.in_(wanted),
            UserFarmPermission.active.is_(True),
            UserFarmPermission.notifications_enabled.is_(True),
        )
    )
    created = []
    clean = {key: _plain(value) for key, value in data.items() if value is not None}
    for user_id in recipients:
        # The clock now, not the transaction's start: the bell keeps the real order
        # of several notifications made in one request.
        notification = Notification(
            user_id=user_id,
            farm_id=farm_id,
            kind=kind,
            data=clean,
            link=link,
            created_at=datetime.now(timezone.utc),
        )
        session.add(notification)
        created.append(notification)
    return created


async def deciders(session: AsyncSession, farm_id: UUID) -> list[UUID]:
    """Active owners and managers of the farm."""
    rows = await session.scalars(
        select(UserFarmPermission.user_id).where(
            UserFarmPermission.farm_id == farm_id,
            UserFarmPermission.role_name.in_(DECIDERS),
            UserFarmPermission.active.is_(True),
        )
    )
    return list(rows)


def _farm_day(moment: date | datetime | None) -> date:
    if moment is None:
        return farm_today()
    if isinstance(moment, datetime):
        return moment.astimezone(ZoneInfo(FARM_TIMEZONE)).date()
    return moment


async def notify_vet_act(
    session: AsyncSession,
    *,
    vet: User,
    farm_id: UUID,
    kind: str,
    animal_id: UUID | None,
    animal_label: str | None,
    data: dict[str, Any],
    day: date | datetime | None = None,
) -> list[Notification]:
    """A veterinarian's act (diagnosis, treatment, vaccine, screening, analysis, visit).

    The link opens the calendar on the act's day: its data and documents are there.
    """
    return await notify(
        session,
        farm_id=farm_id,
        user_ids=await deciders(session, farm_id),
        kind=kind,
        data={"by": vet.full_name, "animal": animal_label, **data},
        link=f"/calendar?day={_farm_day(day).isoformat()}",
        exclude=vet.id,
    )


async def publish(notifications: list[Notification]) -> None:
    """After commit: to the open screens now, and to the phones (push) when configured."""
    if not notifications:
        return
    from app.services.push_service import send_push

    for notification in notifications:
        payload: dict[str, object] = {
            "type": NOTIFICATION_CREATED,
            "notification": notification_view(notification),
        }
        await manager.send_to_user(notification.user_id, payload)
        await send_push(notification)


class NotificationService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def mine(self, user: User, unread_only: bool = False, limit: int = 50) -> dict[str, Any]:
        statement = select(Notification).where(Notification.user_id == user.id)
        if unread_only:
            statement = statement.where(Notification.read_at.is_(None))
        rows = await self.session.scalars(
            statement.order_by(Notification.created_at.desc()).limit(limit)
        )
        unread = await self.session.scalar(
            select(func.count()).where(
                Notification.user_id == user.id, Notification.read_at.is_(None)
            )
        )
        return {"items": [notification_view(row) for row in rows], "unread_count": unread or 0}

    async def mark_read(self, user: User, notification_id: UUID | None = None) -> None:
        statement = update(Notification).where(
            Notification.user_id == user.id, Notification.read_at.is_(None)
        )
        if notification_id is not None:
            statement = statement.where(Notification.id == notification_id)
        await self.session.execute(statement.values(read_at=datetime.now(timezone.utc)))
        await self.session.commit()
