from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

# New events, then the historical ones (still accepted and shown).
ReproductionKind = Literal[
    "HEAT",
    "INSEMINATION",
    "PREGNANCY_CHECK",
    "CALVING",
    "DRY_OFF",
    "ABORTION",
    "MATING",
    "PREGNANCY",
    "BIRTH",
    "LACTATION",
]


class ReproductionCreate(BaseModel):
    event_type: ReproductionKind
    occurred_at: datetime
    outcome: str | None = Field(
        default=None, max_length=120, description="POSITIVE / NEGATIVE for a pregnancy check"
    )
    sire_ref: str | None = Field(default=None, max_length=120, description="Bull or semen used")
    expected_due_date: date | None = None
    details: str | None = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def check_needs_a_result(self) -> ReproductionCreate:
        if self.event_type == "PREGNANCY_CHECK" and self.outcome not in {"POSITIVE", "NEGATIVE"}:
            raise ValueError("A pregnancy check is POSITIVE or NEGATIVE")
        if self.sire_ref is not None and self.event_type not in {"INSEMINATION", "MATING"}:
            raise ValueError("A sire is given only for an insemination or a mating")
        return self


class ReproductionRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    animal_id: UUID
    event_type: str
    occurred_at: datetime
    outcome: str | None
    sire_ref: str | None
    expected_due_date: date | None
    details: str | None
    recorded_by: UUID | None


class ReproductionIndicatorsRead(BaseModel):
    calvings: int
    last_calving: date | None
    calving_interval_days: float | None
    last_calving_interval_days: int | None
    days_open: int | None
    average_days_open: float | None
    inseminations_per_conception: float | None
    current_cycle_inseminations: int
    pregnant: bool
    conception_date: date | None
    expected_calving: date | None
    last_heat: date | None


class MilkCreate(BaseModel):
    produced_at: datetime
    quantity_litres: float = Field(gt=0, le=100)
    milking_session: Literal["MORNING", "EVENING", "OTHER"] | None = None
    somatic_cell_count: int | None = Field(
        default=None, ge=0, le=100000, description="Thousands of cells per mL"
    )
    quality_notes: str | None = Field(default=None, max_length=2000)


class MilkRead(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    animal_id: UUID
    produced_at: datetime
    quantity_litres: float
    milking_session: str | None
    somatic_cell_count: int | None
    quality_notes: str | None
    recorded_by: UUID | None
