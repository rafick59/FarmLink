"""Enforce one farm assignment per ordinary account.

Revision ID: 20260804_0014
Revises: 20260804_0013
Create Date: 2026-08-04
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20260804_0014"
down_revision: str | None = "20260804_0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Earlier demo data allowed the same account to be assigned to several farms.
    # Prefer the farm configured for this local server; otherwise preserve the
    # account's oldest assignment. Real farm, user, animal, and device records are
    # not removed.
    op.execute(
        """
        WITH ranked AS (
            SELECT
                uf.id,
                row_number() OVER (
                    PARTITION BY uf.user_id
                    ORDER BY
                        CASE WHEN uf.farm_id = (
                            SELECT farm_id
                            FROM farm_sites
                            ORDER BY updated_at DESC
                            LIMIT 1
                        ) THEN 0 ELSE 1 END,
                        uf.created_at,
                        uf.id
                ) AS assignment_rank
            FROM user_farms AS uf
        )
        DELETE FROM user_farms
        WHERE id IN (
            SELECT id FROM ranked WHERE assignment_rank > 1
        )
        """
    )
    op.create_unique_constraint("uq_user_farms_user", "user_farms", ["user_id"])


def downgrade() -> None:
    op.drop_constraint("uq_user_farms_user", "user_farms", type_="unique")
