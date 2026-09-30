"""Background image of the farm map (versions, each with its setting on the map).

Revision ID: 20260930_0034
Revises: 20260927_0033
Create Date: 2026-09-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260930_0034"
down_revision: str | None = "20260927_0033"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "map_backgrounds",
        sa.Column("id", uuid, nullable=False),
        sa.Column("farm_id", uuid, nullable=False),
        sa.Column("file_hash", sa.String(length=64), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("calibration", postgresql.JSONB(), nullable=True),
        sa.Column("exif_gps", postgresql.JSONB(), nullable=True),
        sa.Column("gimbal_pitch", sa.Float(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by", uuid, nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_map_backgrounds_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name="fk_map_backgrounds_created_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_map_backgrounds"),
    )
    op.create_index(
        "ix_map_backgrounds_farm_created", "map_backgrounds", ["farm_id", "created_at"]
    )
    op.create_index(
        "uq_map_backgrounds_farm_active",
        "map_backgrounds",
        ["farm_id"],
        unique=True,
        postgresql_where=sa.text("is_active"),
    )


def downgrade() -> None:
    op.drop_index("uq_map_backgrounds_farm_active", table_name="map_backgrounds")
    op.drop_index("ix_map_backgrounds_farm_created", table_name="map_backgrounds")
    op.drop_table("map_backgrounds")
