"""Animal record: work number, off-farm sire reference, entry date; herd movements.

Revision ID: 20260926_0023
Revises: 20260926_0022
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0023"
down_revision: str | None = "20260926_0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("animals", sa.Column("work_number", sa.String(length=40), nullable=True))
    op.add_column("animals", sa.Column("father_ref", sa.String(length=120), nullable=True))
    op.add_column("animals", sa.Column("entry_date", sa.Date(), nullable=True))
    # Existing herd animals: born here → birth date; bought → the day they were recorded.
    op.execute(
        "UPDATE animals SET entry_date = CASE "
        "WHEN origin = 'BORN_ON_FARM' THEN birth_date "
        "ELSE (created_at AT TIME ZONE 'Africa/Tunis')::date END "
        "WHERE origin <> 'ANCESTOR'"
    )
    op.create_index(
        "uq_animals_farm_work_number",
        "animals",
        ["farm_id", "work_number"],
        unique=True,
        postgresql_where=sa.text("work_number IS NOT NULL"),
    )

    op.create_table(
        "movements",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("movement_type", sa.String(length=20), nullable=False),
        sa.Column("occurred_on", sa.Date(), nullable=False),
        sa.Column("cause", sa.String(length=255), nullable=True),
        sa.Column("counterparty", sa.String(length=160), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "movement_type IN ('ENTRY', 'SALE', 'CULL', 'DEATH')", name="ck_movements_type"
        ),
        sa.CheckConstraint(
            "movement_type <> 'DEATH' OR cause IS NOT NULL", name="ck_movements_death_cause"
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_movements_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"], ["animals.id"], name="fk_movements_animal_id_animals", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"],
            ["users.id"],
            name="fk_movements_recorded_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_movements"),
    )
    op.create_index("ix_movements_farm_id", "movements", ["farm_id"])
    op.create_index("ix_movements_animal_id", "movements", ["animal_id"])


def downgrade() -> None:
    op.drop_index("ix_movements_animal_id", table_name="movements")
    op.drop_index("ix_movements_farm_id", table_name="movements")
    op.drop_table("movements")
    op.drop_index("uq_animals_farm_work_number", table_name="animals")
    op.drop_column("animals", "entry_date")
    op.drop_column("animals", "father_ref")
    op.drop_column("animals", "work_number")
