"""add spatial farm topology

Revision ID: 20260803_0002
Revises: 20260802_0001
Create Date: 2026-08-03
"""

from __future__ import annotations

import sqlalchemy as sa
from geoalchemy2 import Geometry
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20260803_0002"
down_revision = "20260802_0001"
branch_labels = None
depends_on = None


def timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    ]


def uuid_pk() -> sa.Column:
    return sa.Column(
        "id",
        postgresql.UUID(as_uuid=True),
        server_default=sa.text("gen_random_uuid()"),
        nullable=False,
    )


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

    # The first three local demo farms predate spatial boundaries. Give every legacy
    # record a separate small polygon before making the geometry mandatory.
    op.execute(
        """
        ALTER TABLE farms
        ALTER COLUMN boundary TYPE geometry(POLYGON, 4326)
        USING CASE
            WHEN boundary IS NULL OR btrim(boundary) = '' THEN NULL
            ELSE ST_SetSRID(ST_GeomFromGeoJSON(boundary), 4326)
        END
        """
    )
    op.execute(
        """
        WITH ranked_farms AS (
            SELECT id, row_number() OVER (ORDER BY created_at, id) AS ordinal
            FROM farms
            WHERE boundary IS NULL
        )
        UPDATE farms AS farm
        SET boundary = ST_SetSRID(
            ST_MakeEnvelope(
                10.10 + ranked_farms.ordinal * 0.025,
                36.78,
                10.115 + ranked_farms.ordinal * 0.025,
                36.795,
                4326
            ),
            4326
        )
        FROM ranked_farms
        WHERE farm.id = ranked_farms.id
        """
    )
    op.alter_column("farms", "boundary", nullable=False)
    op.create_check_constraint(
        "ck_farms_boundary_valid",
        "farms",
        "ST_IsValid(boundary) AND ST_Area(boundary::geography) > 0",
    )
    op.create_index("ix_farms_boundary_gist", "farms", ["boundary"], postgresql_using="gist")

    op.create_table(
        "lora_gateways",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("hardware_id", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="offline", nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("farm_id", "name", name="uq_lora_gateways_farm_name"),
        sa.UniqueConstraint("hardware_id", name="uq_lora_gateways_hardware_id"),
    )
    op.create_index("ix_lora_gateways_farm_id", "lora_gateways", ["farm_id"])

    op.create_table(
        "raspberry_pi_gateways",
        uuid_pk(),
        sa.Column("lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("hardware_id", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="offline", nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(["lora_gateway_id"], ["lora_gateways.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("lora_gateway_id", "name", name="uq_raspberry_pi_gateways_lora_name"),
        sa.UniqueConstraint("hardware_id", name="uq_raspberry_pi_gateways_hardware_id"),
    )
    op.create_index(
        "ix_raspberry_pi_gateways_lora_gateway_id", "raspberry_pi_gateways", ["lora_gateway_id"]
    )

    op.create_table(
        "farm_zones",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("boundary", Geometry("POLYGON", srid=4326, spatial_index=False), nullable=False),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("farm_id", "name", name="uq_farm_zones_farm_name"),
    )
    op.create_check_constraint(
        "ck_farm_zones_boundary_valid",
        "farm_zones",
        "ST_IsValid(boundary) AND ST_Area(boundary::geography) > 0",
    )
    op.create_index("ix_farm_zones_farm_id", "farm_zones", ["farm_id"])
    op.create_index(
        "ix_farm_zones_boundary_gist", "farm_zones", ["boundary"], postgresql_using="gist"
    )

    # Bring locally seeded Phase 1 LoRa rows into the topology table. Existing
    # ESP32 and sensor rows remain generic infrastructure devices.
    op.execute(
        """
        INSERT INTO lora_gateways (
            id, farm_id, name, hardware_id, status, last_seen_at, created_at, updated_at
        )
        SELECT
            id, farm_id, name, 'legacy-' || id::text, status, last_seen_at, created_at, updated_at
        FROM infrastructure_devices
        WHERE device_type = 'lora_gateway' AND farm_id IS NOT NULL
        ON CONFLICT (id) DO NOTHING
        """
    )
    op.execute("DELETE FROM infrastructure_devices WHERE device_type = 'lora_gateway'")

    op.execute(
        """
        CREATE FUNCTION enforce_farm_has_lora_gateway() RETURNS trigger AS $$
        DECLARE
            target_farm_id uuid;
        BEGIN
            IF TG_TABLE_NAME = 'farms' THEN
                target_farm_id := NEW.id;
                IF NOT EXISTS (SELECT 1 FROM lora_gateways WHERE farm_id = target_farm_id) THEN
                    RAISE EXCEPTION 'A farm must have at least one LoRa gateway';
                END IF;
                RETURN NULL;
            END IF;

            target_farm_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.farm_id ELSE NEW.farm_id END;
            IF EXISTS (SELECT 1 FROM farms WHERE id = target_farm_id)
                AND NOT EXISTS (SELECT 1 FROM lora_gateways WHERE farm_id = target_farm_id) THEN
                RAISE EXCEPTION 'A farm must have at least one LoRa gateway';
            END IF;

            IF TG_OP = 'UPDATE' AND OLD.farm_id IS DISTINCT FROM NEW.farm_id
                AND EXISTS (SELECT 1 FROM farms WHERE id = OLD.farm_id)
                AND NOT EXISTS (SELECT 1 FROM lora_gateways WHERE farm_id = OLD.farm_id) THEN
                RAISE EXCEPTION 'A farm must have at least one LoRa gateway';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE FUNCTION enforce_lora_has_raspberry_pi() RETURNS trigger AS $$
        DECLARE
            target_lora_id uuid;
        BEGIN
            IF TG_TABLE_NAME = 'lora_gateways' THEN
                target_lora_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
            ELSE
                target_lora_id := CASE
                    WHEN TG_OP = 'DELETE' THEN OLD.lora_gateway_id
                    ELSE NEW.lora_gateway_id
                END;
                IF TG_OP = 'UPDATE' AND OLD.lora_gateway_id IS DISTINCT FROM NEW.lora_gateway_id
                    AND EXISTS (SELECT 1 FROM lora_gateways WHERE id = OLD.lora_gateway_id)
                    AND NOT EXISTS (
                        SELECT 1
                        FROM raspberry_pi_gateways
                        WHERE lora_gateway_id = OLD.lora_gateway_id
                    ) THEN
                    RAISE EXCEPTION 'Each LoRa gateway must have at least one Raspberry Pi gateway';
                END IF;
            END IF;

            IF EXISTS (SELECT 1 FROM lora_gateways WHERE id = target_lora_id)
                AND NOT EXISTS (
                    SELECT 1 FROM raspberry_pi_gateways WHERE lora_gateway_id = target_lora_id
                ) THEN
                RAISE EXCEPTION 'Each LoRa gateway must have at least one Raspberry Pi gateway';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE FUNCTION enforce_zone_within_farm() RETURNS trigger AS $$
        BEGIN
            IF TG_TABLE_NAME = 'farm_zones' THEN
                IF NOT EXISTS (
                    SELECT 1
                    FROM farms
                    WHERE id = NEW.farm_id AND ST_Covers(boundary, NEW.boundary)
                ) THEN
                    RAISE EXCEPTION 'A zone boundary must be fully contained by its farm boundary';
                END IF;
            ELSIF EXISTS (
                SELECT 1
                FROM farm_zones
                WHERE farm_id = NEW.id AND NOT ST_Covers(NEW.boundary, boundary)
            ) THEN
                RAISE EXCEPTION 'A farm boundary cannot exclude an existing zone';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )

    op.execute(
        """
        CREATE CONSTRAINT TRIGGER farms_require_lora_gateway
        AFTER INSERT ON farms DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_farm_has_lora_gateway()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER lora_gateway_changes_keep_farms_covered
        AFTER INSERT OR UPDATE OR DELETE ON lora_gateways DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_farm_has_lora_gateway()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER lora_gateways_require_raspberry_pi
        AFTER INSERT OR UPDATE OR DELETE ON lora_gateways DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_lora_has_raspberry_pi()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER raspberry_pi_changes_keep_lora_covered
        AFTER INSERT OR UPDATE OR DELETE ON raspberry_pi_gateways DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_lora_has_raspberry_pi()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER zones_must_stay_within_farms
        AFTER INSERT OR UPDATE ON farm_zones DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_zone_within_farm()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER farm_boundary_must_cover_zones
        AFTER UPDATE OF boundary ON farms DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_zone_within_farm()
        """
    )


def downgrade() -> None:
    for trigger in (
        "farm_boundary_must_cover_zones ON farms",
        "zones_must_stay_within_farms ON farm_zones",
        "raspberry_pi_changes_keep_lora_covered ON raspberry_pi_gateways",
        "lora_gateways_require_raspberry_pi ON lora_gateways",
        "lora_gateway_changes_keep_farms_covered ON lora_gateways",
        "farms_require_lora_gateway ON farms",
    ):
        op.execute(f"DROP TRIGGER IF EXISTS {trigger}")
    op.execute("DROP FUNCTION IF EXISTS enforce_zone_within_farm()")
    op.execute("DROP FUNCTION IF EXISTS enforce_lora_has_raspberry_pi()")
    op.execute("DROP FUNCTION IF EXISTS enforce_farm_has_lora_gateway()")
    op.drop_index("ix_farm_zones_boundary_gist", table_name="farm_zones")
    op.drop_index("ix_farm_zones_farm_id", table_name="farm_zones")
    op.drop_table("farm_zones")
    op.drop_index("ix_raspberry_pi_gateways_lora_gateway_id", table_name="raspberry_pi_gateways")
    op.drop_table("raspberry_pi_gateways")
    op.drop_index("ix_lora_gateways_farm_id", table_name="lora_gateways")
    op.drop_table("lora_gateways")
    op.drop_index("ix_farms_boundary_gist", table_name="farms")
    op.drop_constraint("ck_farms_boundary_valid", "farms", type_="check")
    op.alter_column("farms", "boundary", type_=sa.Text(), postgresql_using="ST_AsGeoJSON(boundary)")
