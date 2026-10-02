"""The collar's messages over WiFi (JSON) and the herd curves of the dashboard."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

WINDOWS = 90  # 10-second windows in a 15-minute report
Windows = Annotated[int, Field(ge=0, le=WINDOWS)]
Byte = Annotated[int, Field(ge=0, le=255)]
# What the collar's battery byte can hold: (mV - 2000) / 10 on 0-255.
BatteryMv = Annotated[int, Field(ge=2000, le=4550)]


class CollarStatus(BaseModel):
    config_seq: int = Field(default=0, ge=0, le=15)
    low_battery: bool = False
    imu_error: bool = False
    reboot: bool = False
    alert_sent: bool = False


class _CollarMessage(BaseModel):
    collar: str = Field(min_length=1, max_length=120, description="registered collar identifier")
    seq: Byte = Field(description="message counter, wraps from 255 to 0")
    # Development only (simulator back-filling past days); ignored on a real farm server.
    at: datetime | None = None

    @field_validator("collar")
    @classmethod
    def normalize(cls, value: str) -> str:
        return value.strip().upper()


class CollarReportIn(_CollarMessage):
    """The 15-minute report: what the collar measured, in 10-second windows."""

    type: Literal["report"]
    status: CollarStatus = CollarStatus()
    lying: Windows
    ruminating: Windows | None = None  # None: not measured
    eating: Windows
    walking: Windows
    standing: Windows
    lie_bouts: Byte
    steps: int = Field(ge=0, le=65535)
    max_still: Byte
    activity_peak: Byte
    battery_mv: BatteryMv
    rssi: int | None = Field(default=None, ge=-127, le=0)

    @model_validator(mode="after")
    def fits_in_fifteen_minutes(self) -> CollarReportIn:
        behaviours = (self.lying, self.ruminating or 0, self.eating, self.walking, self.standing)
        if sum(behaviours) > WINDOWS:
            raise ValueError("lying + ruminating + eating + walking + standing exceed 90 windows")
        return self


class CollarAlertIn(_CollarMessage):
    """An immediate alert. Codes: 1 long stillness (value = minutes), 2 shock / fall
    (value = g x 10), 3 agitation (0-255), 4 repeated lying down (count), 5 collar off."""

    type: Literal["alert"]
    code: int = Field(ge=1, le=5)
    value: Byte
    state: Byte = 0
    battery_mv: BatteryMv


CollarMessageIn = Annotated[CollarReportIn | CollarAlertIn, Field(discriminator="type")]


class CollarIngestResult(BaseModel):
    accepted: bool
    duplicate: bool
    alert_id: UUID | None = None


class CurvePoint(BaseModel):
    at: datetime
    activity: int  # steps in the interval
    rest: float  # minutes lying
    rumination: float | None  # minutes ruminating; None when the collar did not measure it


class AnimalCurves(BaseModel):
    animal_id: UUID
    label: str
    collar: str | None
    last_report_at: datetime | None
    battery_mv: int | None
    points: list[CurvePoint]


class CollarAlertRead(BaseModel):
    id: UUID
    animal_id: UUID | None
    label: str | None
    alert_type: str
    severity: str
    status: str
    title: str
    message: str | None
    occurred_at: datetime


class HerdCurvesRead(BaseModel):
    period: Literal["24h", "7d"]
    bucket_minutes: int
    since: datetime
    until: datetime
    animals: list[AnimalCurves]
    alerts: list[CollarAlertRead]


class FarmCollarRead(BaseModel):
    """A collar of the farm, as the Infrastructure page shows it."""

    id: UUID
    identifier: str
    is_active: bool
    online: bool  # a report or an alert in the last 45 minutes
    last_seen_at: datetime | None
    battery_percent: float | None
    animal_id: UUID | None
    animal_label: str | None
    zone_id: UUID | None
    zone_name: str | None
    sector_id: UUID | None


class FarmCollarUpdate(BaseModel):
    is_active: bool
