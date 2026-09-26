"""Reproduction: sire reference for inseminations; milk: somatic cell count.

Revision ID: 20260926_0025
Revises: 20260926_0024
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20260926_0025"
down_revision: str | None = "20260926_0024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "reproduction_events", sa.Column("sire_ref", sa.String(length=120), nullable=True)
    )
    op.create_index(
        "ix_reproduction_events_animal_occurred",
        "reproduction_events",
        ["animal_id", "occurred_at"],
    )
    # Somatic cell count, in thousands of cells per mL.
    op.add_column("milk_productions", sa.Column("somatic_cell_count", sa.Integer(), nullable=True))
    op.create_check_constraint(
        "scc_positive", "milk_productions", "somatic_cell_count IS NULL OR somatic_cell_count >= 0"
    )


def downgrade() -> None:
    op.drop_constraint("scc_positive", "milk_productions", type_="check")
    op.drop_column("milk_productions", "somatic_cell_count")
    op.drop_index("ix_reproduction_events_animal_occurred", table_name="reproduction_events")
    op.drop_column("reproduction_events", "sire_ref")
