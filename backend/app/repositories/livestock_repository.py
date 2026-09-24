from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.animal import Animal, Esp32Device
from app.models.business import Alert, AnimalWeight, HealthRecord, MilkProduction, ReproductionEvent
from app.models.farm import Farm
from app.models.telemetry import (
    AnimalLocationHistory,
    CurrentAnimalLocation,
    DeviceRouteHistory,
    GatewayReception,
    SensorMeasurement,
)


class LivestockRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    @staticmethod
    def _farm_filter(statement, farm_ids: set[UUID] | None, column):
        return statement if farm_ids is None else statement.where(column.in_(farm_ids))

    async def get_farm(self, farm_id: UUID) -> Farm | None:
        return await self.session.get(Farm, farm_id)

    async def list_animals(
        self, farm_ids: set[UUID] | None, farm_id: UUID | None = None
    ) -> list[Animal]:
        statement = (
            select(Animal).options(selectinload(Animal.esp32_devices)).order_by(Animal.ear_tag)
        )
        statement = self._farm_filter(statement, farm_ids, Animal.farm_id)
        if farm_id is not None:
            statement = statement.where(Animal.farm_id == farm_id)
        return list(await self.session.scalars(statement))

    async def get_animal(self, animal_id: UUID) -> Animal | None:
        statement = (
            select(Animal).options(selectinload(Animal.esp32_devices)).where(Animal.id == animal_id)
        )
        return await self.session.scalar(statement)

    async def list_devices(self, farm_ids: set[UUID] | None) -> list[Esp32Device]:
        statement = select(Esp32Device).order_by(Esp32Device.device_identifier)
        statement = self._farm_filter(statement, farm_ids, Esp32Device.farm_id)
        return list(await self.session.scalars(statement))

    async def get_device(self, device_id: UUID) -> Esp32Device | None:
        return await self.session.get(Esp32Device, device_id)

    async def find_device_by_identifier(self, identifier: str) -> Esp32Device | None:
        return await self.session.scalar(
            select(Esp32Device).where(Esp32Device.device_identifier == identifier)
        )

    async def current_location(self, animal_id: UUID) -> CurrentAnimalLocation | None:
        return await self.session.get(CurrentAnimalLocation, animal_id)

    async def location_history(self, animal_id: UUID) -> list[AnimalLocationHistory]:
        statement = (
            select(AnimalLocationHistory)
            .where(AnimalLocationHistory.animal_id == animal_id)
            .order_by(AnimalLocationHistory.measured_at.desc())
            .limit(200)
        )
        return list(await self.session.scalars(statement))

    async def route_history(self, device_id: UUID) -> list[DeviceRouteHistory]:
        statement = (
            select(DeviceRouteHistory)
            .where(DeviceRouteHistory.esp32_device_id == device_id)
            .order_by(DeviceRouteHistory.last_seen_at.desc())
        )
        return list(await self.session.scalars(statement))

    async def receptions(self, device_id: UUID) -> list[GatewayReception]:
        statement = (
            select(GatewayReception)
            .where(GatewayReception.esp32_device_id == device_id)
            .order_by(GatewayReception.received_at.desc())
            .limit(200)
        )
        return list(await self.session.scalars(statement))

    async def measurements(self, device_id: UUID) -> list[SensorMeasurement]:
        statement = (
            select(SensorMeasurement)
            .where(SensorMeasurement.esp32_device_id == device_id)
            .order_by(SensorMeasurement.measured_at.desc())
            .limit(200)
        )
        return list(await self.session.scalars(statement))

    async def list_alerts(self, farm_ids: set[UUID] | None) -> list[Alert]:
        statement = select(Alert).order_by(Alert.occurred_at.desc()).limit(200)
        statement = self._farm_filter(statement, farm_ids, Alert.farm_id)
        return list(await self.session.scalars(statement))

    async def get_alert(self, alert_id: UUID) -> Alert | None:
        return await self.session.get(Alert, alert_id)

    async def list_business_records(self, model, animal_ids: Iterable[UUID]):
        return list(
            await self.session.scalars(
                select(model)
                .where(model.animal_id.in_(set(animal_ids)))
                .order_by(model.created_at.desc())
            )
        )

    async def add(self, instance):
        self.session.add(instance)
        await self.session.flush()
        return instance

    async def add_many(self, instances: Iterable[object]) -> None:
        self.session.add_all(list(instances))
        await self.session.flush()

    async def get_weight_records(self, animal_id: UUID) -> list[AnimalWeight]:
        return await self._records_by_animal(AnimalWeight, animal_id, AnimalWeight.measured_at)

    async def get_health_records(self, animal_id: UUID) -> list[HealthRecord]:
        return await self._records_by_animal(HealthRecord, animal_id, HealthRecord.recorded_at)

    async def get_reproduction_records(self, animal_id: UUID) -> list[ReproductionEvent]:
        return await self._records_by_animal(
            ReproductionEvent, animal_id, ReproductionEvent.occurred_at
        )

    async def get_milk_records(self, animal_id: UUID) -> list[MilkProduction]:
        return await self._records_by_animal(MilkProduction, animal_id, MilkProduction.produced_at)

    async def _records_by_animal(self, model, animal_id: UUID, time_column):
        statement = select(model).where(model.animal_id == animal_id).order_by(time_column.desc())
        return list(await self.session.scalars(statement))
