from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import Interval, Row, cast, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.animal import Animal, AnimalOrigin, Esp32Device
from app.models.business import Alert
from app.models.collar import CollarEvent, CollarReport
from app.models.zone import FarmZone

# Alerts still waiting for someone (the same type is not opened twice for a cow).
OPEN_ALERT_STATUSES = ("ACTIVE", "READ", "IN_PROGRESS")
# Cows that are no longer in the herd have no curves.
GONE = ("SOLD", "DECEASED")
BIN_ORIGIN = datetime(2000, 1, 1, tzinfo=UTC)


class CollarRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, record: Any) -> Any:
        self.session.add(record)
        await self.session.flush()
        return record

    async def device(self, identifier: str) -> Esp32Device | None:
        return await self.session.scalar(
            select(Esp32Device).where(Esp32Device.device_identifier == identifier)
        )

    async def animal(self, animal_id: UUID) -> Animal | None:
        return await self.session.get(Animal, animal_id)

    async def seq_seen_since(self, device_id: UUID, seq: int, since: datetime) -> bool:
        """The same counter value already arrived recently (the collar sent it twice)."""
        for model in (CollarReport, CollarEvent):
            found = await self.session.scalar(
                select(model.id)
                .where(
                    model.esp32_device_id == device_id,
                    model.seq == seq,
                    model.received_at >= since,
                )
                .limit(1)
            )
            if found is not None:
                return True
        return False

    async def open_alert(self, animal_id: UUID, alert_type: str) -> Alert | None:
        return await self.session.scalar(
            select(Alert)
            .where(
                Alert.animal_id == animal_id,
                Alert.alert_type == alert_type,
                Alert.status.in_(OPEN_ALERT_STATUSES),
            )
            .limit(1)
        )

    async def herd(self, farm_id: UUID) -> list[Animal]:
        rows = await self.session.scalars(
            select(Animal)
            .where(
                Animal.farm_id == farm_id,
                Animal.origin != AnimalOrigin.ANCESTOR.value,
                Animal.status.not_in(GONE),
            )
            .order_by(Animal.ear_tag)
        )
        return list(rows)

    async def collars_by_animal(self, farm_id: UUID) -> dict[UUID, str]:
        rows = await self.session.execute(
            select(Esp32Device.animal_id, Esp32Device.device_identifier).where(
                Esp32Device.farm_id == farm_id, Esp32Device.animal_id.is_not(None)
            )
        )
        return {animal_id: identifier for animal_id, identifier in rows if animal_id}

    async def last_reports(self, farm_id: UUID) -> dict[UUID, tuple[datetime, int]]:
        """(time, battery in mV) of each cow's latest report."""
        latest = (
            select(
                CollarReport.animal_id,
                CollarReport.received_at,
                CollarReport.battery_mv,
                func.row_number()
                .over(partition_by=CollarReport.animal_id, order_by=CollarReport.received_at.desc())
                .label("rank"),
            )
            .where(CollarReport.farm_id == farm_id, CollarReport.animal_id.is_not(None))
            .subquery()
        )
        rows = await self.session.execute(
            select(latest.c.animal_id, latest.c.received_at, latest.c.battery_mv).where(
                latest.c.rank == 1
            )
        )
        return {animal_id: (at, battery) for animal_id, at, battery in rows}

    async def binned_reports(
        self, farm_id: UUID, since: datetime, until: datetime, bucket: timedelta
    ) -> list[Row[Any]]:
        """Per cow and per interval: steps, lying and ruminating windows (summed)."""
        start = func.date_bin(
            cast(literal(f"{int(bucket.total_seconds())} seconds"), Interval),
            CollarReport.received_at,
            literal(BIN_ORIGIN),
        ).label("start")
        result = await self.session.execute(
            select(
                CollarReport.animal_id,
                start,
                func.sum(CollarReport.steps).label("steps"),
                func.sum(CollarReport.lying).label("lying"),
                func.sum(CollarReport.ruminating).label("ruminating"),
            )
            .where(
                CollarReport.farm_id == farm_id,
                CollarReport.animal_id.is_not(None),
                CollarReport.received_at >= since,
                CollarReport.received_at < until,
            )
            .group_by(CollarReport.animal_id, start)
            .order_by(start)
        )
        return list(result.all())

    async def collar_alerts(self, farm_id: UUID, limit: int = 50) -> list[Alert]:
        rows = await self.session.scalars(
            select(Alert)
            .where(
                Alert.farm_id == farm_id,
                Alert.alert_type.like("COLLAR\\_%"),
                Alert.status.in_(OPEN_ALERT_STATUSES),
            )
            .order_by(Alert.occurred_at.desc())
            .limit(limit)
        )
        return list(rows)

    async def farm_collars(
        self, farm_id: UUID
    ) -> list[tuple[Esp32Device, Animal | None, FarmZone | None]]:
        """Every collar of the farm with its cow and the cow's last known zone."""
        result = await self.session.execute(
            select(Esp32Device, Animal, FarmZone)
            .outerjoin(Animal, Animal.id == Esp32Device.animal_id)
            .outerjoin(FarmZone, FarmZone.id == Animal.current_zone_id)
            .where(Esp32Device.farm_id == farm_id)
            .order_by(Esp32Device.device_identifier)
        )
        return [(device, animal, zone) for device, animal, zone in result.all()]

    async def farm_collar(self, farm_id: UUID, collar_id: UUID) -> Esp32Device | None:
        return await self.session.scalar(
            select(Esp32Device).where(Esp32Device.id == collar_id, Esp32Device.farm_id == farm_id)
        )
