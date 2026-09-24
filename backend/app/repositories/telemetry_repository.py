from __future__ import annotations

from datetime import datetime
from uuid import UUID

from geoalchemy2.functions import ST_Covers, ST_MakePoint, ST_SetSRID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.animal import Animal, Esp32Device
from app.models.business import Alert
from app.models.farm import Farm
from app.models.infrastructure import LoRaGateway
from app.models.telemetry import (
    CurrentAnimalLocation,
    DeviceRouteHistory,
    GatewayReception,
    ProcessedIoTMessage,
)
from app.models.zone import FarmZone


class TelemetryRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    @staticmethod
    def point(longitude: float, latitude: float):
        return ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)

    async def get_farm(self, farm_id: UUID) -> Farm | None:
        return await self.session.get(Farm, farm_id)

    async def get_device_by_identifier(self, identifier: str) -> Esp32Device | None:
        return await self.session.scalar(
            select(Esp32Device).where(Esp32Device.device_identifier == identifier)
        )

    async def get_animal(self, animal_id: UUID) -> Animal | None:
        return await self.session.get(Animal, animal_id)

    async def get_lora(self, farm_id: UUID, identifier: str) -> LoRaGateway | None:
        statement = select(LoRaGateway).where(LoRaGateway.farm_id == farm_id)
        try:
            statement = statement.where(LoRaGateway.id == UUID(identifier))
        except ValueError:
            statement = statement.where(LoRaGateway.hardware_id == identifier.lower())
        return await self.session.scalar(statement)

    async def get_processed(self, message_id: str, device_id: UUID) -> ProcessedIoTMessage | None:
        return await self.session.scalar(
            select(ProcessedIoTMessage).where(
                ProcessedIoTMessage.message_id == message_id,
                ProcessedIoTMessage.esp32_device_id == device_id,
            )
        )

    async def get_reception(self, reception_id: UUID | None) -> GatewayReception | None:
        return (
            None if reception_id is None else await self.session.get(GatewayReception, reception_id)
        )

    async def get_current_route(self, device_id: UUID) -> DeviceRouteHistory | None:
        return await self.session.scalar(
            select(DeviceRouteHistory).where(
                DeviceRouteHistory.esp32_device_id == device_id,
                DeviceRouteHistory.is_current.is_(True),
            )
        )

    async def get_current_location(self, animal_id: UUID) -> CurrentAnimalLocation | None:
        return await self.session.get(CurrentAnimalLocation, animal_id)

    async def zone_at_point(self, farm_id: UUID, point) -> FarmZone | None:
        statement = (
            select(FarmZone)
            .where(FarmZone.farm_id == farm_id, ST_Covers(FarmZone.boundary, point))
            .order_by(FarmZone.is_restricted.desc(), FarmZone.created_at)
            .limit(1)
        )
        return await self.session.scalar(statement)

    async def farm_covers_point(self, farm_id: UUID, point) -> bool:
        return bool(
            await self.session.scalar(
                select(Farm.id).where(Farm.id == farm_id, ST_Covers(Farm.boundary, point))
            )
        )

    async def add(self, instance):
        self.session.add(instance)
        await self.session.flush()
        return instance

    async def add_alert(
        self,
        *,
        farm_id: UUID,
        animal_id: UUID | None,
        alert_type: str,
        severity: str,
        title: str,
        message: str,
        occurred_at: datetime,
    ) -> Alert:
        alert = Alert(
            farm_id=farm_id,
            animal_id=animal_id,
            alert_type=alert_type,
            severity=severity,
            title=title,
            message=message,
            occurred_at=occurred_at,
        )
        return await self.add(alert)
