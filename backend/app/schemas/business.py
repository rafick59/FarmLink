from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class WeightCreate(BaseModel):
    animal_id: UUID
    weight_kg: float = Field(gt=0)
    measured_at: datetime
    notes: str | None = Field(default=None, max_length=2000)


class HealthRecordCreate(BaseModel):
    animal_id: UUID
    record_type: Literal["OBSERVATION", "DIAGNOSIS", "VACCINATION", "TREATMENT", "VETERINARY_VISIT"]
    diagnosis: str | None = Field(default=None, max_length=255)
    severity: Literal["INFO", "WARNING", "CRITICAL"] | None = None
    details: str | None = Field(default=None, max_length=4000)
    recorded_at: datetime
    next_action_at: datetime | None = None


class ReproductionEventCreate(BaseModel):
    animal_id: UUID
    event_type: Literal["MATING", "INSEMINATION", "PREGNANCY", "BIRTH", "LACTATION"]
    occurred_at: datetime
    expected_due_date: date | None = None
    outcome: str | None = Field(default=None, max_length=120)
    details: str | None = Field(default=None, max_length=4000)


class MilkProductionCreate(BaseModel):
    animal_id: UUID
    produced_at: datetime
    quantity_litres: float = Field(gt=0)
    milking_session: Literal["MORNING", "EVENING", "OTHER"] | None = None
    quality_notes: str | None = Field(default=None, max_length=2000)


class AlertRead(BaseModel):
    id: UUID
    farm_id: UUID
    animal_id: UUID | None
    alert_type: str
    severity: str
    status: str
    title: str
    message: str | None
    occurred_at: datetime
    resolved_at: datetime | None
    vet_verdict: str | None = None
    farmer_feedback: str | None = None


class AlertUpdate(BaseModel):
    status: Literal["ACTIVE", "READ", "IN_PROGRESS", "RESOLVED", "DISMISSED"]
