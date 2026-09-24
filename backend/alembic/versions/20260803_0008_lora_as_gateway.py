"""Make LoRa gateways the sole field gateway.

Revision ID: 20260803_0008
Revises: 20260803_0007
Create Date: 2026-08-03
"""

from alembic import op


revision = "20260803_0008"
down_revision = "20260803_0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # These deferred triggers enforced the now-retired Raspberry Pi topology.
    op.execute(
        "DROP TRIGGER IF EXISTS raspberry_pi_changes_keep_lora_covered ON raspberry_pi_gateways"
    )
    op.execute("DROP TRIGGER IF EXISTS lora_gateways_require_raspberry_pi ON lora_gateways")
    op.execute("DROP FUNCTION IF EXISTS enforce_lora_has_raspberry_pi()")

    # Every affected record already retains its LoRa gateway reference.  Removing the
    # redundant Raspberry Pi source makes the LoRa gateway the only network gateway.
    for table_name, column_name in (
        ("gateway_receptions", "raspberry_gateway_id"),
        ("device_route_history", "raspberry_gateway_id"),
        ("current_animal_locations", "source_gateway_id"),
        ("animal_location_history", "source_gateway_id"),
        ("zone_events", "source_gateway_id"),
        ("sensor_measurements", "source_gateway_id"),
    ):
        op.execute(f"ALTER TABLE {table_name} DROP COLUMN IF EXISTS {column_name}")

    op.execute("DROP TABLE IF EXISTS gateway_lora_connections")
    op.execute("DROP TABLE IF EXISTS raspberry_pi_gateways")


def downgrade() -> None:
    raise RuntimeError("The Raspberry Pi gateway removal is intentionally irreversible")
