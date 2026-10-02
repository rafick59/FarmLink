"""The owner shown on each farm is always one of its active owners (the latest named).

Data fix: a farm whose shown owner is not an active owner member takes its most recently
named active owner, or none (name cleared). Downgrade leaves the data as it is: the
previous values are in backups/farmlink-avant-proprietaires-*.dump.

Revision ID: 20261002_0039
Revises: 20261002_0038
Create Date: 2026-10-02
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20261002_0039"
down_revision: str | None = "20261002_0038"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE farms AS f
        SET owner_id = latest.user_id, owner_name = latest.full_name
        FROM (
            SELECT DISTINCT ON (m.farm_id) m.farm_id, m.user_id, u.full_name
            FROM farm_members AS m JOIN users AS u ON u.id = m.user_id
            WHERE m.role_name = 'FARM_OWNER' AND m.active
            ORDER BY m.farm_id, m.created_at DESC
        ) AS latest
        WHERE latest.farm_id = f.id
          AND NOT EXISTS (
              SELECT 1 FROM farm_members AS current
              WHERE current.farm_id = f.id AND current.user_id = f.owner_id
                AND current.role_name = 'FARM_OWNER' AND current.active
          )
        """
    )
    op.execute(
        """
        UPDATE farms AS f SET owner_id = NULL, owner_name = NULL
        WHERE NOT EXISTS (
            SELECT 1 FROM farm_members AS m
            WHERE m.farm_id = f.id AND m.role_name = 'FARM_OWNER' AND m.active
        )
        """
    )


def downgrade() -> None:
    pass  # a data correction: restore the backup to go back
