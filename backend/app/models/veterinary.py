from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, uuid_pk


class DiagnosisCode(str, Enum):
    MASTITIS = "MASTITIS"
    LAMENESS = "LAMENESS"
    KETOSIS = "KETOSIS"
    MILK_FEVER = "MILK_FEVER"
    METRITIS = "METRITIS"
    PNEUMONIA = "PNEUMONIA"
    DIGESTIVE_DISORDER = "DIGESTIVE_DISORDER"
    HEAT = "HEAT"
    OTHER = "OTHER"
    FALSE_ALARM = "FALSE_ALARM"


class DiagnosisSeverity(str, Enum):
    MILD = "MILD"
    MODERATE = "MODERATE"
    SEVERE = "SEVERE"


class Diagnosis(Base, TimestampMixin):
    """A veterinarian's medical conclusion about an animal, optionally for an alert."""

    __tablename__ = "diagnoses"

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    alert_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("alerts.id", ondelete="SET NULL"), nullable=True, index=True
    )
    vet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    diagnosed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    diagnosis: Mapped[str] = mapped_column(String(40), nullable=False)
    other_label: Mapped[str | None] = mapped_column(String(160), nullable=True)
    severity: Mapped[str] = mapped_column(String(20), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
