"""The animal's medical record: one timeline of every health, reproduction and herd event.

Daily milk records are left out (they have their own production view).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import date, datetime, time
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time import FARM_TIMEZONE
from app.models.animal import Animal, Movement
from app.models.business import Alert, HealthRecord, ReproductionEvent
from app.models.user import User
from app.models.veterinary import (
    AnimalWatch,
    Diagnosis,
    Treatment,
    VetVisit,
    vet_visit_animals,
)
from app.schemas.business import AlertRead
from app.schemas.livestock import MovementRead
from app.schemas.production import ReproductionRead
from app.schemas.veterinary import DiagnosisRead, TreatmentRead
from app.services.health_record_service import REGISTERS
from app.services.veterinary_service import VeterinaryService

TIMELINE_LIMIT = 500


class TimelineItem(BaseModel):
    type: str
    id: UUID
    occurred_on: date  # farm day, always set
    occurred_at: datetime | None  # when the time of day is known
    author_id: UUID | None
    data: dict[str, Any]


def _day(moment: datetime) -> date:
    return moment.astimezone(ZoneInfo(FARM_TIMEZONE)).date()


def _item(
    kind: str, record_id: UUID, when: date | datetime, author: UUID | None, data: BaseModel | dict
) -> TimelineItem:
    moment = when if isinstance(when, datetime) else None
    return TimelineItem(
        type=kind,
        id=record_id,
        occurred_on=_day(when) if isinstance(when, datetime) else when,
        occurred_at=moment,
        author_id=author,
        data=data.model_dump(mode="json") if isinstance(data, BaseModel) else data,
    )


# Register path → timeline type.
REGISTER_TYPES = {
    "vaccinations": "VACCINATION",
    "dewormings": "DEWORMING",
    "screenings": "SCREENING",
    "clinical-exams": "CLINICAL_EXAM",
    "mastitis": "MASTITIS",
    "lameness": "LAMENESS",
}
TIMELINE_TYPES = (
    "DIAGNOSIS",
    "TREATMENT",
    *REGISTER_TYPES.values(),
    "REPRODUCTION",
    "MOVEMENT",
    "VET_VISIT",
    "ALERT",
    "WATCH",
    "OBSERVATION",
)


class MedicalRecordService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.vet = VeterinaryService(session)

    async def timeline(
        self,
        animal_id: UUID,
        user: User,
        types: set[str] | None = None,
        since: date | None = None,
        until: date | None = None,
    ) -> list[TimelineItem]:
        animal = await self.vet.get_animal(animal_id)
        await self.vet.member_role(animal.farm_id, user)
        wanted = set(TIMELINE_TYPES) if not types else types & set(TIMELINE_TYPES)

        sources: dict[str, Callable[[Animal], Awaitable[list[TimelineItem]]]] = {
            "DIAGNOSIS": self._diagnoses,
            "TREATMENT": self._treatments,
            "REPRODUCTION": self._reproduction,
            "MOVEMENT": self._movements,
            "VET_VISIT": self._visits,
            "ALERT": self._alerts,
            "WATCH": self._watches,
            "OBSERVATION": self._observations,
        }
        items: list[TimelineItem] = []
        for kind in wanted:
            if kind in sources:
                items += await sources[kind](animal)
        for register in REGISTERS:
            if REGISTER_TYPES[register.path] in wanted:
                items += await self._register(animal, register)

        items = [
            item
            for item in items
            if (since is None or item.occurred_on >= since)
            and (until is None or item.occurred_on <= until)
        ]
        items.sort(
            key=lambda item: (
                item.occurred_on,
                item.occurred_at or datetime.combine(item.occurred_on, time.max).astimezone(),
            ),
            reverse=True,
        )
        return items[:TIMELINE_LIMIT]

    async def _all(self, statement) -> list:
        return list(await self.session.scalars(statement))

    async def _diagnoses(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(select(Diagnosis).where(Diagnosis.animal_id == animal.id))
        return [
            _item(
                "DIAGNOSIS", row.id, row.diagnosed_at, row.vet_id, DiagnosisRead.model_validate(row)
            )
            for row in rows
        ]

    async def _treatments(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(select(Treatment).where(Treatment.animal_id == animal.id))
        return [
            _item(
                "TREATMENT",
                row.id,
                row.start_date,
                row.vet_id or row.recorded_by,
                TreatmentRead.model_validate(row),
            )
            for row in rows
        ]

    async def _register(self, animal: Animal, register) -> list[TimelineItem]:
        model = register.model
        rows = await self._all(select(model).where(model.animal_id == animal.id))
        return [
            _item(
                REGISTER_TYPES[register.path],
                row.id,
                getattr(row, register.date_field),
                row.recorded_by,
                register.read.model_validate(row),
            )
            for row in rows
        ]

    async def _reproduction(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(
            select(ReproductionEvent).where(ReproductionEvent.animal_id == animal.id)
        )
        return [
            _item(
                "REPRODUCTION",
                row.id,
                row.occurred_at,
                row.recorded_by,
                ReproductionRead.model_validate(row),
            )
            for row in rows
        ]

    async def _movements(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(select(Movement).where(Movement.animal_id == animal.id))
        return [
            _item(
                "MOVEMENT",
                row.id,
                row.occurred_on,
                row.recorded_by,
                MovementRead.model_validate(row),
            )
            for row in rows
        ]

    async def _visits(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(
            select(VetVisit)
            .join(vet_visit_animals, vet_visit_animals.c.visit_id == VetVisit.id)
            .where(vet_visit_animals.c.animal_id == animal.id)
        )
        return [
            _item(
                "VET_VISIT",
                row.id,
                row.done_at or row.planned_for,
                row.vet_id,
                await self.vet.visit_read(row),
            )
            for row in rows
        ]

    async def _alerts(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(select(Alert).where(Alert.animal_id == animal.id))
        return [
            _item(
                "ALERT",
                row.id,
                row.occurred_at,
                None,
                AlertRead.model_validate(row, from_attributes=True),
            )
            for row in rows
        ]

    async def _watches(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(select(AnimalWatch).where(AnimalWatch.animal_id == animal.id))
        return [
            _item(
                "WATCH",
                row.id,
                row.created_at,
                row.vet_id,
                {
                    "until": row.until.isoformat(),
                    "reason": row.reason,
                    "sensitivity_pct": row.sensitivity_pct,
                    "ended_at": row.ended_at.isoformat() if row.ended_at else None,
                },
            )
            for row in rows
        ]

    async def _observations(self, animal: Animal) -> list[TimelineItem]:
        rows = await self._all(select(HealthRecord).where(HealthRecord.animal_id == animal.id))
        return [
            _item(
                "OBSERVATION",
                row.id,
                row.recorded_at,
                row.recorded_by,
                {
                    "record_type": row.record_type,
                    "diagnosis": row.diagnosis,
                    "severity": row.severity,
                    "details": row.details,
                },
            )
            for row in rows
        ]
