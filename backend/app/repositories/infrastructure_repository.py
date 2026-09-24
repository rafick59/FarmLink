from __future__ import annotations

from collections.abc import Collection
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.farm import Farm
from app.models.infrastructure import LoRaGateway


class InfrastructureRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_farm(self, farm_id: UUID) -> Farm | None:
        return await self.session.get(Farm, farm_id)

    async def list_lora(self, farm_ids: Collection[UUID] | None) -> list[LoRaGateway]:
        statement = select(LoRaGateway)
        if farm_ids is not None:
            statement = statement.where(LoRaGateway.farm_id.in_(farm_ids))
        return list(await self.session.scalars(statement.order_by(LoRaGateway.name)))

    async def get_lora(self, lora_id: UUID) -> LoRaGateway | None:
        statement = select(LoRaGateway).where(LoRaGateway.id == lora_id)
        return await self.session.scalar(statement)

    async def add(self, instance):
        self.session.add(instance)
        await self.session.flush()
        return instance
