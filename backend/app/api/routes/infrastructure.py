from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.models.user import User
from app.schemas.infrastructure import LoRaNodeCreate, LoRaNodeRead, LoRaNodeUpdate
from app.services.infrastructure_service import InfrastructureService


def _error(error: Exception) -> HTTPException:
    if isinstance(error, ResourceNotFound):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error))
    if isinstance(error, PermissionDenied):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error))
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error))


lora_router = APIRouter()


@lora_router.get("", response_model=list[LoRaNodeRead])
async def list_lora_nodes(
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[LoRaNodeRead]:
    return await InfrastructureService(session).list_lora(current_user)


@lora_router.post("", response_model=LoRaNodeRead, status_code=status.HTTP_201_CREATED)
async def create_lora_node(
    data: LoRaNodeCreate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> LoRaNodeRead:
    try:
        return await InfrastructureService(session).create_lora(data, current_user)
    except (PermissionDenied, ResourceNotFound, SpatialRuleViolation) as error:
        raise _error(error) from error


@lora_router.get("/{node_id}", response_model=LoRaNodeRead)
async def get_lora_node(
    node_id: UUID,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> LoRaNodeRead:
    try:
        return await InfrastructureService(session).get_lora(node_id, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error


@lora_router.patch("/{node_id}", response_model=LoRaNodeRead)
async def update_lora_node(
    node_id: UUID,
    data: LoRaNodeUpdate,
    session: Annotated[AsyncSession, Depends(get_async_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> LoRaNodeRead:
    try:
        return await InfrastructureService(session).update_lora(node_id, data, current_user)
    except (PermissionDenied, ResourceNotFound) as error:
        raise _error(error) from error
