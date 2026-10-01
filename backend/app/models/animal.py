from __future__ import annotations

import uuid
from datetime import date, datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, uuid_pk

if TYPE_CHECKING:
    from app.models.farm import Farm
    from app.models.zone import FarmZone


class AnimalSpecies(str, Enum):
    # Cattle only for the prototype (sheep and goats may come back later).
    COW = "COW"


class AnimalStatus(str, Enum):
    ACTIVE = "ACTIVE"
    SICK = "SICK"
    PREGNANT = "PREGNANT"
    LACTATING = "LACTATING"
    QUARANTINED = "QUARANTINED"
    SOLD = "SOLD"
    DECEASED = "DECEASED"
    MISSING = "MISSING"


class AnimalOrigin(str, Enum):
    ACQUIRED = "ACQUIRED"
    BORN_ON_FARM = "BORN_ON_FARM"
    # Recorded only for the family tree: never lived on the farm, never part of the herd.
    ANCESTOR = "ANCESTOR"


class Animal(Base, TimestampMixin):
    __tablename__ = "animals"
    __table_args__ = (
        UniqueConstraint("farm_id", "ear_tag", name="uq_animals_farm_ear_tag"),
        Index(
            "uq_animals_farm_work_number",
            "farm_id",
            "work_number",
            unique=True,
            postgresql_where=text("work_number IS NOT NULL"),
        ),
        CheckConstraint("species = 'COW'", name="ck_animals_cattle_only"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ear_tag: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    species: Mapped[str] = mapped_column(String(20), nullable=False)
    breed: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sex: Mapped[str | None] = mapped_column(String(20), nullable=True)
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    weight: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # ear_tag is the official national number; work_number the short herd number.
    work_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # Sire known only by a reference (AI bull, semen straw) when not in the family tree.
    father_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    entry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(
        String(30), default=AnimalStatus.ACTIVE.value, nullable=False
    )
    origin: Mapped[str] = mapped_column(
        String(20),
        default=AnimalOrigin.ACQUIRED.value,
        server_default=AnimalOrigin.ACQUIRED.value,
        nullable=False,
    )
    mother_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="SET NULL"), nullable=True
    )
    father_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="SET NULL"), nullable=True
    )
    current_zone_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("farm_zones.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    farm: Mapped[Farm] = relationship(back_populates="animals")
    current_zone: Mapped[FarmZone | None] = relationship(foreign_keys=[current_zone_id])
    esp32_devices: Mapped[list[Esp32Device]] = relationship(
        back_populates="animal", cascade="all, delete-orphan", foreign_keys="Esp32Device.animal_id"
    )


class Esp32Device(Base, TimestampMixin):
    __tablename__ = "esp32_devices"
    __table_args__ = (
        Index(
            "uq_esp32_devices_active_animal",
            "animal_id",
            unique=True,
            postgresql_where=("is_active = true"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="SET NULL"), nullable=True, index=True
    )
    device_identifier: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    serial_number: Mapped[str | None] = mapped_column(String(120), nullable=True)
    mac_address: Mapped[str | None] = mapped_column(String(80), nullable=True)
    device_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    firmware_version: Mapped[str | None] = mapped_column(String(80), nullable=True)
    battery_level: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OFFLINE", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    installed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    animal: Mapped[Animal | None] = relationship(
        back_populates="esp32_devices", foreign_keys=[animal_id]
    )


class MovementType(str, Enum):
    ENTRY = "ENTRY"
    SALE = "SALE"
    CULL = "CULL"  # réforme
    DEATH = "DEATH"


class Movement(Base, TimestampMixin):
    """An animal entering or leaving the herd; leaving movements update its status."""

    __tablename__ = "movements"

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    movement_type: Mapped[str] = mapped_column(String(20), nullable=False)
    occurred_on: Mapped[date] = mapped_column(Date, nullable=False)
    cause: Mapped[str | None] = mapped_column(String(255), nullable=True)
    counterparty: Mapped[str | None] = mapped_column(String(160), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
