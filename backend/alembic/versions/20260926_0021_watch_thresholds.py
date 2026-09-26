"""Reinforced veterinary watch and configurable health thresholds.

Revision ID: 20260926_0021
Revises: 20260926_0020
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0021"
down_revision: str | None = "20260926_0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    ]


def upgrade() -> None:
    op.create_table(
        "animal_watch",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vet_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("until", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("sensitivity_pct", sa.Integer(), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_by", postgresql.UUID(as_uuid=True), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            "sensitivity_pct BETWEEN 100 AND 200", name="ck_animal_watch_sensitivity_pct"
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_animal_watch_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.id"],
            name="fk_animal_watch_animal_id_animals",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["vet_id"], ["users.id"], name="fk_animal_watch_vet_id_users", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["ended_by"], ["users.id"], name="fk_animal_watch_ended_by_users", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_animal_watch"),
    )
    op.create_index("ix_animal_watch_farm_id", "animal_watch", ["farm_id"])
    op.create_index("ix_animal_watch_animal_id", "animal_watch", ["animal_id"])

    op.create_table(
        "health_thresholds",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("rule", sa.String(length=60), nullable=False),
        sa.Column("value", sa.Float(), nullable=False),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        *_timestamps(),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_health_thresholds_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.id"],
            name="fk_health_thresholds_animal_id_animals",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
            name="fk_health_thresholds_updated_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_health_thresholds"),
    )
    op.create_index(
        "uq_health_thresholds_farm_rule",
        "health_thresholds",
        ["farm_id", "rule"],
        unique=True,
        postgresql_where=sa.text("animal_id IS NULL"),
    )
    op.create_index(
        "uq_health_thresholds_animal_rule",
        "health_thresholds",
        ["animal_id", "rule"],
        unique=True,
        postgresql_where=sa.text("animal_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_health_thresholds_animal_rule", table_name="health_thresholds")
    op.drop_index("uq_health_thresholds_farm_rule", table_name="health_thresholds")
    op.drop_table("health_thresholds")
    op.drop_index("ix_animal_watch_animal_id", table_name="animal_watch")
    op.drop_index("ix_animal_watch_farm_id", table_name="animal_watch")
    op.drop_table("animal_watch")
