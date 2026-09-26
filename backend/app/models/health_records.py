"""Health registers of an animal: vaccinations, dewormings, screenings, clinical exams,
mastitis and lameness records. Each entry keeps its author and the author's farm role."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, uuid_pk


class AnimalRecordMixin(TimestampMixin):
    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    recorded_role: Mapped[str] = mapped_column(String(30), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class Vaccination(AnimalRecordMixin, Base):
    __tablename__ = "vaccinations"

    administered_on: Mapped[date] = mapped_column(Date, nullable=False)
    vaccine: Mapped[str] = mapped_column(String(160), nullable=False)
    disease: Mapped[str | None] = mapped_column(String(160), nullable=True)
    batch_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    dose: Mapped[str | None] = mapped_column(String(80), nullable=True)
    booster_due_on: Mapped[date | None] = mapped_column(Date, nullable=True)


class Deworming(AnimalRecordMixin, Base):
    __tablename__ = "dewormings"

    administered_on: Mapped[date] = mapped_column(Date, nullable=False)
    product: Mapped[str] = mapped_column(String(160), nullable=False)
    dose: Mapped[str | None] = mapped_column(String(80), nullable=True)
    next_due_on: Mapped[date | None] = mapped_column(Date, nullable=True)


class Screening(AnimalRecordMixin, Base):
    """Dépistage (tuberculose, brucellose…)."""

    __tablename__ = "screenings"

    tested_on: Mapped[date] = mapped_column(Date, nullable=False)
    disease: Mapped[str] = mapped_column(String(120), nullable=False)
    sample_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    result: Mapped[str] = mapped_column(String(20), nullable=False)
    laboratory: Mapped[str | None] = mapped_column(String(160), nullable=True)


class ClinicalExam(AnimalRecordMixin, Base):
    __tablename__ = "clinical_exams"

    examined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    heart_rate_bpm: Mapped[int | None] = mapped_column(Integer, nullable=True)
    respiratory_rate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    body_condition_score: Mapped[float | None] = mapped_column(Float, nullable=True)


class MastitisRecord(AnimalRecordMixin, Base):
    __tablename__ = "mastitis_records"

    detected_on: Mapped[date] = mapped_column(Date, nullable=False)
    quarter: Mapped[str] = mapped_column(String(2), nullable=False)
    cmt_score: Mapped[str | None] = mapped_column(String(1), nullable=True)
    germ: Mapped[str | None] = mapped_column(String(120), nullable=True)
    clinical: Mapped[bool] = mapped_column(Boolean, nullable=False)


class LamenessRecord(AnimalRecordMixin, Base):
    __tablename__ = "lameness_records"

    observed_on: Mapped[date] = mapped_column(Date, nullable=False)
    limb: Mapped[str] = mapped_column(String(2), nullable=False)
    lesion: Mapped[str | None] = mapped_column(String(120), nullable=True)
    trimmed: Mapped[bool] = mapped_column(Boolean, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
