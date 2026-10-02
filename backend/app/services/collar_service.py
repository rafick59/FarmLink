"""The collars over WiFi: their reports and alerts in, the herd curves out.

Rules (CLAUDE.md § 3 and § 4):
- the time kept is the server's, at reception (the collar's clock is not trusted);
- the same (collar, seq) received again within a few hours is a duplicate, not stored twice;
- an immediate alert opens a farm alert, but never a second open one of the same type
  for the same cow.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import PermissionDenied, ResourceNotFound
from app.core.permissions import FARM_MANAGER, FARM_OWNER, SYSTEM_ADMIN
from app.models.business import Alert
from app.models.collar import CollarEvent, CollarReport
from app.models.user import User
from app.repositories.collar_repository import CollarRepository
from app.schemas.collar import (
    AnimalCurves,
    CollarAlertIn,
    CollarAlertRead,
    CollarIngestResult,
    CollarReportIn,
    CurvePoint,
    FarmCollarRead,
    HerdCurvesRead,
)
from app.services.audit import record_action
from app.services.veterinary_service import VeterinaryService
from app.websocket.events import ALERT_CREATED
from app.websocket.manager import manager

# seq wraps every 256 messages (about 2.5 days at one report per 15 min): a repeat within
# this window is the same message sent again, not a new one.
DUPLICATE_WINDOW = timedelta(hours=6)
WINDOW_MINUTES = 10 / 60  # one behaviour window is 10 seconds
PERIODS: dict[str, tuple[timedelta, timedelta]] = {
    "24h": (timedelta(hours=24), timedelta(minutes=15)),
    "7d": (timedelta(days=7), timedelta(hours=1)),
}
# Three reports missed (one every 15 min): the collar is shown offline.
OFFLINE_AFTER = timedelta(minutes=45)
# Who sees the farm's devices on the Infrastructure page (the administrator alone switches them).
DEVICE_VIEWERS = {SYSTEM_ADMIN, FARM_OWNER, FARM_MANAGER}
# Battery of a 1-cell Li-ion: empty around 3.3 V, full at 4.2 V.
BATTERY_EMPTY_MV, BATTERY_FULL_MV = 3300, 4200

# code -> (alert type, severity, English title kept in the database; the interface translates)
ANOMALIES: dict[int, tuple[str, str, str]] = {
    1: ("COLLAR_STILLNESS", "CRITICAL", "Long stillness"),
    2: ("COLLAR_FALL", "CRITICAL", "Shock or fall"),
    3: ("COLLAR_AGITATION", "WARNING", "Agitation"),
    4: ("COLLAR_REPEATED_LYING", "WARNING", "Repeated lying down"),
    5: ("COLLAR_OFF", "WARNING", "Collar removed or loose"),
}


def anomaly_message(code: int, label: str, value: int) -> str:
    if code == 1:
        return f"{label}: no movement for {value} min."
    if code == 2:
        return f"{label}: shock of {value / 10:g} g."
    if code == 3:
        return f"{label}: agitation level {value}/255."
    if code == 4:
        return f"{label}: lay down {value} times in a short time."
    return f"{label}: the collar seems removed or badly placed."


def battery_percent(millivolts: int) -> float:
    share = (millivolts - BATTERY_EMPTY_MV) / (BATTERY_FULL_MV - BATTERY_EMPTY_MV)
    return round(min(max(share, 0.0), 1.0) * 100, 1)


class CollarService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = CollarRepository(session)

    # --- in: what the collar sends ------------------------------------------------------

    async def ingest(self, message: CollarReportIn | CollarAlertIn) -> CollarIngestResult:
        device = await self.repository.device(message.collar)
        if device is None:
            raise ResourceNotFound("Unknown collar: register it on an animal first")
        if not device.is_active:
            raise PermissionDenied("This collar is disabled")
        now = datetime.now(UTC)
        received_at = self._received_at(message, now)
        if await self.repository.seq_seen_since(
            device.id, message.seq, received_at - DUPLICATE_WINDOW
        ):
            return CollarIngestResult(accepted=True, duplicate=True)

        device.last_seen_at = now
        device.status = "ONLINE"
        device.battery_level = battery_percent(message.battery_mv)
        alert: Alert | None = None
        if isinstance(message, CollarReportIn):
            await self.repository.add(self._report(message, device, received_at))
        else:
            alert = await self._alert(message, device, received_at)
        await self.session.commit()
        if alert is not None:
            await manager.broadcast_farm(
                alert.farm_id,
                {
                    "type": ALERT_CREATED,
                    "timestamp": alert.occurred_at.isoformat(),
                    "data": {
                        "alert_id": str(alert.id),
                        "type": alert.alert_type,
                        "severity": alert.severity,
                    },
                },
            )
        return CollarIngestResult(
            accepted=True, duplicate=False, alert_id=None if alert is None else alert.id
        )

    @staticmethod
    def _received_at(message: CollarReportIn | CollarAlertIn, now: datetime) -> datetime:
        # Only the development simulator may date its messages (to fill past days).
        if message.at is not None and get_settings().APP_ENV == "development":
            return min(message.at, now)
        return now

    @staticmethod
    def _report(message: CollarReportIn, device, received_at: datetime) -> CollarReport:
        return CollarReport(
            farm_id=device.farm_id,
            animal_id=device.animal_id,
            esp32_device_id=device.id,
            received_at=received_at,
            seq=message.seq,
            config_seq=message.status.config_seq,
            low_battery=message.status.low_battery,
            imu_error=message.status.imu_error,
            rebooted=message.status.reboot,
            alert_sent=message.status.alert_sent,
            lying=message.lying,
            ruminating=message.ruminating,
            eating=message.eating,
            walking=message.walking,
            standing=message.standing,
            lie_bouts=message.lie_bouts,
            steps=message.steps,
            max_still=message.max_still,
            activity_peak=message.activity_peak,
            battery_mv=message.battery_mv,
            rssi=message.rssi,
        )

    async def _alert(self, message: CollarAlertIn, device, received_at: datetime) -> Alert | None:
        alert_type, severity, title = ANOMALIES[message.code]
        await self.repository.add(
            CollarEvent(
                farm_id=device.farm_id,
                animal_id=device.animal_id,
                esp32_device_id=device.id,
                received_at=received_at,
                seq=message.seq,
                anomaly_code=message.code,
                anomaly=alert_type,
                value=message.value,
                state=message.state,
                battery_mv=message.battery_mv,
            )
        )
        if device.animal_id is None:
            return None  # a collar on no cow: the event is kept, nobody is alerted
        if await self.repository.open_alert(device.animal_id, alert_type) is not None:
            return None
        animal = await self.repository.animal(device.animal_id)
        label = device.device_identifier if animal is None else animal.name or animal.ear_tag
        return await self.repository.add(
            Alert(
                farm_id=device.farm_id,
                animal_id=device.animal_id,
                alert_type=alert_type,
                severity=severity,
                title=title,
                message=anomaly_message(message.code, label, message.value),
                context={"collar": device.device_identifier, "code": message.code},
                occurred_at=received_at,
            )
        )

    # --- out: the dashboard's herd curves -----------------------------------------------

    async def herd_curves(
        self, farm_id: UUID, user: User, period: Literal["24h", "7d"]
    ) -> HerdCurvesRead:
        await VeterinaryService(self.session).member_role(farm_id, user)
        span, bucket = PERIODS[period]
        until = datetime.now(UTC)
        since = until - span
        herd = await self.repository.herd(farm_id)
        collars = await self.repository.collars_by_animal(farm_id)
        last = await self.repository.last_reports(farm_id)
        points: dict[UUID, list[CurvePoint]] = {animal.id: [] for animal in herd}
        for row in await self.repository.binned_reports(farm_id, since, until, bucket):
            if row.animal_id not in points:
                continue
            points[row.animal_id].append(
                CurvePoint(
                    at=row.start,
                    activity=int(row.steps or 0),
                    rest=round((row.lying or 0) * WINDOW_MINUTES, 1),
                    rumination=None
                    if row.ruminating is None
                    else round(row.ruminating * WINDOW_MINUTES, 1),
                )
            )
        labels = {animal.id: animal.name or animal.ear_tag for animal in herd}
        alerts = await self.repository.collar_alerts(farm_id)
        return HerdCurvesRead(
            period=period,
            bucket_minutes=int(bucket.total_seconds() // 60),
            since=since,
            until=until,
            animals=[
                AnimalCurves(
                    animal_id=animal.id,
                    label=labels[animal.id],
                    collar=collars.get(animal.id),
                    last_report_at=last[animal.id][0] if animal.id in last else None,
                    battery_mv=last[animal.id][1] if animal.id in last else None,
                    points=points[animal.id],
                )
                for animal in herd
            ],
            alerts=[
                CollarAlertRead(
                    id=alert.id,
                    animal_id=alert.animal_id,
                    label=labels.get(alert.animal_id) if alert.animal_id else None,
                    alert_type=alert.alert_type,
                    severity=alert.severity,
                    status=alert.status,
                    title=alert.title,
                    message=alert.message,
                    occurred_at=alert.occurred_at,
                )
                for alert in alerts
            ],
        )

    # --- the Infrastructure page --------------------------------------------------------

    async def farm_collars(self, farm_id: UUID, user: User) -> list[FarmCollarRead]:
        role = await VeterinaryService(self.session).member_role(farm_id, user)
        if role not in DEVICE_VIEWERS:
            raise PermissionDenied("Only the owner, the manager or an administrator sees devices")
        now = datetime.now(UTC)
        return [
            FarmCollarRead(
                id=device.id,
                identifier=device.device_identifier,
                is_active=device.is_active,
                online=device.is_active
                and device.last_seen_at is not None
                and now - device.last_seen_at <= OFFLINE_AFTER,
                last_seen_at=device.last_seen_at,
                battery_percent=device.battery_level,
                animal_id=None if animal is None else animal.id,
                animal_label=None if animal is None else animal.name or animal.ear_tag,
                zone_id=None if zone is None else zone.id,
                zone_name=None if zone is None else zone.name,
                sector_id=None if zone is None else zone.sector_id,
            )
            for device, animal, zone in await self.repository.farm_collars(farm_id)
        ]

    async def set_collar_active(
        self, farm_id: UUID, collar_id: UUID, active: bool, user: User
    ) -> FarmCollarRead:
        """Administrator only: a disabled collar's messages are refused (403)."""
        if await VeterinaryService(self.session).member_role(farm_id, user) != SYSTEM_ADMIN:
            raise PermissionDenied("Only an administrator switches a collar on or off")
        device = await self.repository.farm_collar(farm_id, collar_id)
        if device is None:
            raise ResourceNotFound("Collar not found on this farm")
        if device.is_active != active:
            device.is_active = active
            if not active:
                device.status = "DISABLED"
            await record_action(
                self.session,
                actor=user,
                farm_id=farm_id,
                action="collar.enabled" if active else "collar.disabled",
                resource_type="esp32_device",
                resource_id=device.id,
                details={"collar": device.device_identifier},
            )
            await self.session.commit()
        return next(
            collar for collar in await self.farm_collars(farm_id, user) if collar.id == collar_id
        )
