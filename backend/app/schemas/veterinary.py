from __future__ import annotations

from datetime import date, datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.veterinary import DiagnosisCode, DiagnosisSeverity, TreatmentRoute


class DiagnosisCreate(BaseModel):
    diagnosis: DiagnosisCode
    other_label: str | None = Field(default=None, min_length=2, max_length=160)
    severity: DiagnosisSeverity
    notes: str | None = Field(default=None, max_length=4000)
    diagnosed_at: datetime | None = None

    @model_validator(mode="after")
    def other_needs_a_label(self) -> Self:
        if self.diagnosis == DiagnosisCode.OTHER and not self.other_label:
            raise ValueError("Give the diagnosis name when choosing « other »")
        if self.diagnosis != DiagnosisCode.OTHER:
            self.other_label = None
        return self


class AnimalDiagnosisCreate(DiagnosisCreate):
    alert_id: UUID | None = None


class DiagnosisRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    animal_id: UUID
    alert_id: UUID | None
    vet_id: UUID | None
    recorded_by: UUID | None
    diagnosed_at: datetime
    diagnosis: str
    other_label: str | None
    severity: str
    verified_by_vet: bool
    notes: str | None


class AlertFeedback(BaseModel):
    """The breeder's quick answer: was the alert real?"""

    feedback: Literal["TRUE_ALERT", "FALSE_ALARM"]


class TreatmentCreate(BaseModel):
    model_config = {"use_enum_values": True}

    diagnosis_id: UUID | None = None
    product: str = Field(min_length=2, max_length=160)
    route: TreatmentRoute
    dose: str = Field(min_length=1, max_length=80)
    start_date: date
    end_date: date
    milk_withdrawal_days: int = Field(ge=0, le=365)
    meat_withdrawal_days: int = Field(ge=0, le=730)
    notes: str | None = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def ends_after_start(self) -> Self:
        if self.end_date < self.start_date:
            raise ValueError("The treatment cannot end before it starts")
        return self


class TreatmentUpdate(BaseModel):
    model_config = {"use_enum_values": True}

    product: str | None = Field(default=None, min_length=2, max_length=160)
    route: TreatmentRoute | None = None
    dose: str | None = Field(default=None, min_length=1, max_length=80)
    start_date: date | None = None
    end_date: date | None = None
    milk_withdrawal_days: int | None = Field(default=None, ge=0, le=365)
    meat_withdrawal_days: int | None = Field(default=None, ge=0, le=730)
    notes: str | None = Field(default=None, max_length=4000)


class TreatmentRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    farm_id: UUID
    animal_id: UUID
    diagnosis_id: UUID | None
    vet_id: UUID | None
    recorded_by: UUID | None
    product: str
    route: str
    dose: str
    start_date: date
    end_date: date
    milk_withdrawal_days: int
    meat_withdrawal_days: int
    milk_free_on: date
    meat_free_on: date
    verified_by_vet: bool
    notes: str | None


class WithdrawalRead(BaseModel):
    """An animal whose milk and/or meat must be kept out of the food chain on `day`."""

    day: date
    treatment_id: UUID
    animal_id: UUID
    ear_tag: str
    animal_name: str | None
    product: str
    end_date: date
    milk_free_on: date
    meat_free_on: date
    milk_withheld: bool
    meat_withheld: bool
    verified_by_vet: bool


class ThresholdRead(BaseModel):
    rule: str
    unit: str
    default: float
    minimum: float
    maximum: float
    per_animal: bool
    farm_value: float | None
    animal_value: float | None
    value: float


class ThresholdsUpdate(BaseModel):
    """New values by rule; null resets a rule to the level above (farm, then default)."""

    values: dict[str, float | None]


class WatchCreate(BaseModel):
    days: int = Field(ge=1, le=60)
    reason: str = Field(min_length=3, max_length=2000)
    sensitivity_pct: int = Field(default=120, ge=100, le=200)


class WatchRead(BaseModel):
    id: UUID
    farm_id: UUID
    animal_id: UUID
    ear_tag: str
    animal_name: str | None
    vet_id: UUID | None
    until: date
    days_left: int
    reason: str
    sensitivity_pct: int


class VisitCreate(BaseModel):
    planned_for: datetime
    reason: str = Field(min_length=2, max_length=255)
    notes: str | None = Field(default=None, max_length=4000)
    animal_ids: list[UUID] = Field(default_factory=list, max_length=500)
    vet_id: UUID | None = None  # defaults to the veterinarian who plans it


class VisitUpdate(BaseModel):
    planned_for: datetime | None = None
    reason: str | None = Field(default=None, min_length=2, max_length=255)
    notes: str | None = Field(default=None, max_length=4000)
    animal_ids: list[UUID] | None = Field(default=None, max_length=500)
    vet_id: UUID | None = None
    done_at: datetime | None = None


class VisitAnimal(BaseModel):
    id: UUID
    ear_tag: str
    name: str | None


class VisitRead(BaseModel):
    id: UUID
    farm_id: UUID
    vet_id: UUID | None
    vet_name: str | None
    planned_for: datetime
    done_at: datetime | None
    reason: str
    notes: str | None
    animals: list[VisitAnimal]
