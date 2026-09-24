from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

DeviceStatus = Literal["online", "offline", "maintenance", "disabled", "unknown"]


class LoRaNodeCreate(BaseModel):
    farm_id: UUID
    name: str = Field(min_length=1, max_length=160)
    hardware_id: str = Field(min_length=8, max_length=80)
    network_address: str = Field(min_length=1, max_length=80)
    frequency_band: Literal["EU868", "US915", "AS923", "OTHER"]
    communication_protocol: Literal["MQTT"] = "MQTT"
    firmware_version: str = Field(min_length=1, max_length=80)
    ip_address: str | None = Field(default=None, max_length=64)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    coverage_radius_meters: float | None = Field(default=None, gt=0)
    status: DeviceStatus = "offline"

    @field_validator("hardware_id")
    @classmethod
    def normalize_hardware_id(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("name", "network_address", "firmware_version", "ip_address")
    @classmethod
    def strip_gateway_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class LoRaNodeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    frequency_band: Literal["EU868", "US915", "AS923", "OTHER"] | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    coverage_radius_meters: float | None = Field(default=None, gt=0)
    status: DeviceStatus | None = None
    is_active: bool | None = None


class LoRaNodeRead(BaseModel):
    id: UUID
    farm_id: UUID
    zone_id: UUID | None = None
    name: str
    hardware_id: str
    network_address: str | None
    ip_address: str | None
    communication_protocol: str | None
    firmware_version: str | None
    description: str | None
    frequency_band: str
    latitude: float | None
    longitude: float | None
    coverage_radius_meters: float | None
    status: str
    is_active: bool
    last_seen_at: datetime | None
