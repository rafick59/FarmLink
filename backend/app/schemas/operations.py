from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class MetricRead(BaseModel):
    label: str
    value: str
    detail: str


class DashboardRead(BaseModel):
    metrics: list[MetricRead]


class InfrastructureDeviceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    device_type: str
    status: str
    last_seen_at: datetime | None = None


class InfrastructureRead(BaseModel):
    metrics: list[MetricRead]
    devices: list[InfrastructureDeviceRead]


class PermissionRead(BaseModel):
    metrics: list[MetricRead]
    roles: list[str]
