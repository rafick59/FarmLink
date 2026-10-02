from __future__ import annotations

import uuid

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, uuid_pk


class Sector(Base, TimestampMixin):
    """A part of the farm the owner names (« Bâtiment A », « Parcours nord »…).

    A sector lies in one zone of the farm map (a zone holds several sectors: zone
    « Étable » → « Bâtiment A », « Bâtiment B »). The cameras (farmlink-camera-service)
    are placed in a sector; that service keeps the cameras, FarmLink keeps the sectors.
    """

    __tablename__ = "sectors"
    __table_args__ = (UniqueConstraint("farm_id", "name", name="uq_sectors_farm_name"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The zone it lies in (a zone holding sectors is not deleted).
    zone_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("farm_zones.id", ondelete="RESTRICT", name="fk_sectors_zone_id"),
        nullable=True,
        index=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
