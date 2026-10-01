from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from geoalchemy2 import Geometry
from sqlalchemy import Boolean, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, uuid_pk

if TYPE_CHECKING:
    from app.models.farm import Farm


class FarmZone(Base, TimestampMixin):
    __tablename__ = "farm_zones"
    __table_args__ = (UniqueConstraint("farm_id", "name", name="uq_farm_zones_farm_name"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    zone_type: Mapped[str] = mapped_column(String(40), default="OTHER", nullable=False)
    is_restricted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    entry_alert_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    exit_alert_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The sector of the farm it belongs to (optional, one at most).
    sector_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sectors.id", ondelete="RESTRICT", name="fk_farm_zones_sector_id"),
        nullable=True,
        index=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    boundary: Mapped[object] = mapped_column(
        Geometry("POLYGON", srid=4326, spatial_index=False), nullable=False
    )

    farm: Mapped[Farm] = relationship(back_populates="zones")
