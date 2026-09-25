"""Describe animals by their birth date instead of an intake age.

The intake age (age_months, recorded when the animal joined the farm) is converted
into a birth date before the column is dropped, so no information is lost.

Revision ID: 20260925_0015
Revises: 20260804_0014
Create Date: 2026-09-25
"""

import sqlalchemy as sa

from alembic import op

revision = "20260925_0015"
down_revision = "20260804_0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE animals
        SET birth_date = (
            (created_at AT TIME ZONE 'Africa/Tunis')::date - make_interval(months => age_months)
        )::date
        WHERE birth_date IS NULL AND age_months IS NOT NULL
        """
    )
    op.drop_column("animals", "age_months")


def downgrade() -> None:
    op.add_column("animals", sa.Column("age_months", sa.Integer(), nullable=True))
    op.execute(
        """
        UPDATE animals
        SET age_months = (
            EXTRACT(YEAR FROM age((created_at AT TIME ZONE 'Africa/Tunis')::date, birth_date)) * 12
            + EXTRACT(MONTH FROM age((created_at AT TIME ZONE 'Africa/Tunis')::date, birth_date))
        )::int
        WHERE birth_date IS NOT NULL
        """
    )
