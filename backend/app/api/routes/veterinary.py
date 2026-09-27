from __future__ import annotations

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import FarmAccess, get_async_session, get_current_user, require_role
from app.api.errors import http_error
from app.api.routes.business import alert_read
from app.core.exceptions import FarmPulseError
from app.core.permissions import FARM_ADMINS, FARM_MANAGER, VETERINARIANS
from app.models.user import User
from app.schemas.business import AlertRead
from app.schemas.veterinary import (
    AlertFeedback,
    AnimalDiagnosisCreate,
    DiagnosisCreate,
    DiagnosisRead,
    ThresholdRead,
    ThresholdsUpdate,
    TreatmentCreate,
    TreatmentRead,
    TreatmentUpdate,
    VisitCreate,
    VisitRead,
    VisitUpdate,
    WatchCreate,
    WatchRead,
    WithdrawalRead,
)
from app.services.threshold_service import ThresholdService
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


@router.put("/animals/{animal_id}/diagnoses/{diagnosis_id}", response_model=DiagnosisRead)
async def update_diagnosis(
    animal_id: UUID,
    diagnosis_id: UUID,
    data: DiagnosisCreate,
    session: Session,
    user: CurrentUser,
) -> DiagnosisRead:
    try:
        diagnosis = await VeterinaryService(session).update_diagnosis(
            animal_id, diagnosis_id, data, user
        )
    except FarmPulseError as error:
        raise http_error(error) from error
    return DiagnosisRead.model_validate(diagnosis)


@router.get("/animals/{animal_id}/treatments", response_model=list[TreatmentRead])
async def list_treatments(
    animal_id: UUID, session: Session, user: CurrentUser
) -> list[TreatmentRead]:
    try:
        treatments = await VeterinaryService(session).list_treatments(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return [TreatmentRead.model_validate(treatment) for treatment in treatments]


@router.post(
    "/animals/{animal_id}/treatments",
    response_model=TreatmentRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_treatment(
    animal_id: UUID, data: TreatmentCreate, session: Session, user: CurrentUser
) -> TreatmentRead:
    try:
        treatment = await VeterinaryService(session).add_treatment(animal_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return TreatmentRead.model_validate(treatment)


@router.patch("/animals/{animal_id}/treatments/{treatment_id}", response_model=TreatmentRead)
async def update_treatment(
    animal_id: UUID,
    treatment_id: UUID,
    data: TreatmentUpdate,
    session: Session,
    user: CurrentUser,
) -> TreatmentRead:
    try:
        treatment = await VeterinaryService(session).update_treatment(
            animal_id, treatment_id, data, user
        )
    except FarmPulseError as error:
        raise http_error(error) from error
    return TreatmentRead.model_validate(treatment)


@router.get("/farms/{farm_id}/withdrawals", response_model=list[WithdrawalRead])
async def withdrawals(
    farm_id: UUID,
    session: Session,
    _access: Annotated[FarmAccess, Depends(require_role())],
    day: date | None = None,
) -> list[WithdrawalRead]:
    return await VeterinaryService(session).withdrawals(farm_id, day)


@router.post(
    "/animals/{animal_id}/watch", response_model=WatchRead, status_code=status.HTTP_201_CREATED
)
async def start_watch(
    animal_id: UUID, data: WatchCreate, session: Session, user: CurrentUser
) -> WatchRead:
    try:
        return await VeterinaryService(session).start_watch(animal_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/animals/{animal_id}/watch", response_model=WatchRead | None)
async def current_watch(animal_id: UUID, session: Session, user: CurrentUser) -> WatchRead | None:
    try:
        return await VeterinaryService(session).current_watch(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.delete("/animals/{animal_id}/watch", status_code=status.HTTP_204_NO_CONTENT)
async def stop_watch(animal_id: UUID, session: Session, user: CurrentUser) -> Response:
    try:
        await VeterinaryService(session).stop_watch(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/farms/{farm_id}/watches", response_model=list[WatchRead])
async def farm_watches(
    farm_id: UUID,
    session: Session,
    _access: Annotated[FarmAccess, Depends(require_role())],
) -> list[WatchRead]:
    return await VeterinaryService(session).farm_watches(farm_id)


@router.get("/farms/{farm_id}/thresholds", response_model=list[ThresholdRead])
async def farm_thresholds(
    farm_id: UUID, session: Session, user: CurrentUser
) -> list[ThresholdRead]:
    try:
        return await ThresholdService(session).farm_thresholds(farm_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.put("/farms/{farm_id}/thresholds", response_model=list[ThresholdRead])
async def set_farm_thresholds(
    farm_id: UUID, data: ThresholdsUpdate, session: Session, user: CurrentUser
) -> list[ThresholdRead]:
    try:
        return await ThresholdService(session).set_farm_thresholds(farm_id, data.values, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/animals/{animal_id}/thresholds", response_model=list[ThresholdRead])
async def animal_thresholds(
    animal_id: UUID, session: Session, user: CurrentUser
) -> list[ThresholdRead]:
    try:
        return await ThresholdService(session).animal_thresholds(animal_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.put("/animals/{animal_id}/thresholds", response_model=list[ThresholdRead])
async def set_animal_thresholds(
    animal_id: UUID, data: ThresholdsUpdate, session: Session, user: CurrentUser
) -> list[ThresholdRead]:
    try:
        return await ThresholdService(session).set_animal_thresholds(animal_id, data.values, user)
    except FarmPulseError as error:
        raise http_error(error) from error


# Planning visits: veterinarians, the farm owner and the manager.
visit_planners = require_role(*FARM_ADMINS, FARM_MANAGER, *VETERINARIANS)


@router.get("/farms/{farm_id}/vet-visits", response_model=list[VisitRead])
async def list_visits(
    farm_id: UUID,
    session: Session,
    _access: Annotated[FarmAccess, Depends(require_role())],
    scope: Literal["upcoming", "past", "all"] = "all",
) -> list[VisitRead]:
    return await VeterinaryService(session).list_visits(farm_id, scope)


@router.post(
    "/farms/{farm_id}/vet-visits", response_model=VisitRead, status_code=status.HTTP_201_CREATED
)
async def plan_visit(
    farm_id: UUID,
    data: VisitCreate,
    session: Session,
    access: Annotated[FarmAccess, Depends(visit_planners)],
) -> VisitRead:
    try:
        return await VeterinaryService(session).plan_visit(farm_id, data, access.user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.patch("/farms/{farm_id}/vet-visits/{visit_id}", response_model=VisitRead)
async def update_visit(
    farm_id: UUID,
    visit_id: UUID,
    data: VisitUpdate,
    session: Session,
    access: Annotated[FarmAccess, Depends(visit_planners)],
) -> VisitRead:
    try:
        return await VeterinaryService(session).update_visit(farm_id, visit_id, data, access.user)
    except FarmPulseError as error:
        raise http_error(error) from error
