"""A map zone may belong to one sector of its farm (optional).

Revision ID: 20261001_0035
Revises: 20260930_0034
Create Date: 2026-10-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261001_0035"
down_revision: str | None = "20260930_0034"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "farm_zones", sa.Column("sector_id", postgresql.UUID(as_uuid=True), nullable=True)
    )
    # A sector holding zones is not deleted (the zones keep their sector).
    op.create_foreign_key(
        "fk_farm_zones_sector_id",
        "farm_zones",
        "sectors",
        ["sector_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_farm_zones_sector_id", "farm_zones", ["sector_id"])


def downgrade() -> None:
    op.drop_index("ix_farm_zones_sector_id", table_name="farm_zones")
    op.drop_constraint("fk_farm_zones_sector_id", "farm_zones", type_="foreignkey")
    op.drop_column("farm_zones", "sector_id")
