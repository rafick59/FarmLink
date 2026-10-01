from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import READ_ONLY, VETERINARIAN
from app.models.animal import AnimalOrigin
from app.models.health_records import (
    AnimalRecordMixin,
    ClinicalExam,
    Deworming,
    LamenessRecord,
    MastitisRecord,
    Screening,
    Vaccination,
)
from app.models.user import User
from app.schemas.health_records import (
    ClinicalExamCreate,
    ClinicalExamRead,
    DewormingCreate,
    DewormingRead,
    LamenessCreate,
    LamenessRead,
    MastitisCreate,
    MastitisRead,
    ScreeningCreate,
    ScreeningRead,
    VaccinationCreate,
    VaccinationRead,
)
from app.services.notification_service import notify_vet_act, publish
from app.services.veterinary_service import VeterinaryService


@dataclass(frozen=True)
class Register:
    """One health register: its table, its payloads and the date it is sorted by."""

    path: str
    model: type[AnimalRecordMixin]
    create: type[BaseModel]
    read: type[BaseModel]
    date_field: str


REGISTERS = (
    Register("vaccinations", Vaccination, VaccinationCreate, VaccinationRead, "administered_on"),
    Register("dewormings", Deworming, DewormingCreate, DewormingRead, "administered_on"),
    Register("screenings", Screening, ScreeningCreate, ScreeningRead, "tested_on"),
    Register("clinical-exams", ClinicalExam, ClinicalExamCreate, ClinicalExamRead, "examined_at"),
    Register("mastitis", MastitisRecord, MastitisCreate, MastitisRead, "detected_on"),
    Register("lameness", LamenessRecord, LamenessCreate, LamenessRead, "observed_on"),
)


# The veterinarian's entries the owner and the manager are told about.
VET_ACTS: dict[type, tuple[str, tuple[str, ...], str]] = {
    Screening: ("VET_SCREENING", ("disease", "result"), "tested_on"),
    Vaccination: ("VET_VACCINATION", ("vaccine", "disease"), "administered_on"),
    Deworming: ("VET_DEWORMING", ("product",), "administered_on"),
}


class HealthRecordService:
    """Every member except read-only may fill the health registers; the author's
    role is stored so a veterinarian's entry can be told from a breeder's."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    async def add(
        self, register: Register, animal_id: UUID, data: BaseModel, user: User
    ) -> AnimalRecordMixin:
        animal = await self.members.get_animal(animal_id)
        role = await self.members.member_role(animal.farm_id, user)
        if role == READ_ONLY:
            raise PermissionDenied("Read-only members cannot fill the health registers")
        if animal.origin == AnimalOrigin.ANCESTOR.value:
            raise SpatialRuleViolation("An ancestor never lived on the farm")
        values = data.model_dump()
        if register.model is ClinicalExam and values["examined_at"] is None:
            values["examined_at"] = datetime.now(timezone.utc)
        # Each register model takes these columns; the mixin type alone does not say so.
        model: Any = register.model
        record: AnimalRecordMixin = model(
            farm_id=animal.farm_id,
            animal_id=animal.id,
            recorded_by=user.id,
            recorded_role=role,
            **values,
        )
        self.session.add(record)
        notes = []
        vet_act = VET_ACTS.get(register.model) if role == VETERINARIAN else None
        if vet_act is not None:
            kind, fields, date_field = vet_act
            notes = await notify_vet_act(
                self.session,
                vet=user,
                farm_id=animal.farm_id,
                kind=kind,
                animal_id=animal.id,
                animal_label=animal.name or animal.ear_tag,
                data={field: values.get(field) for field in fields},
                day=values.get(date_field),
            )
        await self.session.commit()
        await publish(notes)
        return record

    async def update(
        self, register: Register, animal_id: UUID, record_id: UUID, data: BaseModel, user: User
    ) -> AnimalRecordMixin:
        """Correct an entry. A veterinarian's entry stays the veterinarian's to change."""
        record = await self.session.get(register.model, record_id)
        if record is None or record.animal_id != animal_id:
            raise ResourceNotFound("Record not found")
        role = await self.members.member_role(record.farm_id, user)
        if role == READ_ONLY:
            raise PermissionDenied("Read-only members cannot fill the health registers")
        if record.recorded_role == VETERINARIAN and role != VETERINARIAN:
            raise PermissionDenied("Only a veterinarian can change a veterinarian's entry")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(record, field, value)
        await self.session.commit()
        return record

    async def list(
        self, register: Register, animal_id: UUID, user: User
    ) -> list[AnimalRecordMixin]:
        animal = await self.members.get_animal(animal_id)
        await self.members.member_role(animal.farm_id, user)
        model = register.model
        statement = (
            select(model)
            .where(model.animal_id == animal.id)
            .order_by(getattr(model, register.date_field).desc(), model.created_at.desc())
        )
        return list(await self.session.scalars(statement))
