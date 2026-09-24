"""Preserve queued cloud events if a local farm is removed.

Revision ID: 20260804_0012
Revises: 20260804_0011
Create Date: 2026-08-04
"""

from alembic import op

revision = "20260804_0012"
down_revision = "20260804_0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("fk_sync_outbox_farm_id_farms", "sync_outbox", type_="foreignkey")
    op.create_foreign_key(
        "fk_sync_outbox_farm_id_farms",
        "sync_outbox",
        "farms",
        ["farm_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_sync_outbox_farm_id_farms", "sync_outbox", type_="foreignkey")
    op.create_foreign_key(
        "fk_sync_outbox_farm_id_farms",
        "sync_outbox",
        "farms",
        ["farm_id"],
        ["id"],
        ondelete="CASCADE",
    )
