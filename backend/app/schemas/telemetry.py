from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class RadioRead(BaseModel):
    rssi: float | None = None
    snr: float | None = None


class LocationPayload(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)


class IoTMessage(BaseModel):
    message_id: str = Field(min_length=1, max_length=160)
    farm_id: UUID
    lora_node_id: str = Field(min_length=1, max_length=120)
    device_id: str = Field(min_length=1, max_length=120)
    timestamp: datetime
    message_type: Literal["telemetry", "location", "status"] = "telemetry"
    radio: RadioRead = RadioRead()
    measurements: dict[str, float | str] = {}
    location: LocationPayload | None = None
    battery: float | None = Field(default=None, ge=0, le=100)

    @field_validator("lora_node_id")
    @classmethod
    def normalize_gateway_identifier(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("device_id")
    @classmethod
    def normalize_device_identifier(cls, value: str) -> str:
        return value.strip().upper()


class IoTIngestResult(BaseModel):
    message_id: str
    reception_id: UUID
    duplicate_business_message: bool
