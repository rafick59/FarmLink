from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.core.exceptions import PermissionDenied, ResourceNotFound
from app.models.business import Alert
from app.models.user import User
from app.schemas.business import (
    AlertRead,
    AlertUpdate,
    HealthRecordCreate,
    MilkProductionCreate,
    ReproductionEventCreate,
    WeightCreate,
)
from app.services.livestock_service import LivestockService

router = APIRouter()


def _error(error: Exception) -> HTTPException:
    status_code = (
        status.HTTP_404_NOT_FOUND
        if isinstance(error, ResourceNotFound)
        else status.HTTP_403_FORBIDDEN
    )
    return HTTPException(status_code=status_code, detail=str(error))


@router.post("/weights", status_code=status.HTTP_201_CREATED)
async def add_weight(
    data: WeightCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    try:
        return await LivestockService(session).add_weight(data, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error


@router.post("/health", status_code=status.HTTP_201_CREATED)
async def add_health_record(
    data: HealthRecordCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    try:
        return await LivestockService(session).add_health_record(data, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error


@router.post("/reproduction", status_code=status.HTTP_201_CREATED)
async def add_reproduction_event(
    data: ReproductionEventCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    try:
        return await LivestockService(session).add_reproduction_event(data, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error


@router.post("/milk", status_code=status.HTTP_201_CREATED)
async def add_milk_production(
    data: MilkProductionCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    try:
        return await LivestockService(session).add_milk_production(data, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error


@router.get("/alerts", response_model=list[AlertRead])
async def list_alerts(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[AlertRead]:
    alerts = await LivestockService(session).list_alerts(current_user)
    return [alert_read(alert) for alert in alerts]


@router.patch("/alerts/{alert_id}", response_model=AlertRead)
async def update_alert(
    alert_id: UUID,
    data: AlertUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AlertRead:
    try:
        return alert_read(
            await LivestockService(session).update_alert(alert_id, data.status, current_user)
        )
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error


def alert_read(alert: Alert) -> AlertRead:
    return AlertRead(
        id=alert.id,
        farm_id=alert.farm_id,
        animal_id=alert.animal_id,
        alert_type=alert.alert_type,
        severity=alert.severity,
        status=alert.status,
        title=alert.title,
        message=alert.message,
        occurred_at=alert.occurred_at,
        resolved_at=alert.resolved_at,
        vet_verdict=alert.vet_verdict,
        farmer_feedback=alert.farmer_feedback,
    )
