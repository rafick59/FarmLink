from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from uuid import UUID

from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.animal import Animal, AnimalOrigin, Esp32Device, Movement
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
        self,
        farm_ids: set[UUID] | None,
        farm_id: UUID | None = None,
        include_ancestors: bool = False,
    ) -> list[Animal]:
        statement = (
            select(Animal).options(selectinload(Animal.esp32_devices)).order_by(Animal.ear_tag)
        )
        statement = self._farm_filter(statement, farm_ids, Animal.farm_id)
        if farm_id is not None:
            statement = statement.where(Animal.farm_id == farm_id)
        if not include_ancestors:
            # Pedigree-only ancestors are not part of the herd.
            statement = statement.where(Animal.origin != AnimalOrigin.ANCESTOR.value)
        return list(await self.session.scalars(statement))

    # Recursive lineage queries. UNION (not UNION ALL) removes duplicates, so even
    # inconsistent data containing a loop cannot make the recursion run forever.
    _ANCESTORS = text(
        """
        WITH RECURSIVE ancestors(id) AS (
            SELECT parent.id FROM animals a
            CROSS JOIN LATERAL (VALUES (a.mother_id), (a.father_id)) AS parent(id)
            WHERE a.id = :animal_id AND parent.id IS NOT NULL
            UNION
            SELECT parent.id FROM animals a
            JOIN ancestors ON a.id = ancestors.id
            CROSS JOIN LATERAL (VALUES (a.mother_id), (a.father_id)) AS parent(id)
            WHERE parent.id IS NOT NULL
        )
        SELECT id FROM ancestors
        """
    )
    _DESCENDANTS = text(
        """
        WITH RECURSIVE descendants(id) AS (
            SELECT id FROM animals WHERE mother_id = :animal_id OR father_id = :animal_id
            UNION
            SELECT a.id FROM animals a
            JOIN descendants ON a.mother_id = descendants.id OR a.father_id = descendants.id
        )
        SELECT id FROM descendants
        """
    )

    async def ancestor_ids(self, animal_id: UUID) -> set[UUID]:
        result = await self.session.execute(self._ANCESTORS, {"animal_id": animal_id})
        return {row[0] for row in result}

    async def descendant_ids(self, animal_id: UUID) -> set[UUID]:
        result = await self.session.execute(self._DESCENDANTS, {"animal_id": animal_id})
        return {row[0] for row in result}

    async def sibling_ids(self, animal: Animal) -> set[UUID]:
        parents = [
            column == parent_id
            for column, parent_id in (
                (Animal.mother_id, animal.mother_id),
                (Animal.father_id, animal.father_id),
            )
            if parent_id is not None
        ]
        if not parents:
            return set()
        statement = select(Animal.id).where(or_(*parents), Animal.id != animal.id)
        return set(await self.session.scalars(statement))

    async def animals_by_ids(self, animal_ids: Iterable[UUID]) -> list[Animal]:
        ids = list(animal_ids)
        if not ids:
            return []
        return list(await self.session.scalars(select(Animal).where(Animal.id.in_(ids))))

    async def earliest_child_birth_date(self, animal_id: UUID) -> date | None:
        return await self.session.scalar(
            select(func.min(Animal.birth_date)).where(
                or_(Animal.mother_id == animal_id, Animal.father_id == animal_id)
            )
        )

    async def has_children_as(self, animal_id: UUID, role: str) -> bool:
        column = Animal.mother_id if role == "mother" else Animal.father_id
        return bool(
            await self.session.scalar(
                select(func.count()).select_from(Animal).where(column == animal_id)
            )
        )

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

    async def list_movements(self, animal_id: UUID) -> list[Movement]:
        statement = (
            select(Movement)
            .where(Movement.animal_id == animal_id)
            .order_by(Movement.occurred_on.desc(), Movement.created_at.desc())
        )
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
