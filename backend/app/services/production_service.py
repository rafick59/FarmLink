from __future__ import annotations

from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, SpatialRuleViolation
from app.core.permissions import READ_ONLY
from app.core.time import FARM_TIMEZONE, farm_today
from app.models.animal import Animal, AnimalOrigin
from app.models.business import MilkProduction, ReproductionEvent
from app.models.user import User
from app.schemas.production import (
    MilkCreate,
    ReproductionCreate,
    ReproductionIndicatorsRead,
)
from app.services.reproduction_indicators import Event, compute
from app.services.veterinary_service import VeterinaryService


def _farm_day(moment: datetime):
    return moment.astimezone(ZoneInfo(FARM_TIMEZONE)).date()


class ProductionService:
    """Reproduction events and milk records: every member except read-only records them."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    async def add_reproduction(
        self, animal_id: UUID, data: ReproductionCreate, user: User
    ) -> ReproductionEvent:
        animal = await self._writable_female(animal_id, user, "reproduction events")
        event = ReproductionEvent(animal_id=animal.id, recorded_by=user.id, **data.model_dump())
        self.session.add(event)
        await self.session.commit()
        return event

    async def list_reproduction(self, animal_id: UUID, user: User) -> list[ReproductionEvent]:
        animal = await self._readable(animal_id, user)
        statement = (
            select(ReproductionEvent)
            .where(ReproductionEvent.animal_id == animal.id)
            .order_by(ReproductionEvent.occurred_at.desc())
        )
        return list(await self.session.scalars(statement))

    async def indicators(self, animal_id: UUID, user: User) -> ReproductionIndicatorsRead:
        animal = await self._readable(animal_id, user)
        events = [
            Event(event.event_type, _farm_day(event.occurred_at), event.outcome)
            for event in await self.list_reproduction(animal.id, user)
        ]
        # Calves born on the farm are calvings too, even without a recorded event.
        calves = await self.session.scalars(
            select(Animal.birth_date).where(
                Animal.mother_id == animal.id,
                Animal.origin == AnimalOrigin.BORN_ON_FARM.value,
                Animal.birth_date.is_not(None),
            )
        )
        events += [Event("CALVING", born) for born in calves if born is not None]
        result = compute(events, animal.species, farm_today())
        return ReproductionIndicatorsRead(**result.__dict__)

    async def add_milk(self, animal_id: UUID, data: MilkCreate, user: User) -> MilkProduction:
        animal = await self._writable_female(animal_id, user, "milk records")
        record = MilkProduction(animal_id=animal.id, recorded_by=user.id, **data.model_dump())
        self.session.add(record)
        await self.session.commit()
        return record

    async def list_milk(self, animal_id: UUID, user: User) -> list[MilkProduction]:
        animal = await self._readable(animal_id, user)
        statement = (
            select(MilkProduction)
            .where(MilkProduction.animal_id == animal.id)
            .order_by(MilkProduction.produced_at.desc())
            .limit(500)
        )
        return list(await self.session.scalars(statement))

    async def _readable(self, animal_id: UUID, user: User) -> Animal:
        animal = await self.members.get_animal(animal_id)
        await self.members.member_role(animal.farm_id, user)
        return animal

    async def _writable_female(self, animal_id: UUID, user: User, what: str) -> Animal:
        animal = await self.members.get_animal(animal_id)
        if await self.members.member_role(animal.farm_id, user) == READ_ONLY:
            raise PermissionDenied(f"Read-only members cannot record {what}")
        if animal.origin == AnimalOrigin.ANCESTOR.value:
            raise SpatialRuleViolation("An ancestor never lived on the farm")
        if animal.sex == "MALE":
            raise SpatialRuleViolation(f"Only females have {what}")
        return animal
