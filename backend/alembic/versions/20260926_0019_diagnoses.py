"""Veterinary diagnoses; veterinarian verdict and breeder feedback on alerts.

Revision ID: 20260926_0019
Revises: 20260926_0018
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0019"
down_revision: str | None = "20260926_0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DIAGNOSES = (
    "'MASTITIS', 'LAMENESS', 'KETOSIS', 'MILK_FEVER', 'METRITIS', 'PNEUMONIA', "
    "'DIGESTIVE_DISORDER', 'HEAT', 'OTHER', 'FALSE_ALARM'"
)


def upgrade() -> None:
    op.create_table(
        "diagnoses",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("alert_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("vet_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("diagnosed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("diagnosis", sa.String(length=40), nullable=False),
        sa.Column("other_label", sa.String(length=160), nullable=True),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(f"diagnosis IN ({DIAGNOSES})", name="ck_diagnoses_diagnosis"),
        sa.CheckConstraint(
            "severity IN ('MILD', 'MODERATE', 'SEVERE')", name="ck_diagnoses_severity"
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_diagnoses_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"], ["animals.id"], name="fk_diagnoses_animal_id_animals", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["alert_id"], ["alerts.id"], name="fk_diagnoses_alert_id_alerts", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["vet_id"], ["users.id"], name="fk_diagnoses_vet_id_users", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_diagnoses"),
    )
    op.create_index("ix_diagnoses_farm_id", "diagnoses", ["farm_id"])
    op.create_index("ix_diagnoses_animal_id", "diagnoses", ["animal_id"])
    op.create_index("ix_diagnoses_alert_id", "diagnoses", ["alert_id"])

    op.add_column("alerts", sa.Column("vet_verdict", sa.String(length=20), nullable=True))
    op.add_column("alerts", sa.Column("farmer_feedback", sa.String(length=20), nullable=True))
    op.add_column(
        "alerts",
        sa.Column(
            "feedback_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL", name="fk_alerts_feedback_by_users"),
            nullable=True,
        ),
    )
    op.add_column("alerts", sa.Column("feedback_at", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint(
        "ck_alerts_vet_verdict",
        "alerts",
        "vet_verdict IS NULL OR vet_verdict IN ('CONFIRMED', 'REJECTED')",
    )
    op.create_check_constraint(
        "ck_alerts_farmer_feedback",
        "alerts",
        "farmer_feedback IS NULL OR farmer_feedback IN ('TRUE_ALERT', 'FALSE_ALARM')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_alerts_farmer_feedback", "alerts", type_="check")
    op.drop_constraint("ck_alerts_vet_verdict", "alerts", type_="check")
    op.drop_column("alerts", "feedback_at")
    op.drop_column("alerts", "feedback_by")
    op.drop_column("alerts", "farmer_feedback")
    op.drop_column("alerts", "vet_verdict")
    op.drop_index("ix_diagnoses_alert_id", table_name="diagnoses")
    op.drop_index("ix_diagnoses_animal_id", table_name="diagnoses")
    op.drop_index("ix_diagnoses_farm_id", table_name="diagnoses")
    op.drop_table("diagnoses")
