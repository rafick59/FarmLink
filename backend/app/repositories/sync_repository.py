from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.sync import CloudSyncEvent, SyncOutbox


class SyncRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def pending(self, limit: int) -> list[SyncOutbox]:
        statement = (
            select(SyncOutbox)
            .where(SyncOutbox.synced_at.is_(None))
            .order_by(SyncOutbox.occurred_at)
            .limit(limit)
        )
        return list(await self.session.scalars(statement))

    async def status(self) -> tuple[int, int, datetime | None]:
        pending = await self.session.scalar(
            select(func.count()).select_from(SyncOutbox).where(SyncOutbox.synced_at.is_(None))
        )
        failed = await self.session.scalar(
            select(func.coalesce(func.sum(SyncOutbox.attempts), 0)).where(
                SyncOutbox.synced_at.is_(None)
            )
        )
        last_synced = await self.session.scalar(select(func.max(SyncOutbox.synced_at)))
        return int(pending or 0), int(failed or 0), last_synced

    async def cloud_event_exists(self, event_id: UUID) -> bool:
        return await self.session.get(CloudSyncEvent, event_id) is not None

    def add(self, instance: object) -> None:
        self.session.add(instance)
