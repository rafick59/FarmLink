from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.exceptions import FarmPulseError
from app.models.user import User
from app.schemas.production import (
    MilkCreate,
    MilkRead,
    ReproductionCreate,
    ReproductionIndicatorsRead,
    ReproductionRead,
)
from app.services.medical_record_service import MedicalRecordService, TimelineItem
from app.services.production_service import ProductionService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/animals/{animal_id}/reproduction", response_model=list[ReproductionRead])
async def list_reproduction(
    animal_id: UUID, session: Session, user: CurrentUser
) -> list[ReproductionRead]:
    try:
        events = await ProductionService(session).list_reproduction(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return [ReproductionRead.model_validate(event) for event in events]


@router.post(
    "/animals/{animal_id}/reproduction",
    response_model=ReproductionRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_reproduction(
    animal_id: UUID, data: ReproductionCreate, session: Session, user: CurrentUser
) -> ReproductionRead:
    try:
        event = await ProductionService(session).add_reproduction(animal_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return ReproductionRead.model_validate(event)


@router.get(
    "/animals/{animal_id}/reproduction/indicators", response_model=ReproductionIndicatorsRead
)
async def reproduction_indicators(
    animal_id: UUID, session: Session, user: CurrentUser
) -> ReproductionIndicatorsRead:
    try:
        return await ProductionService(session).indicators(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/animals/{animal_id}/milk", response_model=list[MilkRead])
async def list_milk(animal_id: UUID, session: Session, user: CurrentUser) -> list[MilkRead]:
    try:
        records = await ProductionService(session).list_milk(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return [MilkRead.model_validate(record) for record in records]


@router.post(
    "/animals/{animal_id}/milk", response_model=MilkRead, status_code=status.HTTP_201_CREATED
)
async def add_milk(
    animal_id: UUID, data: MilkCreate, session: Session, user: CurrentUser
) -> MilkRead:
    try:
        record = await ProductionService(session).add_milk(animal_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return MilkRead.model_validate(record)


@router.get("/animals/{animal_id}/medical-record", response_model=list[TimelineItem])
async def medical_record(
    animal_id: UUID,
    session: Session,
    user: CurrentUser,
    types: Annotated[list[str] | None, Query(description="e.g. DIAGNOSIS, TREATMENT")] = None,
    since: date | None = None,
    until: date | None = None,
) -> list[TimelineItem]:
    """One timeline of the animal's health, reproduction and herd events, newest first."""
    try:
        return await MedicalRecordService(session).timeline(
            animal_id, user, set(types) if types else None, since, until
        )
    except FarmPulseError as error:
        raise http_error(error) from error
