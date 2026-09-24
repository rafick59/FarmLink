"""require a zone for every farm and locate LoRa gateways by zone

Revision ID: 20260803_0006
Revises: 20260803_0005
Create Date: 2026-08-03
"""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20260803_0006"
down_revision = "20260803_0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing farms become structurally valid before the deferred guard is enabled.
    # Reusing the farm boundary is safe for the legacy demonstration data; all newly
    # created farms must submit deliberate zone polygons through the API.
    op.execute(
        """
        INSERT INTO farm_zones (
            farm_id, name, code, zone_type, is_restricted,
            entry_alert_enabled, exit_alert_enabled, boundary
        )
        SELECT
            farm.id,
            'Main operating zone',
            left(farm.code || '-MAIN', 60),
            'OTHER',
            false,
            true,
            true,
            farm.boundary
        FROM farms AS farm
        WHERE NOT EXISTS (
            SELECT 1 FROM farm_zones AS zone WHERE zone.farm_id = farm.id
        )
        """
    )

    op.add_column(
        "lora_gateways",
        sa.Column("zone_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.execute(
        """
        UPDATE lora_gateways AS gateway
        SET zone_id = (
            SELECT zone.id
            FROM farm_zones AS zone
            WHERE zone.farm_id = gateway.farm_id
            ORDER BY zone.created_at, zone.id
            LIMIT 1
        )
        WHERE gateway.zone_id IS NULL
        """
    )
    # Earlier migrations use deferred topology triggers on this table. Flush those
    # events before changing the table definition in the same transaction.
    op.execute("SET CONSTRAINTS ALL IMMEDIATE")
    op.alter_column("lora_gateways", "zone_id", nullable=False)
    op.create_foreign_key(
        "fk_lora_gateways_zone_id",
        "lora_gateways",
        "farm_zones",
        ["zone_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_lora_gateways_zone_id", "lora_gateways", ["zone_id"])

    op.execute(
        """
        CREATE FUNCTION enforce_farm_has_zone() RETURNS trigger AS $$
        DECLARE
            target_farm_id uuid;
        BEGIN
            target_farm_id := CASE
                WHEN TG_TABLE_NAME = 'farms' THEN CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END
                WHEN TG_OP = 'DELETE' THEN OLD.farm_id
                ELSE NEW.farm_id
            END;

            IF EXISTS (SELECT 1 FROM farms WHERE id = target_farm_id)
                AND NOT EXISTS (SELECT 1 FROM farm_zones WHERE farm_id = target_farm_id) THEN
                RAISE EXCEPTION 'A farm must have at least one zone';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE FUNCTION enforce_lora_zone_belongs_to_farm() RETURNS trigger AS $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1
                FROM farm_zones
                WHERE id = NEW.zone_id AND farm_id = NEW.farm_id
            ) THEN
                RAISE EXCEPTION 'A LoRa gateway must be assigned to a zone in the same farm';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER farms_require_zone
        AFTER INSERT ON farms DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_farm_has_zone()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER zone_changes_keep_farms_covered
        AFTER INSERT OR UPDATE OR DELETE ON farm_zones DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_farm_has_zone()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER lora_zone_must_match_farm
        AFTER INSERT OR UPDATE OF farm_id, zone_id ON lora_gateways
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_lora_zone_belongs_to_farm()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS lora_zone_must_match_farm ON lora_gateways")
    op.execute("DROP TRIGGER IF EXISTS zone_changes_keep_farms_covered ON farm_zones")
    op.execute("DROP TRIGGER IF EXISTS farms_require_zone ON farms")
    op.execute("DROP FUNCTION IF EXISTS enforce_lora_zone_belongs_to_farm()")
    op.execute("DROP FUNCTION IF EXISTS enforce_farm_has_zone()")
    op.drop_index("ix_lora_gateways_zone_id", table_name="lora_gateways")
    op.drop_constraint("fk_lora_gateways_zone_id", "lora_gateways", type_="foreignkey")
    op.drop_column("lora_gateways", "zone_id")
