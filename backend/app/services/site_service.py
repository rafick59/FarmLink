from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import ResourceNotFound
from app.models.site import FarmSite
from app.models.user import User
from app.repositories.farm_repository import FarmRepository
from app.repositories.site_repository import SiteRepository
from app.schemas.site import FarmSiteRead, FarmSiteUpdate


class SiteService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.settings = get_settings()
        self.sites = SiteRepository(session)
        self.farms = FarmRepository(session)

    async def status(self) -> FarmSiteRead:
        site = await self.sites.get()
        return FarmSiteRead(
            deployment_role=self.settings.DEPLOYMENT_ROLE,
            configured=site is not None,
            farm_id=None if site is None else site.farm_id,
            farm_name=None if site is None else site.farm.name,
            cloud_configured=bool(
                self.settings.CLOUD_SYNC_API_URL and self.settings.CLOUD_SYNC_TOKEN
            ),
        )

    async def configure(self, data: FarmSiteUpdate, administrator: User) -> FarmSiteRead:
        farm = await self.farms.get(data.farm_id)
        if farm is None:
            raise ResourceNotFound("Farm not found")
        site = await self.sites.get()
        if site is None:
            self.session.add(
                FarmSite(
                    site_key=self.settings.FARM_SITE_ID,
                    farm_id=farm.id,
                    configured_by=administrator.id,
                )
            )
        else:
            site.farm_id = farm.id
            site.configured_by = administrator.id
        await self.session.commit()
        return await self.status()
