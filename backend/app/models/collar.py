"""What the collars send (ESP32 + LSM6DS3, over the farm WiFi).

The collar classifies the cow's behaviour itself and sends one report every 15 minutes,
plus an immediate alert when something is wrong. Behaviour times are counted in
10-second windows: a 15-minute report has 90 of them.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, SmallInteger, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, uuid_pk


class CollarReport(Base):
    """One 15-minute behaviour report."""

    __tablename__ = "collar_reports"
    __table_args__ = (
        Index("ix_collar_reports_animal_received", "animal_id", "received_at"),
        Index("ix_collar_reports_device_seq", "esp32_device_id", "seq", "received_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # The cow wearing the collar at that moment (kept when the collar moves to another).
    animal_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=True
    )
    esp32_device_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("esp32_devices.id", ondelete="CASCADE"), nullable=False
    )
    # The server's clock, never the collar's.
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    seq: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # 0-255, wraps around
    config_seq: Mapped[int] = mapped_column(SmallInteger, default=0, nullable=False)
    low_battery: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    imu_error: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    rebooted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    alert_sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # 10-second windows (0-90); « other » = 90 minus their sum.
    lying: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    ruminating: Mapped[int | None] = mapped_column(
        SmallInteger, nullable=True
    )  # None: not measured
    eating: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    walking: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    standing: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    lie_bouts: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    steps: Mapped[int] = mapped_column(Integer, nullable=False)
    max_still: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # windows
    activity_peak: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # 0-255
    battery_mv: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    rssi: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # WiFi signal, dBm


class CollarEvent(Base):
    """An immediate alert sent by the collar (kept raw; it also opens a farm alert)."""

    __tablename__ = "collar_events"
    __table_args__ = (Index("ix_collar_events_animal_received", "animal_id", "received_at"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    farm_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("farms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    animal_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("animals.id", ondelete="CASCADE"), nullable=True
    )
    esp32_device_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("esp32_devices.id", ondelete="CASCADE"), nullable=False
    )
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    seq: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    # 1 long stillness, 2 shock / fall, 3 agitation, 4 repeated lying down, 5 collar off.
    anomaly_code: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    anomaly: Mapped[str] = mapped_column(String(40), nullable=False)
    value: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    state: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    battery_mv: Mapped[int] = mapped_column(SmallInteger, nullable=False)
