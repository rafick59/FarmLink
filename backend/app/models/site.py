from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, uuid_pk

if TYPE_CHECKING:
    from app.models.farm import Farm
    from app.models.user import User


class FarmSite(Base, TimestampMixin):
    """Identifies the one farm served by this on-site installation."""

    __tablename__ = "farm_sites"

    id: Mapped[uuid.UUID] = uuid_pk()
    site_key: Mapped[str] = mapped_column(
        String(80), unique=True, nullable=False, default="local"
    )
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False
    )
    configured_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    farm: Mapped[Farm] = relationship()
    administrator: Mapped[User | None] = relationship()
