from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class SyncEventEnvelope(BaseModel):
    id: UUID
    site_id: str = Field(min_length=1, max_length=80)
    farm_id: UUID | None = None
    event_type: str = Field(min_length=1, max_length=80)
    payload: dict
    occurred_at: datetime


class SyncEventBatch(BaseModel):
    events: list[SyncEventEnvelope] = Field(min_length=1, max_length=500)


class SyncReceiveResult(BaseModel):
    accepted: int
    duplicates: int


class SyncStatusRead(BaseModel):
    deployment_role: str
    site_id: str
    cloud_configured: bool
    pending_events: int
    failed_attempts: int
    last_synced_at: datetime | None
