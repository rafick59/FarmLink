from __future__ import annotations

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.veterinary import DiagnosisCode, DiagnosisSeverity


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
    diagnosed_at: datetime
    diagnosis: str
    other_label: str | None
    severity: str
    notes: str | None


class AlertFeedback(BaseModel):
    """The breeder's quick answer: was the alert real?"""

    feedback: Literal["TRUE_ALERT", "FALSE_ALARM"]
