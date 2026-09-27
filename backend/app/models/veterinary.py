from __future__ import annotations

import uuid
from datetime import date, datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, uuid_pk

if TYPE_CHECKING:
    from app.models.animal import Animal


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


class TreatmentRoute(str, Enum):
    ORAL = "ORAL"
    INTRAMUSCULAR = "INTRAMUSCULAR"
    INTRAVENOUS = "INTRAVENOUS"
    SUBCUTANEOUS = "SUBCUTANEOUS"
    INTRAMAMMARY = "INTRAMAMMARY"
    INTRAUTERINE = "INTRAUTERINE"
    TOPICAL = "TOPICAL"
    OTHER = "OTHER"


class Diagnosis(Base, TimestampMixin):
    """A medical conclusion about an animal, optionally for an alert.

    Written by a veterinarian (verified) or noted by the owner or an administrator
    (unverified), on the same principle as `Treatment`.
    """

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
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    diagnosed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    diagnosis: Mapped[str] = mapped_column(String(40), nullable=False)
    other_label: Mapped[str | None] = mapped_column(String(160), nullable=True)
    severity: Mapped[str] = mapped_column(String(20), nullable=False)
    verified_by_vet: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class Treatment(Base, TimestampMixin):
    """A treatment, prescribed by a veterinarian or noted by the breeder (unverified).

    Milk and meat may be delivered again from `milk_free_on` / `meat_free_on`
    (last treatment day + withdrawal days).
    """

    __tablename__ = "treatments"

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    diagnosis_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("diagnoses.id", ondelete="SET NULL"), nullable=True
    )
    vet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    product: Mapped[str] = mapped_column(String(160), nullable=False)
    route: Mapped[str] = mapped_column(String(20), nullable=False)
    dose: Mapped[str] = mapped_column(String(80), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    milk_withdrawal_days: Mapped[int] = mapped_column(Integer, nullable=False)
    meat_withdrawal_days: Mapped[int] = mapped_column(Integer, nullable=False)
    milk_free_on: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    meat_free_on: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    verified_by_vet: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class AnimalWatch(Base, TimestampMixin):
    """« Sous surveillance renforcée »: a veterinarian makes the rules more sensitive
    for an animal until a date (sensitivity 120 % = thresholds 20 % tighter)."""

    __tablename__ = "animal_watch"

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    until: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    sensitivity_pct: Mapped[int] = mapped_column(Integer, nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class HealthThreshold(Base, TimestampMixin):
    """A farm-wide (animal_id NULL) or per-animal value of a health rule threshold."""

    __tablename__ = "health_thresholds"
    __table_args__ = (
        Index(
            "uq_health_thresholds_farm_rule",
            "farm_id",
            "rule",
            unique=True,
            postgresql_where=text("animal_id IS NULL"),
        ),
        Index(
            "uq_health_thresholds_animal_rule",
            "animal_id",
            "rule",
            unique=True,
            postgresql_where=text("animal_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False
    )
    animal_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=True
    )
    rule: Mapped[str] = mapped_column(String(60), nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


vet_visit_animals = Table(
    "vet_visit_animals",
    Base.metadata,
    Column(
        "visit_id",
        UUID(as_uuid=True),
        ForeignKey("vet_visits.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "animal_id",
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class VetVisit(Base, TimestampMixin):
    """A planned (then done) veterinary visit to a farm, for some of its animals."""

    __tablename__ = "vet_visits"

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    planned_for: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reason: Mapped[str] = mapped_column(String(255), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    animals: Mapped[list[Animal]] = relationship(secondary=vet_visit_animals, lazy="selectin")
