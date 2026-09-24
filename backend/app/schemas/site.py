from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel


class FarmSiteRead(BaseModel):
    deployment_role: str
    configured: bool
    farm_id: UUID | None = None
    farm_name: str | None = None
    cloud_configured: bool


class FarmSiteUpdate(BaseModel):
    farm_id: UUID
