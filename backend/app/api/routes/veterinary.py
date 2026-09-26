from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.api.routes.business import alert_read
from app.core.exceptions import FarmPulseError
from app.models.user import User
from app.schemas.business import AlertRead
from app.schemas.veterinary import (
    AlertFeedback,
    AnimalDiagnosisCreate,
    DiagnosisCreate,
    DiagnosisRead,
)
from app.services.veterinary_service import VeterinaryService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post(
    "/alerts/{alert_id}/diagnosis",
    response_model=DiagnosisRead,
    status_code=status.HTTP_201_CREATED,
)
async def diagnose_alert(
    alert_id: UUID, data: DiagnosisCreate, session: Session, user: CurrentUser
) -> DiagnosisRead:
    try:
        diagnosis = await VeterinaryService(session).diagnose_alert(alert_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return DiagnosisRead.model_validate(diagnosis)


@router.post("/alerts/{alert_id}/feedback", response_model=AlertRead)
async def alert_feedback(
    alert_id: UUID, data: AlertFeedback, session: Session, user: CurrentUser
) -> AlertRead:
    try:
        return alert_read(await VeterinaryService(session).alert_feedback(alert_id, data, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/animals/{animal_id}/diagnoses", response_model=list[DiagnosisRead])
async def list_diagnoses(
    animal_id: UUID, session: Session, user: CurrentUser
) -> list[DiagnosisRead]:
    try:
        diagnoses = await VeterinaryService(session).list_diagnoses(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return [DiagnosisRead.model_validate(diagnosis) for diagnosis in diagnoses]


@router.post(
    "/animals/{animal_id}/diagnoses",
    response_model=DiagnosisRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_diagnosis(
    animal_id: UUID, data: AnimalDiagnosisCreate, session: Session, user: CurrentUser
) -> DiagnosisRead:
    try:
        diagnosis = await VeterinaryService(session).add_diagnosis(animal_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return DiagnosisRead.model_validate(diagnosis)
