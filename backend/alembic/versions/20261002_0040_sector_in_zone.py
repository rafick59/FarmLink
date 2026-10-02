"""A zone holds sectors (zone « Étable » → « Bâtiment A », « Bâtiment B »): the link is turned.

Before: a zone could belong to one sector. Now: a sector lies in one zone. An existing link
(zone → sector) is copied the other way when the sector had a single zone; downgrade copies
it back. A zone holding sectors is not deleted.

Revision ID: 20261002_0040
Revises: 20261002_0039
Create Date: 2026-10-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261002_0040"
down_revision: str | None = "20261002_0039"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sectors", sa.Column("zone_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        "fk_sectors_zone_id", "sectors", "farm_zones", ["zone_id"], ["id"], ondelete="RESTRICT"
    )
    op.create_index("ix_sectors_zone_id", "sectors", ["zone_id"])
    op.execute(
        """
        UPDATE sectors AS s SET zone_id = z.id
        FROM farm_zones AS z
        WHERE z.sector_id = s.id
          AND (SELECT count(*) FROM farm_zones AS other WHERE other.sector_id = s.id) = 1
        """
    )
    op.drop_index("ix_farm_zones_sector_id", table_name="farm_zones")
    op.drop_constraint("fk_farm_zones_sector_id", "farm_zones", type_="foreignkey")
    op.drop_column("farm_zones", "sector_id")


def downgrade() -> None:
    op.add_column(
        "farm_zones", sa.Column("sector_id", postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.create_foreign_key(
        "fk_farm_zones_sector_id",
        "farm_zones",
        "sectors",
        ["sector_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_farm_zones_sector_id", "farm_zones", ["sector_id"])
    # A zone keeps one of its sectors (the first by name): the old link held only one.
    op.execute(
        """
        UPDATE farm_zones AS z SET sector_id = (
            SELECT s.id FROM sectors AS s WHERE s.zone_id = z.id ORDER BY s.name LIMIT 1
        )
        """
    )
    op.drop_index("ix_sectors_zone_id", table_name="sectors")
    op.drop_constraint("fk_sectors_zone_id", "sectors", type_="foreignkey")
    op.drop_column("sectors", "zone_id")
