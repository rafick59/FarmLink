from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.exceptions import (
    FarmPulseError,
    PermissionDenied,
    ResourceNotFound,
    SpatialRuleViolation,
)
from app.models.user import User
from app.schemas.livestock import (
    AnimalCreate,
    AnimalFamily,
    AnimalRead,
    AnimalUpdate,
    BirthCreate,
    Esp32Assignment,
    Esp32Create,
    Esp32Read,
    Esp32Update,
    GatewayReceptionRead,
    LocationRead,
    MovementCreate,
    MovementRead,
    RouteRead,
    SensorMeasurementRead,
)
from app.services.livestock_service import LivestockService

router = APIRouter()


def _http_error(error: Exception) -> HTTPException:
    if isinstance(error, ResourceNotFound):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error))
    if isinstance(error, PermissionDenied):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error))
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error))


@router.get("", response_model=list[AnimalRead])
async def list_animals(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
    farm_id: UUID | None = None,
    include_ancestors: bool = False,
) -> list[AnimalRead]:
    """The herd; with include_ancestors, also the pedigree-only ancestors (for parent pickers)."""
    try:
        return await LivestockService(session).list_animals(
            current_user, farm_id, include_ancestors
        )
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.post("/births", response_model=AnimalRead, status_code=status.HTTP_201_CREATED)
async def create_birth(
    data: BirthCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AnimalRead:
    try:
        return await LivestockService(session).create_birth(data, current_user)
    except (PermissionDenied, ResourceNotFound, SpatialRuleViolation) as error:
        raise _http_error(error) from error


@router.post("", response_model=AnimalRead, status_code=status.HTTP_201_CREATED)
async def create_animal(
    data: AnimalCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AnimalRead:
    try:
        return await LivestockService(session).create_animal(data, current_user)
    except (PermissionDenied, ResourceNotFound, SpatialRuleViolation) as error:
        raise _http_error(error) from error


@router.get("/by-device/{esp32_identifier}", response_model=AnimalRead)
async def get_animal_by_device(
    esp32_identifier: str,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AnimalRead:
    service = LivestockService(session)
    device = await service.repository.find_device_by_identifier(esp32_identifier)
    if device is None or device.animal_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Animal not found")
    try:
        return await service.get_animal(device.animal_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}", response_model=AnimalRead)
async def get_animal(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AnimalRead:
    try:
        return await LivestockService(session).get_animal(animal_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}/family", response_model=AnimalFamily)
async def get_family(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AnimalFamily:
    try:
        return await LivestockService(session).get_family(animal_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.patch("/{animal_id}", response_model=AnimalRead)
async def update_animal(
    animal_id: UUID,
    data: AnimalUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> AnimalRead:
    try:
        return await LivestockService(session).update_animal(animal_id, data, current_user)
    except (PermissionDenied, ResourceNotFound, SpatialRuleViolation) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}/current-location", response_model=LocationRead | None)
async def current_location(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> LocationRead | None:
    try:
        return await LivestockService(session).current_location(animal_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}/location-history", response_model=list[LocationRead])
async def location_history(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[LocationRead]:
    try:
        return await LivestockService(session).location_history(animal_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}/network-route-history", response_model=list[RouteRead])
async def animal_route_history(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[RouteRead]:
    service = LivestockService(session)
    animal = await service.repository.get_animal(animal_id)
    if animal is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Animal not found")
    active_device = next((device for device in animal.esp32_devices if device.is_active), None)
    if active_device is None:
        return []
    try:
        return await service.route_history(active_device.id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}/measurements", response_model=list[SensorMeasurementRead])
async def animal_measurements(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[SensorMeasurementRead]:
    try:
        return await LivestockService(session).measurements(animal_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


device_router = APIRouter()


@device_router.get("", response_model=list[Esp32Read])
async def list_devices(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[Esp32Read]:
    return await LivestockService(session).list_devices(current_user)


@device_router.post("", response_model=Esp32Read, status_code=status.HTTP_201_CREATED)
async def create_device(
    data: Esp32Create,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Esp32Read:
    try:
        return await LivestockService(session).create_device(data, current_user)
    except (PermissionDenied, ResourceNotFound, SpatialRuleViolation) as error:
        raise _http_error(error) from error


@device_router.get("/{device_id}", response_model=Esp32Read)
async def get_device(
    device_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Esp32Read:
    try:
        return await LivestockService(session).get_device(device_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@device_router.patch("/{device_id}", response_model=Esp32Read)
async def update_device(
    device_id: UUID,
    data: Esp32Update,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Esp32Read:
    try:
        return await LivestockService(session).update_device(device_id, data, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@device_router.post("/{device_id}/assign-animal", response_model=Esp32Read)
async def assign_device(
    device_id: UUID,
    data: Esp32Assignment,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Esp32Read:
    try:
        return await LivestockService(session).assign_device(device_id, data, current_user)
    except (PermissionDenied, ResourceNotFound, SpatialRuleViolation) as error:
        raise _http_error(error) from error


@device_router.post("/{device_id}/unassign-animal", response_model=Esp32Read)
async def unassign_device(
    device_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Esp32Read:
    try:
        return await LivestockService(session).unassign_device(device_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@device_router.get("/{device_id}/route-history", response_model=list[RouteRead])
async def device_route_history(
    device_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[RouteRead]:
    try:
        return await LivestockService(session).route_history(device_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@device_router.get("/{device_id}/receptions", response_model=list[GatewayReceptionRead])
async def device_receptions(
    device_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[GatewayReceptionRead]:
    try:
        return await LivestockService(session).receptions(device_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _http_error(error) from error


@router.get("/{animal_id}/movements", response_model=list[MovementRead])
async def list_movements(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[MovementRead]:
    try:
        movements = await LivestockService(session).list_movements(animal_id, current_user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return [MovementRead.model_validate(movement) for movement in movements]


@router.post(
    "/{animal_id}/movements", response_model=MovementRead, status_code=status.HTTP_201_CREATED
)
async def add_movement(
    animal_id: UUID,
    data: MovementCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> MovementRead:
    try:
        movement = await LivestockService(session).add_movement(animal_id, data, current_user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return MovementRead.model_validate(movement)


@router.delete("/{animal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_animal(
    animal_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    try:
        await LivestockService(session).delete_animal(animal_id, current_user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
