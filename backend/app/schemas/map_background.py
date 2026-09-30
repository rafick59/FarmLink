from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class CalibrationPoint(BaseModel):
    """A point of the image (pixels) and where it falls on the map ([longitude, latitude])."""

    model_config = {"extra": "forbid"}

    image: list[float] = Field(min_length=2, max_length=2)
    map: list[float] = Field(min_length=2, max_length=2)

    @field_validator("map")
    @classmethod
    def on_earth(cls, value: list[float]) -> list[float]:
        lon, lat = value
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError("Coordinates off the map")
        return value


class CalibrationIn(BaseModel):
    model_config = {"extra": "forbid"}

    points: list[CalibrationPoint] = Field(min_length=4, max_length=4)
    opacity: float = Field(default=0.85, ge=0.1, le=1)


class MapBackgroundRead(BaseModel):
    id: UUID
    farm_id: UUID
    # Versioned address of the WebP (never changes for a given image: cached for a year).
    url: str
    width: int
    height: int
    size_bytes: int
    calibration: dict[str, Any] | None
    exif_gps: dict[str, float] | None
    gimbal_pitch: float | None
    oblique: bool
    is_active: bool
    created_at: datetime
    created_by: UUID | None
    created_by_name: str | None
