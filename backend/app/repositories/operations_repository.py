from __future__ import annotations

from collections.abc import Collection
from uuid import UUID

from sqlalchemy import func, literal, select, union_all
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.animal import Animal, AnimalOrigin
from app.models.business import Alert
from app.models.farm import Farm, UserFarmPermission
from app.models.infrastructure import InfrastructureDevice, LoRaGateway
from app.models.user import Role, User


class OperationsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_devices(self, farm_ids: Collection[UUID] | None = None) -> list[RowMapping]:
        devices = union_all(
            select(
                InfrastructureDevice.id,
                InfrastructureDevice.name,
                InfrastructureDevice.device_type,
                InfrastructureDevice.status,
                InfrastructureDevice.last_seen_at,
                InfrastructureDevice.farm_id,
            ),
            select(
                LoRaGateway.id,
                LoRaGateway.name,
                literal("lora_gateway").label("device_type"),
                LoRaGateway.status,
                LoRaGateway.last_seen_at,
                LoRaGateway.farm_id,
            ),
        ).subquery()
        statement = select(devices).order_by(devices.c.name)
        if farm_ids is not None:
            statement = statement.where(devices.c.farm_id.in_(farm_ids))
        result = await self.session.execute(statement)
        return list(result.mappings())

    async def list_role_names(self) -> list[str]:
        return list(await self.session.scalars(select(Role.name).order_by(Role.name)))

    async def count_farms(
        self, *, active_only: bool = False, farm_ids: Collection[UUID] | None = None
    ) -> int:
        statement = select(func.count()).select_from(Farm)
        if active_only:
            statement = statement.where(Farm.status == "active")
        if farm_ids is not None:
            statement = statement.where(Farm.id.in_(farm_ids))
        return int(await self.session.scalar(statement) or 0)

    async def count_lora_gateways(self, farm_ids: Collection[UUID] | None = None) -> int:
        statement = select(func.count()).select_from(LoRaGateway)
        if farm_ids is not None:
            statement = statement.where(LoRaGateway.farm_id.in_(farm_ids))
        return int(await self.session.scalar(statement) or 0)

    async def count_policies(self, farm_ids: Collection[UUID] | None = None) -> int:
        statement = select(func.count()).select_from(UserFarmPermission)
        if farm_ids is not None:
            statement = statement.where(UserFarmPermission.farm_id.in_(farm_ids))
        return int(await self.session.scalar(statement) or 0)

    async def count_users(self) -> int:
        return int(await self.session.scalar(select(func.count()).select_from(User)) or 0)

    async def count_animals(
        self, farm_ids: Collection[UUID] | None = None, species: str | None = None
    ) -> int:
        statement = (
            select(func.count())
            .select_from(Animal)
            .where(Animal.origin != AnimalOrigin.ANCESTOR.value)
        )
        if farm_ids is not None:
            statement = statement.where(Animal.farm_id.in_(farm_ids))
        if species is not None:
            statement = statement.where(Animal.species == species)
        return int(await self.session.scalar(statement) or 0)

    async def count_active_alerts(self, farm_ids: Collection[UUID] | None = None) -> int:
        statement = (
            select(func.count())
            .select_from(Alert)
            .where(Alert.status.in_(("ACTIVE", "IN_PROGRESS")))
        )
        if farm_ids is not None:
            statement = statement.where(Alert.farm_id.in_(farm_ids))
        return int(await self.session.scalar(statement) or 0)
