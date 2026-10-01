from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.time import farm_today

AnimalSpecies = Literal["COW"]  # cattle only for the prototype
AnimalSex = Literal["FEMALE", "MALE"]
AnimalOrigin = Literal["ACQUIRED", "BORN_ON_FARM", "ANCESTOR"]
AnimalStatus = Literal[
    "ACTIVE", "SICK", "PREGNANT", "LACTATING", "QUARANTINED", "SOLD", "DECEASED", "MISSING"
]

MAX_ANIMAL_AGE_YEARS = 40


def _blank_to_none(value: str | None) -> str | None:
    return (value.strip() or None) if value is not None else None


def _check_past_date(value: date | None) -> date | None:
    if value is not None and value > farm_today():
        raise ValueError("This date cannot be in the future")
    return value


def _check_birth_date(value: date | None) -> date | None:
    if value is None:
        return value
    today = farm_today()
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


class AncestorCreate(BaseModel):
    """An ancestor that never lived on the farm, recorded only for the family tree.

    Its sex follows its role (mother or father) and its species follows the child's.
    Its own parents can be given too, as many generations back as they are known.
    """

    ear_tag: str | None = Field(default=None, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    breed: str | None = Field(default=None, max_length=120)
    birth_date: date | None = None
    mother: ParentInput | None = None
    father: ParentInput | None = None

    _validate_birth_date = field_validator("birth_date")(_check_birth_date)

    @field_validator("ear_tag", "name", "breed")
    @classmethod
    def blank_to_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def identified(self) -> AncestorCreate:
        if self.ear_tag is None and self.name is None:
            raise ValueError("An ancestor needs at least a name or an ear tag")
        return self


class ParentInput(BaseModel):
    """A parent is either an animal already recorded, or a new ancestor to record."""

    existing_id: UUID | None = None
    new: AncestorCreate | None = None

    @model_validator(mode="after")
    def exactly_one(self) -> ParentInput:
        if (self.existing_id is None) == (self.new is None):
            raise ValueError("Give either an existing animal or a new ancestor, not both")
        return self


AncestorCreate.model_rebuild()


class AnimalCreate(BaseModel):
    farm_id: UUID
    ear_tag: str = Field(min_length=1, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    species: AnimalSpecies
    breed: str = Field(min_length=1, max_length=120)
    sex: AnimalSex
    birth_date: date = Field(description="Date of birth; the age is always computed from it")
    weight: float = Field(gt=0, description="Starting weight in kilograms")
    photo_url: str | None = Field(default=None, max_length=500)
    status: AnimalStatus = "ACTIVE"
    work_number: str | None = Field(default=None, max_length=40)
    father_ref: str | None = Field(default=None, max_length=120)
    entry_date: date | None = Field(default=None, description="Arrival on the farm; today if empty")
    mother: ParentInput | None = None
    father: ParentInput | None = None
    esp32: AnimalEsp32Registration

    _validate_birth_date = field_validator("birth_date")(_check_birth_date)
    _validate_entry_date = field_validator("entry_date")(_check_past_date)
    _blank_to_none = field_validator("work_number", "father_ref")(_blank_to_none)

    @model_validator(mode="after")
    def enters_after_birth(self) -> AnimalCreate:
        if self.entry_date is not None and self.entry_date < self.birth_date:
            raise ValueError("An animal cannot enter the farm before it is born")
        return self


class BirthCreate(BaseModel):
    """A birth on the farm: the mother is a farm animal; farm and species follow her."""

    mother_id: UUID
    father: ParentInput | None = None
    ear_tag: str = Field(min_length=1, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    sex: AnimalSex
    breed: str = Field(min_length=1, max_length=120)
    birth_date: date
    weight: float | None = Field(default=None, gt=0, description="Birth weight in kilograms")
    work_number: str | None = Field(default=None, max_length=40)
    father_ref: str | None = Field(default=None, max_length=120)
    esp32: AnimalEsp32Registration | None = Field(
        default=None, description="Optional: a newborn usually gets its collar later"
    )

    _validate_birth_date = field_validator("birth_date")(_check_birth_date)
    _blank_to_none = field_validator("work_number", "father_ref")(_blank_to_none)


class AnimalUpdate(BaseModel):
    ear_tag: str | None = Field(default=None, min_length=1, max_length=80)
    name: str | None = Field(default=None, max_length=160)
    species: AnimalSpecies | None = None
    breed: str | None = Field(default=None, max_length=120)
    sex: AnimalSex | None = None
    birth_date: date | None = None
    weight: float | None = Field(default=None, ge=0)
    photo_url: str | None = Field(default=None, max_length=500)
    status: AnimalStatus | None = None
    work_number: str | None = Field(default=None, max_length=40)
    father_ref: str | None = Field(default=None, max_length=120)
    entry_date: date | None = None
    # Sent explicitly as null to record the parent as unknown.
    mother: ParentInput | None = None
    father: ParentInput | None = None

    _validate_birth_date = field_validator("birth_date")(_check_birth_date)
    _validate_entry_date = field_validator("entry_date")(_check_past_date)
    _blank_to_none = field_validator("work_number", "father_ref")(_blank_to_none)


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
    origin: str
    work_number: str | None = None
    father_ref: str | None = None
    entry_date: date | None = None
    mother_id: UUID | None
    father_id: UUID | None
    current_zone_id: UUID | None
    created_by_id: UUID | None
    esp32_device: Esp32Read | None = None


class FamilyMember(BaseModel):
    id: UUID
    ear_tag: str
    name: str | None
    species: str
    breed: str | None
    sex: str | None
    birth_date: date | None
    status: str
    origin: str
    mother_id: UUID | None
    father_id: UUID | None


class AnimalFamily(BaseModel):
    """The whole known lineage of an animal: every ancestor, every descendant, its siblings.

    The tree is rebuilt on the client from each member's mother_id and father_id.
    """

    animal_id: UUID
    members: list[FamilyMember]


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


MovementKind = Literal["ENTRY", "SALE", "CULL", "DEATH"]


class MovementCreate(BaseModel):
    movement_type: MovementKind
    occurred_on: date
    cause: str | None = Field(default=None, max_length=255)
    counterparty: str | None = Field(default=None, max_length=160, description="Buyer or seller")
    notes: str | None = Field(default=None, max_length=4000)

    _validate_occurred_on = field_validator("occurred_on")(_check_past_date)
    _blank_to_none = field_validator("cause", "counterparty")(_blank_to_none)

    @model_validator(mode="after")
    def death_has_a_cause(self) -> MovementCreate:
        if self.movement_type == "DEATH" and self.cause is None:
            raise ValueError("Give the cause of death")
        return self


class MovementRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    animal_id: UUID
    movement_type: str
    occurred_on: date
    cause: str | None
    counterparty: str | None
    notes: str | None
    recorded_by: UUID | None
