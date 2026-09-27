"""Sectors of a farm (where the cameras are placed).

Revision ID: 20260927_0033
Revises: 20260927_0032
Create Date: 2026-09-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260927_0033"
down_revision: str | None = "20260927_0032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "sectors",
        sa.Column("id", uuid, nullable=False),
        sa.Column("farm_id", uuid, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_by", uuid, nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_sectors_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name="fk_sectors_created_by_users", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_sectors"),
        sa.UniqueConstraint("farm_id", "name", name="uq_sectors_farm_name"),
    )
    op.create_index("ix_sectors_farm_id", "sectors", ["farm_id"])


def downgrade() -> None:
    op.drop_index("ix_sectors_farm_id", table_name="sectors")
    op.drop_table("sectors")
