from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, uuid_pk


class MapBackground(Base, TimestampMixin):
    """One version of the farm map's background image (plan, drone photo) and its setting
    on the map. The last MAP_BACKGROUND_KEEP versions are kept; one is active.

    calibration = {"points": [{"image": [x, y], "map": [lon, lat]} × 4], "opacity": 0.85}:
    4 points of the image (pixels) and where they fall on the map (a homography).
    """

    __tablename__ = "map_backgrounds"
    __table_args__ = (
        Index("ix_map_backgrounds_farm_created", "farm_id", "created_at"),
        # One active version per farm.
        Index(
            "uq_map_backgrounds_farm_active",
            "farm_id",
            unique=True,
            postgresql_where=text("is_active"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False
    )
    file_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    calibration: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    # Read from the sent file before its metadata was removed (pre-positioning, warning).
    exif_gps: Mapped[dict[str, float] | None] = mapped_column(JSONB, nullable=True)
    gimbal_pitch: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
