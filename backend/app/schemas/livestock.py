from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator

AnimalSpecies = Literal["COW", "SHEEP", "GOAT"]
AnimalStatus = Literal[
    "ACTIVE", "SICK", "PREGNANT", "LACTATING", "QUARANTINED", "SOLD", "DECEASED", "MISSING"
]

MAX_ANIMAL_AGE_YEARS = 40


def _farm_today() -> date:
    try:
        return datetime.now(ZoneInfo("Africa/Tunis")).date()
    except ZoneInfoNotFoundError:
        return datetime.now(UTC).date()


def _check_birth_date(value: date | None) -> date | None:
    if value is None:
        return value
    today = _farm_today()
    if value > today:
        raise ValueError("The birth date cannot be in the future")
    if value.year < today.year - MAX_ANIMAL_AGE_YEARS:
        raise ValueError(f"The birth date cannot be more than {MAX_ANIMAL_AGE_YEARS} years ago")
    return value


class AnimalEsp32Registration(BaseModel):
    device_identifier: str = Field(
        min_length=3,
        max_length=120,
        description="Unique ESP32 identifier or LoRa DevEUI transmitted by the device",
    )
    serial_number: str = Field(min_length=2, max_length=120)
    device_model: str = Field(min_length=2, max_length=120)
    firmware_version: str = Field(min_length=1, max_length=80)
    mac_address: str | None = Field(default=None, max_length=80)

    @field_validator("device_identifier")
    @classmethod
    def normalize_device_identifier(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("serial_number", "device_model", "firmware_version", "mac_address")
    @classmethod
    def strip_device_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class AnimalCreate(BaseModel):
    farm_id: UUID
    ear_tag: str = Field(min_length=1, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    species: AnimalSpecies
    breed: str | None = Field(default=None, max_length=120)
    sex: Literal["FEMALE", "MALE", "UNKNOWN"] | None = None
    birth_date: date = Field(description="Date of birth; the age is always computed from it")
    weight: float = Field(gt=0, description="Starting weight in kilograms")
    photo_url: str | None = Field(default=None, max_length=500)
    status: AnimalStatus = "ACTIVE"
    mother_id: UUID | None = None
    father_id: UUID | None = None
    esp32: AnimalEsp32Registration

    _validate_birth_date = field_validator("birth_date")(_check_birth_date)


class AnimalUpdate(BaseModel):
    ear_tag: str | None = Field(default=None, min_length=1, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    species: AnimalSpecies | None = None
    breed: str | None = Field(default=None, max_length=120)
    sex: Literal["FEMALE", "MALE", "UNKNOWN"] | None = None
    birth_date: date | None = None
    weight: float | None = Field(default=None, ge=0)
    photo_url: str | None = Field(default=None, max_length=500)
    status: AnimalStatus | None = None
    mother_id: UUID | None = None
    father_id: UUID | None = None

    _validate_birth_date = field_validator("birth_date")(_check_birth_date)


class Esp32Read(BaseModel):
    id: UUID
    farm_id: UUID
    animal_id: UUID | None
    device_identifier: str
    serial_number: str | None
    mac_address: str | None
    device_model: str | None
    firmware_version: str | None
    battery_level: float | None
    status: str
    is_active: bool
    last_seen_at: datetime | None
    installed_at: datetime | None


class AnimalRead(BaseModel):
    id: UUID
    farm_id: UUID
    ear_tag: str
    name: str | None
    species: str
    breed: str | None
    sex: str | None
    birth_date: date | None
    weight: float | None
    photo_url: str | None
    status: str
    current_zone_id: UUID | None
    created_by_id: UUID | None
    esp32_device: Esp32Read | None = None


class Esp32Create(BaseModel):
    farm_id: UUID
    device_identifier: str = Field(min_length=3, max_length=120)
    serial_number: str = Field(min_length=2, max_length=120)
    mac_address: str | None = Field(default=None, max_length=80)
    device_model: str = Field(min_length=2, max_length=120)
    firmware_version: str = Field(min_length=1, max_length=80)
    battery_level: float | None = Field(default=None, ge=0, le=100)
    status: Literal["ONLINE", "OFFLINE", "MAINTENANCE", "DISABLED", "UNKNOWN"] = "OFFLINE"
    animal_id: UUID

    @field_validator("device_identifier")
    @classmethod
    def normalize_device_identifier(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("serial_number", "device_model", "firmware_version", "mac_address")
    @classmethod
    def strip_device_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class Esp32Update(BaseModel):
    serial_number: str | None = Field(default=None, max_length=120)
    mac_address: str | None = Field(default=None, max_length=80)
    device_model: str | None = Field(default=None, max_length=120)
    firmware_version: str | None = Field(default=None, max_length=80)
    battery_level: float | None = Field(default=None, ge=0, le=100)
    status: Literal["ONLINE", "OFFLINE", "MAINTENANCE", "DISABLED", "UNKNOWN"] | None = None
    is_active: bool | None = None


class Esp32Assignment(BaseModel):
    animal_id: UUID


class LocationRead(BaseModel):
    animal_id: UUID
    latitude: float
    longitude: float
    accuracy: float | None
    current_zone_id: UUID | None
    measured_at: datetime
    received_at: datetime


class RouteRead(BaseModel):
    id: UUID
    animal_id: UUID | None
    esp32_device_id: UUID
    lora_gateway_id: UUID
    first_seen_at: datetime
    last_seen_at: datetime
    message_count: int
    average_rssi: float | None
    average_snr: float | None
    is_current: bool


class SensorMeasurementRead(BaseModel):
    id: UUID
    animal_id: UUID | None
    esp32_device_id: UUID
    measurement_type: str
    numeric_value: float | None
    text_value: str | None
    unit: str | None
    measured_at: datetime
    received_at: datetime


class GatewayReceptionRead(BaseModel):
    id: UUID
    animal_id: UUID | None
    esp32_device_id: UUID
    lora_gateway_id: UUID
    message_type: str
    message_identifier: str
    signal_strength: float | None
    signal_to_noise_ratio: float | None
    received_at: datetime
    measured_at: datetime | None
