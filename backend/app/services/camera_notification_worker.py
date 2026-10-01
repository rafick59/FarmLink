"""The cameras' notifications (entrée / sortie), read on NATS and delivered to the people.

The camera service's notifier publishes one message per passage on
notifications.{farm}.camera_passage (JetStream NOTIFICATIONS). Here it becomes a
notification for each active owner and manager of the farm who has not turned them off:
the zones get their names (FarmLink owns them), then the bell, the open screens (WebSocket)
and the phones (push) get it, as for the other notifications.

The reading is durable: after a restart it resumes where it stopped; the very first time it
starts from now. A message is acknowledged once its notifications are saved.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.database.session import async_session
from app.models.farm import UserFarmPermission
from app.models.notification import Notification
from app.models.zone import FarmZone
from app.services.notification_service import notify, publish

logger = logging.getLogger(__name__)

KIND = "CAMERA_PASSAGE"
SUBJECT = "notifications.*.camera_passage"
RETRY_SECONDS = 10


async def recipients(session: AsyncSession, farm_id: UUID, roles: list[str]) -> list[UUID]:
    rows = await session.scalars(
        select(UserFarmPermission.user_id).where(
            UserFarmPermission.farm_id == farm_id,
            UserFarmPermission.role_name.in_(roles),
            UserFarmPermission.active.is_(True),
        )
    )
    return list(rows)


async def zone_names(session: AsyncSession, farm_id: UUID, ids: list[UUID]) -> dict[UUID, str]:
    rows = await session.execute(
        select(FarmZone.id, FarmZone.name).where(FarmZone.farm_id == farm_id, FarmZone.id.in_(ids))
    )
    return {zone_id: name for zone_id, name in rows.all()}


async def deliver(session: AsyncSession, message: dict[str, Any]) -> list[Notification]:
    """One camera passage → the notifications of the farm's owners and managers (not
    committed: the caller commits, then publishes)."""
    farm_id = UUID(str(message["farm_id"]))
    passage_id = str(message["notification_id"])
    # Read again after a restart (saved, not yet acknowledged): not delivered twice.
    already = await session.scalar(
        select(Notification.id)
        .where(Notification.kind == KIND, Notification.data["passage_id"].astext == passage_id)
        .limit(1)
    )
    if already is not None:
        return []
    zone_from, zone_to = UUID(str(message["zone_from_id"])), UUID(str(message["zone_to_id"]))
    names = await zone_names(session, farm_id, [zone_from, zone_to])
    roles = [str(role) for role in message.get("recipients") or ["FARM_OWNER", "FARM_MANAGER"]]
    return await notify(
        session,
        farm_id=farm_id,
        user_ids=list(await recipients(session, farm_id, roles)),
        kind=KIND,
        data={
            "passage_id": passage_id,
            "camera_id": message["camera_id"],
            "camera_name": message.get("camera_name") or None,
            "line_name": message.get("line_name") or None,
            "direction": message["direction"],
            "subject": message["subject"],
            "zone_from": names.get(zone_from),
            "zone_to": names.get(zone_to),
            "occurred_at": message["occurred_at"],
            "confidence": message.get("confidence"),
            "image_url": message.get("image_url"),
        },
        link=str(message.get("link") or "/cameras"),
    )


class CameraNotificationWorker:
    def __init__(self) -> None:
        self._client: Any = None
        self._task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        settings = get_settings()
        if settings.APP_ENV == "test" or not settings.NATS_URL:
            return
        # Connecting may wait for NATS: never holds up the API's start.
        self._task = asyncio.create_task(self._connect())

    async def _connect(self) -> None:
        import nats
        from nats.js.api import ConsumerConfig, DeliverPolicy, StreamConfig

        settings = get_settings()
        while True:
            try:
                self._client = await nats.connect(
                    settings.NATS_URL or "",
                    user=settings.NATS_USER,
                    password=settings.NATS_PASSWORD,
                    max_reconnect_attempts=-1,
                    reconnect_time_wait=2,
                    name="farmlink-backend",
                )
                js = self._client.jetstream()
                stream = StreamConfig(
                    name=settings.NOTIFICATION_STREAM,
                    subjects=["notifications.>"],
                    max_age=7 * 24 * 3600,
                    duplicate_window=120,
                )
                try:  # the notifier creates it too: whichever starts first
                    await js.add_stream(stream)
                except Exception:
                    await js.update_stream(stream)
                await js.subscribe(
                    SUBJECT,
                    durable=settings.NOTIFICATION_DURABLE,
                    cb=self.on_message,
                    manual_ack=True,
                    stream=settings.NOTIFICATION_STREAM,
                    config=ConsumerConfig(deliver_policy=DeliverPolicy.NEW, ack_wait=30),
                )
                logger.info("Camera notifications: listening on NATS")
                return
            except Exception as error:
                logger.warning("Camera notifications: NATS not reachable (%s)", error)
                if self._client is not None:
                    try:
                        await self._client.close()
                    except Exception:
                        pass
                    self._client = None
                await asyncio.sleep(RETRY_SECONDS)

    async def on_message(self, message: Any) -> None:
        try:
            body = json.loads(message.data)
        except ValueError:
            logger.warning("Unreadable camera notification skipped")
            await message.ack()
            return
        try:
            async with async_session() as session:
                created = await deliver(session, body)
                await session.commit()
        except (KeyError, TypeError, ValueError):
            logger.warning("Incomplete camera notification skipped")
            await message.ack()
            return
        except Exception:
            logger.exception("Camera notification not saved; it will be read again")
            await message.nak(delay=5)
            return
        await publish(created)
        await message.ack()

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            self._task = None
        if self._client is not None:
            try:
                await self._client.drain()
            except Exception:
                pass
            self._client = None


camera_notification_worker = CameraNotificationWorker()
