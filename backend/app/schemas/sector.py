from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class SectorCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    zone_id: UUID | None = None  # the zone of the farm map it lies in

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        return " ".join(value.split())


class SectorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    zone_id: UUID | None = None  # sent as null: the sector leaves its zone

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        return " ".join(value.split()) if value is not None else None


class SectorRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    name: str
    description: str | None
    zone_id: UUID | None = None
    created_at: datetime
    updated_at: datetime


class InternalSector(BaseModel):
    """What another farm service needs to know about a sector."""

    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    name: str
    zone_id: UUID | None = None
