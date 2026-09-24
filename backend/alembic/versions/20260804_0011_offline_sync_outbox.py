"""Add durable farm-to-cloud synchronization queues.

Revision ID: 20260804_0011
Revises: 20260803_0010
Create Date: 2026-08-04
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20260804_0011"
down_revision = "20260803_0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sync_outbox",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("site_id", sa.String(length=80), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_sync_outbox_site_id", "sync_outbox", ["site_id"])
    op.create_index("ix_sync_outbox_farm_id", "sync_outbox", ["farm_id"])
    op.create_index("ix_sync_outbox_event_type", "sync_outbox", ["event_type"])
    op.create_index(
        "ix_sync_outbox_pending",
        "sync_outbox",
        ["occurred_at"],
        postgresql_where=sa.text("synced_at IS NULL"),
    )

    op.create_table(
        "cloud_sync_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("site_id", sa.String(length=80), nullable=False),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_cloud_sync_events_site_id", "cloud_sync_events", ["site_id"])
    op.create_index("ix_cloud_sync_events_farm_id", "cloud_sync_events", ["farm_id"])
    op.create_index("ix_cloud_sync_events_event_type", "cloud_sync_events", ["event_type"])


def downgrade() -> None:
    op.drop_table("cloud_sync_events")
    op.drop_table("sync_outbox")
