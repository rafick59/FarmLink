"""Veterinary visits and the animals they concern.

Revision ID: 20260926_0022
Revises: 20260926_0021
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0022"
down_revision: str | None = "20260926_0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "vet_visits",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vet_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("planned_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reason", sa.String(length=255), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_vet_visits_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["vet_id"], ["users.id"], name="fk_vet_visits_vet_id_users", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name="fk_vet_visits_created_by_users", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_vet_visits"),
    )
    op.create_index("ix_vet_visits_farm_id", "vet_visits", ["farm_id"])
    op.create_index("ix_vet_visits_planned_for", "vet_visits", ["planned_for"])
    op.create_table(
        "vet_visit_animals",
        sa.Column("visit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["vet_visits.id"],
            name="fk_vet_visit_animals_visit_id_vet_visits",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.id"],
            name="fk_vet_visit_animals_animal_id_animals",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("visit_id", "animal_id", name="pk_vet_visit_animals"),
    )


def downgrade() -> None:
    op.drop_table("vet_visit_animals")
    op.drop_index("ix_vet_visits_planned_for", table_name="vet_visits")
    op.drop_index("ix_vet_visits_farm_id", table_name="vet_visits")
    op.drop_table("vet_visits")
