"""Record animal intake age and the account that created the animal.

Revision ID: 20260803_0009
Revises: 20260803_0008
Create Date: 2026-08-03
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20260803_0009"
down_revision = "20260803_0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("animals", sa.Column("age_months", sa.Integer(), nullable=True))
    op.add_column("animals", sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        "fk_animals_created_by_users",
        "animals",
        "users",
        ["created_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_animals_created_by", "animals", ["created_by"])


def downgrade() -> None:
    op.drop_index("ix_animals_created_by", table_name="animals")
    op.drop_constraint("fk_animals_created_by_users", "animals", type_="foreignkey")
    op.drop_column("animals", "created_by")
    op.drop_column("animals", "age_months")
