"""What the collars send over WiFi: 15-minute reports and immediate alerts.

Revision ID: 20261002_0037
Revises: 20261001_0036
Create Date: 2026-10-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261002_0037"
down_revision: str | None = "20261001_0036"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _links() -> list[sa.Column]:
    return [
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "farm_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("farms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "animal_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("animals.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "esp32_device_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("esp32_devices.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("seq", sa.SmallInteger(), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "collar_reports",
        *_links(),
        sa.Column("config_seq", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("low_battery", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("imu_error", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("rebooted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("alert_sent", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("lying", sa.SmallInteger(), nullable=False),
        sa.Column("ruminating", sa.SmallInteger(), nullable=True),
        sa.Column("eating", sa.SmallInteger(), nullable=False),
        sa.Column("walking", sa.SmallInteger(), nullable=False),
        sa.Column("standing", sa.SmallInteger(), nullable=False),
        sa.Column("lie_bouts", sa.SmallInteger(), nullable=False),
        sa.Column("steps", sa.Integer(), nullable=False),
        sa.Column("max_still", sa.SmallInteger(), nullable=False),
        sa.Column("activity_peak", sa.SmallInteger(), nullable=False),
        sa.Column("battery_mv", sa.SmallInteger(), nullable=False),
        sa.Column("rssi", sa.SmallInteger(), nullable=True),
    )
    op.create_index("ix_collar_reports_farm_id", "collar_reports", ["farm_id"])
    op.create_index(
        "ix_collar_reports_animal_received", "collar_reports", ["animal_id", "received_at"]
    )
    op.create_index(
        "ix_collar_reports_device_seq", "collar_reports", ["esp32_device_id", "seq", "received_at"]
    )

    op.create_table(
        "collar_events",
        *_links(),
        sa.Column("anomaly_code", sa.SmallInteger(), nullable=False),
        sa.Column("anomaly", sa.String(40), nullable=False),
        sa.Column("value", sa.SmallInteger(), nullable=False),
        sa.Column("state", sa.SmallInteger(), nullable=False),
        sa.Column("battery_mv", sa.SmallInteger(), nullable=False),
    )
    op.create_index("ix_collar_events_farm_id", "collar_events", ["farm_id"])
    op.create_index(
        "ix_collar_events_animal_received", "collar_events", ["animal_id", "received_at"]
    )


def downgrade() -> None:
    op.drop_table("collar_events")
    op.drop_table("collar_reports")
