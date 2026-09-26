"""Index the modification journal by farm and date (calendar months).

Revision ID: 20260926_0027
Revises: 20260926_0026
Create Date: 2026-09-26
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20260926_0027"
down_revision: str | None = "20260926_0026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_audit_logs_farm_created", "audit_logs", ["farm_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_audit_logs_farm_created", table_name="audit_logs")
