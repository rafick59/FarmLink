"""Documents linked to vaccinations, dewormings and screenings (like diagnoses and treatments).

Revision ID: 20260927_0031
Revises: 20260927_0030
Create Date: 2026-09-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260927_0031"
down_revision: str | None = "20260927_0030"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LINKS = (
    ("vaccination_id", "vaccinations"),
    ("deworming_id", "dewormings"),
    ("screening_id", "screenings"),
)


def upgrade() -> None:
    for column, table in LINKS:
        op.add_column("documents", sa.Column(column, postgresql.UUID(as_uuid=True), nullable=True))
        op.create_foreign_key(
            f"fk_documents_{column}_{table}",
            "documents",
            table,
            [column],
            ["id"],
            ondelete="SET NULL",
        )
        op.create_index(f"ix_documents_{column}", "documents", [column])


def downgrade() -> None:
    for column, table in reversed(LINKS):
        op.drop_index(f"ix_documents_{column}", table_name="documents")
        op.drop_constraint(f"fk_documents_{column}_{table}", "documents", type_="foreignkey")
        op.drop_column("documents", column)
