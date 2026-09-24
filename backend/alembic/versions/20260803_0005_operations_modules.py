"""add livestock, telemetry, business, and alert modules

Revision ID: 20260803_0005
Revises: 20260803_0004
Create Date: 2026-08-03
"""

from __future__ import annotations

import sqlalchemy as sa
from geoalchemy2 import Geometry
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "20260803_0005"
down_revision = "20260803_0004"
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
    op.add_column("farms", sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("farms", sa.Column("address", sa.String(length=255), nullable=True))
    op.add_column("farms", sa.Column("city", sa.String(length=120), nullable=True))
    op.add_column("farms", sa.Column("region", sa.String(length=120), nullable=True))
    op.add_column("farms", sa.Column("country", sa.String(length=120), nullable=True))
    op.add_column("farms", sa.Column("postal_code", sa.String(length=40), nullable=True))
    op.add_column("farms", sa.Column("latitude", sa.Float(), nullable=True))
    op.add_column("farms", sa.Column("longitude", sa.Float(), nullable=True))
    op.add_column("farms", sa.Column("area_hectares", sa.Float(), nullable=True))
    op.create_foreign_key(
        "fk_farms_owner_id_users", "farms", "users", ["owner_id"], ["id"], ondelete="SET NULL"
    )
    op.create_index("ix_farms_owner_id", "farms", ["owner_id"])
    op.execute("UPDATE farms SET area_hectares = ST_Area(boundary::geography) / 10000.0")

    for table, columns in {
        "farm_zones": [
            sa.Column("code", sa.String(length=60), nullable=True),
            sa.Column("zone_type", sa.String(length=40), server_default="OTHER", nullable=False),
            sa.Column("is_restricted", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column(
                "entry_alert_enabled", sa.Boolean(), server_default=sa.true(), nullable=False
            ),
            sa.Column("exit_alert_enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        ],
        "lora_gateways": [
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("address", sa.String(length=255), nullable=True),
            sa.Column("city", sa.String(length=120), nullable=True),
            sa.Column("region", sa.String(length=120), nullable=True),
            sa.Column("latitude", sa.Float(), nullable=True),
            sa.Column("longitude", sa.Float(), nullable=True),
            sa.Column("installation_location", sa.String(length=160), nullable=True),
            sa.Column(
                "frequency_band", sa.String(length=30), server_default="EU868", nullable=False
            ),
            sa.Column("network_address", sa.String(length=80), nullable=True),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("communication_protocol", sa.String(length=40), nullable=True),
            sa.Column("coverage_radius_meters", sa.Float(), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("firmware_version", sa.String(length=80), nullable=True),
            sa.Column("installed_at", sa.DateTime(timezone=True), nullable=True),
        ],
        "raspberry_pi_gateways": [
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("serial_number", sa.String(length=120), nullable=True),
            sa.Column("mac_address", sa.String(length=80), nullable=True),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("address", sa.String(length=255), nullable=True),
            sa.Column("latitude", sa.Float(), nullable=True),
            sa.Column("longitude", sa.Float(), nullable=True),
            sa.Column("operating_system", sa.String(length=120), nullable=True),
            sa.Column("software_version", sa.String(length=80), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("installed_at", sa.DateTime(timezone=True), nullable=True),
        ],
    }.items():
        for column in columns:
            op.add_column(table, column)
    op.create_foreign_key(
        "fk_farm_zones_created_by_users",
        "farm_zones",
        "users",
        ["created_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_farm_zones_code", "farm_zones", ["farm_id", "code"])

    op.create_table(
        "gateway_lora_connections",
        uuid_pk(),
        sa.Column("raspberry_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "connection_type", sa.String(length=20), server_default="PRIMARY", nullable=False
        ),
        sa.Column("priority", sa.Integer(), server_default="1", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(
            ["raspberry_gateway_id"], ["raspberry_pi_gateways.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["lora_gateway_id"], ["lora_gateways.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "raspberry_gateway_id", "lora_gateway_id", name="uq_gateway_lora_connections_pair"
        ),
    )
    op.create_index(
        "ix_gateway_lora_connections_raspberry",
        "gateway_lora_connections",
        ["raspberry_gateway_id"],
    )
    op.create_index(
        "ix_gateway_lora_connections_lora", "gateway_lora_connections", ["lora_gateway_id"]
    )
    op.execute(
        """
        INSERT INTO gateway_lora_connections (
            raspberry_gateway_id, lora_gateway_id, connection_type, priority, is_active
        )
        SELECT id, lora_gateway_id, 'PRIMARY', 1, true
        FROM raspberry_pi_gateways
        """
    )

    op.create_table(
        "animals",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("ear_tag", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=True),
        sa.Column("species", sa.String(length=20), nullable=False),
        sa.Column("breed", sa.String(length=120), nullable=True),
        sa.Column("sex", sa.String(length=20), nullable=True),
        sa.Column("birth_date", sa.Date(), nullable=True),
        sa.Column("weight", sa.Float(), nullable=True),
        sa.Column("photo_url", sa.String(length=500), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="ACTIVE", nullable=False),
        sa.Column("mother_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("father_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("current_zone_id", postgresql.UUID(as_uuid=True), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["mother_id"], ["animals.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["father_id"], ["animals.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["current_zone_id"], ["farm_zones.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("farm_id", "ear_tag", name="uq_animals_farm_ear_tag"),
    )
    op.create_index("ix_animals_farm_id", "animals", ["farm_id"])
    op.create_index("ix_animals_current_zone_id", "animals", ["current_zone_id"])

    op.create_table(
        "esp32_devices",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("device_identifier", sa.String(length=120), nullable=False),
        sa.Column("serial_number", sa.String(length=120), nullable=True),
        sa.Column("mac_address", sa.String(length=80), nullable=True),
        sa.Column("device_model", sa.String(length=120), nullable=True),
        sa.Column("firmware_version", sa.String(length=80), nullable=True),
        sa.Column("battery_level", sa.Float(), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="OFFLINE", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("installed_at", sa.DateTime(timezone=True), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("device_identifier", name="uq_esp32_devices_identifier"),
    )
    op.create_index("ix_esp32_devices_farm_id", "esp32_devices", ["farm_id"])
    op.create_index("ix_esp32_devices_animal_id", "esp32_devices", ["animal_id"])
    op.execute(
        "CREATE UNIQUE INDEX uq_esp32_devices_active_animal "
        "ON esp32_devices (animal_id) WHERE is_active = true"
    )

    op.create_table(
        "gateway_receptions",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("esp32_device_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("raspberry_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("message_type", sa.String(length=40), nullable=False),
        sa.Column("message_identifier", sa.String(length=160), nullable=False),
        sa.Column("signal_strength", sa.Float(), nullable=True),
        sa.Column("signal_to_noise_ratio", sa.Float(), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("metadata_json", postgresql.JSONB(), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"]),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"]),
        sa.ForeignKeyConstraint(["esp32_device_id"], ["esp32_devices.id"]),
        sa.ForeignKeyConstraint(["raspberry_gateway_id"], ["raspberry_pi_gateways.id"]),
        sa.ForeignKeyConstraint(["lora_gateway_id"], ["lora_gateways.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    for name, columns in (
        ("ix_gateway_receptions_farm_id", ["farm_id"]),
        ("ix_gateway_receptions_animal_id", ["animal_id"]),
        ("ix_gateway_receptions_device_id", ["esp32_device_id"]),
        ("ix_gateway_receptions_raspberry_id", ["raspberry_gateway_id"]),
        ("ix_gateway_receptions_lora_id", ["lora_gateway_id"]),
        ("ix_gateway_receptions_received_at", ["received_at"]),
        ("ix_gateway_receptions_message_id", ["message_identifier"]),
    ):
        op.create_index(name, "gateway_receptions", columns)

    op.create_table(
        "processed_iot_messages",
        uuid_pk(),
        sa.Column("message_id", sa.String(length=160), nullable=False),
        sa.Column("esp32_device_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("first_received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("selected_reception_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "processing_status", sa.String(length=30), server_default="PENDING", nullable=False
        ),
        *timestamps(),
        sa.ForeignKeyConstraint(["esp32_device_id"], ["esp32_devices.id"]),
        sa.ForeignKeyConstraint(["selected_reception_id"], ["gateway_receptions.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "message_id", "esp32_device_id", name="uq_processed_iot_message_device"
        ),
    )

    op.create_table(
        "device_route_history",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("esp32_device_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("raspberry_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("message_count", sa.Integer(), server_default="1", nullable=False),
        sa.Column("average_rssi", sa.Float(), nullable=True),
        sa.Column("average_snr", sa.Float(), nullable=True),
        sa.Column("is_current", sa.Boolean(), server_default=sa.true(), nullable=False),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"]),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"]),
        sa.ForeignKeyConstraint(["esp32_device_id"], ["esp32_devices.id"]),
        sa.ForeignKeyConstraint(["raspberry_gateway_id"], ["raspberry_pi_gateways.id"]),
        sa.ForeignKeyConstraint(["lora_gateway_id"], ["lora_gateways.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_device_route_history_farm_id", "device_route_history", ["farm_id"])
    op.create_index("ix_device_route_history_animal_id", "device_route_history", ["animal_id"])
    op.create_index(
        "ix_device_route_history_device_id", "device_route_history", ["esp32_device_id"]
    )

    op.create_table(
        "current_animal_locations",
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("esp32_device_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("position", Geometry("POINT", srid=4326, spatial_index=False), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=True),
        sa.Column("current_zone_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        *timestamps(),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["esp32_device_id"], ["esp32_devices.id"]),
        sa.ForeignKeyConstraint(["source_gateway_id"], ["raspberry_pi_gateways.id"]),
        sa.ForeignKeyConstraint(["source_lora_gateway_id"], ["lora_gateways.id"]),
        sa.ForeignKeyConstraint(["current_zone_id"], ["farm_zones.id"]),
        sa.PrimaryKeyConstraint("animal_id"),
    )
    op.create_index(
        "ix_current_animal_locations_position_gist",
        "current_animal_locations",
        ["position"],
        postgresql_using="gist",
    )

    op.create_table(
        "animal_location_history",
        uuid_pk(),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("esp32_device_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("position", Geometry("POINT", srid=4326, spatial_index=False), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=True),
        sa.Column("zone_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        *timestamps(),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["esp32_device_id"], ["esp32_devices.id"]),
        sa.ForeignKeyConstraint(["source_gateway_id"], ["raspberry_pi_gateways.id"]),
        sa.ForeignKeyConstraint(["source_lora_gateway_id"], ["lora_gateways.id"]),
        sa.ForeignKeyConstraint(["zone_id"], ["farm_zones.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_animal_location_history_animal_measured",
        "animal_location_history",
        ["animal_id", "measured_at"],
    )
    op.create_index(
        "ix_animal_location_history_position_gist",
        "animal_location_history",
        ["position"],
        postgresql_using="gist",
    )

    op.create_table(
        "zone_events",
        uuid_pk(),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("zone_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("event_type", sa.String(length=50), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        *timestamps(),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["zone_id"], ["farm_zones.id"]),
        sa.ForeignKeyConstraint(["source_gateway_id"], ["raspberry_pi_gateways.id"]),
        sa.ForeignKeyConstraint(["source_lora_gateway_id"], ["lora_gateways.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_zone_events_animal_occurred", "zone_events", ["animal_id", "occurred_at"])

    op.create_table(
        "sensor_measurements",
        uuid_pk(),
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("esp32_device_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_lora_gateway_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("message_id", sa.String(length=160), nullable=False),
        sa.Column("measurement_type", sa.String(length=50), nullable=False),
        sa.Column("numeric_value", sa.Float(), nullable=True),
        sa.Column("text_value", sa.String(length=255), nullable=True),
        sa.Column("unit", sa.String(length=40), nullable=True),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("metadata_json", postgresql.JSONB(), nullable=True),
        *timestamps(),
        sa.ForeignKeyConstraint(["farm_id"], ["farms.id"]),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"]),
        sa.ForeignKeyConstraint(["esp32_device_id"], ["esp32_devices.id"]),
        sa.ForeignKeyConstraint(["source_gateway_id"], ["raspberry_pi_gateways.id"]),
        sa.ForeignKeyConstraint(["source_lora_gateway_id"], ["lora_gateways.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    for name, columns in (
        ("ix_sensor_measurements_farm_id", ["farm_id"]),
        ("ix_sensor_measurements_animal_measured", ["animal_id", "measured_at"]),
        ("ix_sensor_measurements_device_measured", ["esp32_device_id", "measured_at"]),
        ("ix_sensor_measurements_gateway_measured", ["source_gateway_id", "measured_at"]),
        ("ix_sensor_measurements_lora_measured", ["source_lora_gateway_id", "measured_at"]),
        ("ix_sensor_measurements_message_id", ["message_id"]),
        ("ix_sensor_measurements_type_measured", ["measurement_type", "measured_at"]),
    ):
        op.create_index(name, "sensor_measurements", columns)

    for table, columns in {
        "animal_weights": [
            uuid_pk(),
            sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("weight_kg", sa.Float(), nullable=False),
            sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("source", sa.String(length=40), server_default="MANUAL", nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
            *timestamps(),
            sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recorded_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        ],
        "health_records": [
            uuid_pk(),
            sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("record_type", sa.String(length=40), nullable=False),
            sa.Column("diagnosis", sa.String(length=255), nullable=True),
            sa.Column("severity", sa.String(length=20), nullable=True),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("next_action_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
            *timestamps(),
            sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recorded_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        ],
        "reproduction_events": [
            uuid_pk(),
            sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("event_type", sa.String(length=40), nullable=False),
            sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("expected_due_date", sa.Date(), nullable=True),
            sa.Column("outcome", sa.String(length=120), nullable=True),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
            *timestamps(),
            sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recorded_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        ],
        "milk_productions": [
            uuid_pk(),
            sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("produced_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("quantity_litres", sa.Float(), nullable=False),
            sa.Column("milking_session", sa.String(length=40), nullable=True),
            sa.Column("quality_notes", sa.Text(), nullable=True),
            sa.Column("recorded_by", postgresql.UUID(as_uuid=True), nullable=True),
            *timestamps(),
            sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recorded_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        ],
        "alerts": [
            uuid_pk(),
            sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=True),
            sa.Column("alert_type", sa.String(length=80), nullable=False),
            sa.Column("severity", sa.String(length=20), server_default="WARNING", nullable=False),
            sa.Column("status", sa.String(length=30), server_default="ACTIVE", nullable=False),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("message", sa.Text(), nullable=True),
            sa.Column("context", postgresql.JSONB(), nullable=True),
            sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("resolved_by", postgresql.UUID(as_uuid=True), nullable=True),
            *timestamps(),
            sa.ForeignKeyConstraint(["farm_id"], ["farms.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["resolved_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        ],
    }.items():
        op.create_table(table, *columns)
    for table, columns in (
        ("animal_weights", ["animal_id", "measured_at"]),
        ("health_records", ["animal_id", "recorded_at"]),
        ("reproduction_events", ["animal_id", "occurred_at"]),
        ("milk_productions", ["animal_id", "produced_at"]),
        ("alerts", ["farm_id", "status"]),
        ("alerts", ["animal_id"]),
        ("alerts", ["alert_type"]),
    ):
        op.create_index(f"ix_{table}_{'_'.join(columns)}", table, columns)

    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_non_overlapping_zones() RETURNS trigger AS $$
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM farm_zones
                WHERE farm_id = NEW.farm_id
                  AND id <> NEW.id
                  AND ST_Overlaps(boundary, NEW.boundary)
            ) THEN
                RAISE EXCEPTION 'Farm zones may not overlap';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER farm_zones_must_not_overlap
        AFTER INSERT OR UPDATE OF boundary, farm_id ON farm_zones DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_non_overlapping_zones()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS farm_zones_must_not_overlap ON farm_zones")
    op.execute("DROP FUNCTION IF EXISTS enforce_non_overlapping_zones()")
    for table in (
        "alerts",
        "milk_productions",
        "reproduction_events",
        "health_records",
        "animal_weights",
        "sensor_measurements",
        "zone_events",
        "animal_location_history",
        "current_animal_locations",
        "device_route_history",
        "processed_iot_messages",
        "gateway_receptions",
        "esp32_devices",
        "animals",
        "gateway_lora_connections",
    ):
        op.drop_table(table)
    op.drop_constraint("fk_farm_zones_created_by_users", "farm_zones", type_="foreignkey")
    for column in (
        "created_by",
        "description",
        "exit_alert_enabled",
        "entry_alert_enabled",
        "is_restricted",
        "zone_type",
        "code",
    ):
        op.drop_column("farm_zones", column)
    for column in (
        "installed_at",
        "is_active",
        "software_version",
        "operating_system",
        "longitude",
        "latitude",
        "address",
        "ip_address",
        "mac_address",
        "serial_number",
        "description",
    ):
        op.drop_column("raspberry_pi_gateways", column)
    for column in (
        "installed_at",
        "firmware_version",
        "is_active",
        "coverage_radius_meters",
        "communication_protocol",
        "ip_address",
        "network_address",
        "frequency_band",
        "installation_location",
        "longitude",
        "latitude",
        "region",
        "city",
        "address",
        "description",
    ):
        op.drop_column("lora_gateways", column)
    op.drop_index("ix_farms_owner_id", table_name="farms")
    op.drop_constraint("fk_farms_owner_id_users", "farms", type_="foreignkey")
    for column in (
        "area_hectares",
        "longitude",
        "latitude",
        "postal_code",
        "country",
        "region",
        "city",
        "address",
        "owner_id",
    ):
        op.drop_column("farms", column)
