"""Allow LoRa gateways to be positioned independently within a farm.

Revision ID: 20260803_0010
Revises: 20260803_0009
Create Date: 2026-08-03
"""

from alembic import op


revision = "20260803_0010"
down_revision = "20260803_0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS lora_zone_must_match_farm ON lora_gateways")
    op.execute("DROP FUNCTION IF EXISTS enforce_lora_zone_belongs_to_farm()")
    op.drop_constraint("fk_lora_gateways_zone_id", "lora_gateways", type_="foreignkey")
    op.alter_column("lora_gateways", "zone_id", nullable=True)
    op.create_foreign_key(
        "fk_lora_gateways_zone_id",
        "lora_gateways",
        "farm_zones",
        ["zone_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    raise RuntimeError("Restoring mandatory zone-specific LoRa gateways is not supported")
