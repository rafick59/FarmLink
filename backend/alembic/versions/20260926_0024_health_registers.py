"""Health registers: vaccinations, dewormings, screenings, clinical exams,
mastitis and lameness records.

Revision ID: 20260926_0024
Revises: 20260926_0023
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0024"
down_revision: str | None = "20260926_0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _register(name: str, *columns: sa.Column, checks: Sequence[tuple[str, str]] = ()) -> None:
    op.create_table(
        name,
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("recorded_role", sa.String(length=30), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        *columns,
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        *(sa.CheckConstraint(condition, name=check) for check, condition in checks),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name=f"fk_{name}_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"], ["animals.id"], name=f"fk_{name}_animal_id_animals", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"], ["users.id"], name=f"fk_{name}_recorded_by_users", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=f"pk_{name}"),
    )
    op.create_index(f"ix_{name}_farm_id", name, ["farm_id"])
    op.create_index(f"ix_{name}_animal_id", name, ["animal_id"])


TABLES = (
    "vaccinations",
    "dewormings",
    "screenings",
    "clinical_exams",
    "mastitis_records",
    "lameness_records",
)


def upgrade() -> None:
    _register(
        "vaccinations",
        sa.Column("administered_on", sa.Date(), nullable=False),
        sa.Column("vaccine", sa.String(length=160), nullable=False),
        sa.Column("disease", sa.String(length=160), nullable=True),
        sa.Column("batch_number", sa.String(length=80), nullable=True),
        sa.Column("dose", sa.String(length=80), nullable=True),
        sa.Column("booster_due_on", sa.Date(), nullable=True),
    )
    _register(
        "dewormings",
        sa.Column("administered_on", sa.Date(), nullable=False),
        sa.Column("product", sa.String(length=160), nullable=False),
        sa.Column("dose", sa.String(length=80), nullable=True),
        sa.Column("next_due_on", sa.Date(), nullable=True),
    )
    _register(
        "screenings",
        sa.Column("tested_on", sa.Date(), nullable=False),
        sa.Column("disease", sa.String(length=120), nullable=False),
        sa.Column("sample_type", sa.String(length=60), nullable=True),
        sa.Column("result", sa.String(length=20), nullable=False),
        sa.Column("laboratory", sa.String(length=160), nullable=True),
        checks=[("result", "result IN ('PENDING', 'NEGATIVE', 'POSITIVE', 'DOUBTFUL')")],
    )
    _register(
        "clinical_exams",
        sa.Column("examined_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("temperature_c", sa.Float(), nullable=True),
        sa.Column("heart_rate_bpm", sa.Integer(), nullable=True),
        sa.Column("respiratory_rate", sa.Integer(), nullable=True),
        sa.Column("weight_kg", sa.Float(), nullable=True),
        sa.Column("body_condition_score", sa.Float(), nullable=True),
        checks=[
            (
                "has_a_measure",
                "num_nonnulls(temperature_c, heart_rate_bpm, respiratory_rate, weight_kg, "
                "body_condition_score) > 0",
            )
        ],
    )
    _register(
        "mastitis_records",
        sa.Column("detected_on", sa.Date(), nullable=False),
        sa.Column("quarter", sa.String(length=2), nullable=False),
        sa.Column("cmt_score", sa.String(length=1), nullable=True),
        sa.Column("germ", sa.String(length=120), nullable=True),
        sa.Column("clinical", sa.Boolean(), nullable=False),
        checks=[
            ("quarter", "quarter IN ('FL', 'FR', 'RL', 'RR')"),
            ("cmt_score", "cmt_score IS NULL OR cmt_score IN ('N', 'T', '1', '2', '3')"),
        ],
    )
    _register(
        "lameness_records",
        sa.Column("observed_on", sa.Date(), nullable=False),
        sa.Column("limb", sa.String(length=2), nullable=False),
        sa.Column("lesion", sa.String(length=120), nullable=True),
        sa.Column("trimmed", sa.Boolean(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        checks=[
            ("limb", "limb IN ('FL', 'FR', 'HL', 'HR')"),
            ("score", "score BETWEEN 1 AND 5"),
        ],
    )


def downgrade() -> None:
    for name in reversed(TABLES):
        op.drop_index(f"ix_{name}_animal_id", table_name=name)
        op.drop_index(f"ix_{name}_farm_id", table_name=name)
        op.drop_table(name)
