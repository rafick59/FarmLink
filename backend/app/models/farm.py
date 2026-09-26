from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from geoalchemy2 import Geometry
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, String, UniqueConstraint, func, true
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, uuid_pk

if TYPE_CHECKING:
    from app.models.animal import Animal
    from app.models.infrastructure import LoRaGateway
    from app.models.user import User
    from app.models.zone import FarmZone


class FarmStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    ARCHIVED = "archived"


class Farm(Base, TimestampMixin):
    __tablename__ = "farms"

    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    owner_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    region: Mapped[str | None] = mapped_column(String(120), nullable=True)
    country: Mapped[str | None] = mapped_column(String(120), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    area_hectares: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default=FarmStatus.ACTIVE.value, nullable=False)
    # The admin stops every notification of the farm until switched back on.
    notifications_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    boundary: Mapped[object] = mapped_column(
        Geometry("POLYGON", srid=4326, spatial_index=False), nullable=False
    )

    user_permissions: Mapped[list[UserFarmPermission]] = relationship(
        back_populates="farm", cascade="all, delete-orphan"
    )
    zones: Mapped[list[FarmZone]] = relationship(
        back_populates="farm", cascade="all, delete-orphan"
    )
    lora_gateways: Mapped[list[LoRaGateway]] = relationship(
        back_populates="farm", cascade="all, delete-orphan"
    )
    animals: Mapped[list[Animal]] = relationship(
        back_populates="farm", cascade="all, delete-orphan"
    )


class UserFarmPermission(Base, TimestampMixin):
    """Membership of an account in a farm; an account may belong to several farms."""

    __tablename__ = "farm_members"
    __table_args__ = (UniqueConstraint("user_id", "farm_id", name="uq_farm_members_user_farm"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role_name: Mapped[str] = mapped_column(String(50), nullable=False)
    can_view: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_manage_farm: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_manage_users: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_manage_infrastructure: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_create_zones: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_manage_animals: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_record_animal_data: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_manage_health: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    invited_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    # The admin stops this member's notifications until switched back on.
    notifications_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )

    user: Mapped[User] = relationship(back_populates="farm_permissions", foreign_keys=[user_id])
    farm: Mapped[Farm] = relationship(back_populates="user_permissions")
