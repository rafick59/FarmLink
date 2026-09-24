from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.models.site import FarmSite


class SiteRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.settings = get_settings()

    async def get(self) -> FarmSite | None:
        statement = (
            select(FarmSite)
            .options(selectinload(FarmSite.farm))
            .where(FarmSite.site_key == self.settings.FARM_SITE_ID)
        )
        return await self.session.scalar(statement)
