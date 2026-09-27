"""Author and veterinary signature on a diagnosis.

An owner or an administrator may now record a diagnosis; only a veterinarian's
entry counts as verified, exactly like treatments. Existing rows were all written
by a veterinarian, so they keep verified_by_vet = true.

Revision ID: 20260927_0027
Revises: 20260926_0026
Create Date: 2026-09-27
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20260927_0027"
down_revision: str | None = "20260926_0026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "diagnoses",
        sa.Column("recorded_by", sa.dialects.postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_diagnoses_recorded_by_users",
        "diagnoses",
        "users",
        ["recorded_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column(
        "diagnoses",
        sa.Column("verified_by_vet", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    # Every diagnosis recorded so far came from a veterinarian.
    op.execute("UPDATE diagnoses SET recorded_by = vet_id WHERE recorded_by IS NULL")
    op.alter_column("diagnoses", "verified_by_vet", server_default=sa.false())


def downgrade() -> None:
    op.drop_constraint("fk_diagnoses_recorded_by_users", "diagnoses", type_="foreignkey")
    op.drop_column("diagnoses", "verified_by_vet")
    op.drop_column("diagnoses", "recorded_by")
