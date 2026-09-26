from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.time import farm_today


def _not_in_future(value: date | None) -> date | None:
    if value is not None and value > farm_today():
        raise ValueError("This date cannot be in the future")
    return value


class _RecordCreate(BaseModel):
    notes: str | None = Field(default=None, max_length=4000)


class _RecordRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    animal_id: UUID
    recorded_by: UUID | None
    recorded_role: str
    notes: str | None
    created_at: datetime


# --- vaccinations ---------------------------------------------------------------------------


class VaccinationCreate(_RecordCreate):
    administered_on: date
    vaccine: str = Field(min_length=2, max_length=160)
    disease: str | None = Field(default=None, max_length=160)
    batch_number: str | None = Field(default=None, max_length=80)
    dose: str | None = Field(default=None, max_length=80)
    booster_due_on: date | None = None

    _past = field_validator("administered_on")(_not_in_future)

    @model_validator(mode="after")
    def booster_after(self) -> VaccinationCreate:
        if self.booster_due_on is not None and self.booster_due_on <= self.administered_on:
            raise ValueError("The booster comes after the vaccination")
        return self


class VaccinationRead(_RecordRead):
    administered_on: date
    vaccine: str
    disease: str | None
    batch_number: str | None
    dose: str | None
    booster_due_on: date | None


# --- dewormings -----------------------------------------------------------------------------


class DewormingCreate(_RecordCreate):
    administered_on: date
    product: str = Field(min_length=2, max_length=160)
    dose: str | None = Field(default=None, max_length=80)
    next_due_on: date | None = None

    _past = field_validator("administered_on")(_not_in_future)

    @model_validator(mode="after")
    def next_after(self) -> DewormingCreate:
        if self.next_due_on is not None and self.next_due_on <= self.administered_on:
            raise ValueError("The next deworming comes after this one")
        return self


class DewormingRead(_RecordRead):
    administered_on: date
    product: str
    dose: str | None
    next_due_on: date | None


# --- screenings -----------------------------------------------------------------------------


class ScreeningCreate(_RecordCreate):
    tested_on: date
    disease: str = Field(min_length=2, max_length=120, description="e.g. tuberculose, brucellose")
    sample_type: str | None = Field(default=None, max_length=60)
    result: Literal["PENDING", "NEGATIVE", "POSITIVE", "DOUBTFUL"] = "PENDING"
    laboratory: str | None = Field(default=None, max_length=160)

    _past = field_validator("tested_on")(_not_in_future)


class ScreeningRead(_RecordRead):
    tested_on: date
    disease: str
    sample_type: str | None
    result: str
    laboratory: str | None


# --- clinical exams -------------------------------------------------------------------------


class ClinicalExamCreate(_RecordCreate):
    examined_at: datetime | None = None  # now when empty
    temperature_c: float | None = Field(default=None, ge=34, le=44)
    heart_rate_bpm: int | None = Field(default=None, ge=20, le=250)
    respiratory_rate: int | None = Field(default=None, ge=5, le=150)
    weight_kg: float | None = Field(default=None, gt=0, le=2000)
    body_condition_score: float | None = Field(default=None, ge=1, le=5, multiple_of=0.25)

    @model_validator(mode="after")
    def has_a_measure(self) -> ClinicalExamCreate:
        measures = (
            self.temperature_c,
            self.heart_rate_bpm,
            self.respiratory_rate,
            self.weight_kg,
            self.body_condition_score,
        )
        if all(value is None for value in measures):
            raise ValueError("Give at least one measure")
        return self


class ClinicalExamRead(_RecordRead):
    examined_at: datetime
    temperature_c: float | None
    heart_rate_bpm: int | None
    respiratory_rate: int | None
    weight_kg: float | None
    body_condition_score: float | None


# --- mastitis -------------------------------------------------------------------------------

# Quarters: front/rear, left/right (AVG / AVD / ARG / ARD in French).
Quarter = Literal["FL", "FR", "RL", "RR"]


class MastitisCreate(_RecordCreate):
    detected_on: date
    quarter: Quarter
    cmt_score: Literal["N", "T", "1", "2", "3"] | None = None
    germ: str | None = Field(default=None, max_length=120)
    clinical: bool = True

    _past = field_validator("detected_on")(_not_in_future)


class MastitisRead(_RecordRead):
    detected_on: date
    quarter: str
    cmt_score: str | None
    germ: str | None
    clinical: bool


# --- lameness -------------------------------------------------------------------------------

Limb = Literal["FL", "FR", "HL", "HR"]


class LamenessCreate(_RecordCreate):
    observed_on: date
    limb: Limb
    lesion: str | None = Field(default=None, max_length=120)
    trimmed: bool = False
    score: int = Field(ge=1, le=5, description="Locomotion score, 1 = normal, 5 = severely lame")

    _past = field_validator("observed_on")(_not_in_future)


class LamenessRead(_RecordRead):
    observed_on: date
    limb: str
    lesion: str | None
    trimmed: bool
    score: int
