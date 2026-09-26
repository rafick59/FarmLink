"""Treatments with milk and meat withdrawal periods.

Revision ID: 20260926_0020
Revises: 20260926_0019
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0020"
down_revision: str | None = "20260926_0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROUTES = (
    "'ORAL', 'INTRAMUSCULAR', 'INTRAVENOUS', 'SUBCUTANEOUS', 'INTRAMAMMARY', "
    "'INTRAUTERINE', 'TOPICAL', 'OTHER'"
)


def upgrade() -> None:
    op.create_table(
        "treatments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("diagnosis_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("vet_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("product", sa.String(length=160), nullable=False),
        sa.Column("route", sa.String(length=20), nullable=False),
        sa.Column("dose", sa.String(length=80), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("milk_withdrawal_days", sa.Integer(), nullable=False),
        sa.Column("meat_withdrawal_days", sa.Integer(), nullable=False),
        sa.Column("milk_free_on", sa.Date(), nullable=False),
        sa.Column("meat_free_on", sa.Date(), nullable=False),
        sa.Column("verified_by_vet", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(f"route IN ({ROUTES})", name="ck_treatments_route"),
        sa.CheckConstraint("end_date >= start_date", name="ck_treatments_dates"),
        sa.CheckConstraint(
            "milk_withdrawal_days >= 0 AND meat_withdrawal_days >= 0",
            name="ck_treatments_withdrawal_days",
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_treatments_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.id"],
            name="fk_treatments_animal_id_animals",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["diagnosis_id"],
            ["diagnoses.id"],
            name="fk_treatments_diagnosis_id_diagnoses",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["vet_id"], ["users.id"], name="fk_treatments_vet_id_users", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"],
            ["users.id"],
            name="fk_treatments_recorded_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_treatments"),
    )
    op.create_index("ix_treatments_farm_id", "treatments", ["farm_id"])
    op.create_index("ix_treatments_animal_id", "treatments", ["animal_id"])
    op.create_index("ix_treatments_milk_free_on", "treatments", ["milk_free_on"])
    op.create_index("ix_treatments_meat_free_on", "treatments", ["meat_free_on"])


def downgrade() -> None:
    op.drop_index("ix_treatments_meat_free_on", table_name="treatments")
    op.drop_index("ix_treatments_milk_free_on", table_name="treatments")
    op.drop_index("ix_treatments_animal_id", table_name="treatments")
    op.drop_index("ix_treatments_farm_id", table_name="treatments")
    op.drop_table("treatments")
