from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.exceptions import FarmPulseError
from app.models.user import User
from app.schemas.task import (
    AssignablePerson,
    TaskCreate,
    TaskDone,
    TaskRead,
    TaskReopen,
    TaskUpdate,
)
from app.services.task_service import TaskService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/farms/{farm_id}/tasks", response_model=list[TaskRead])
async def list_tasks(
    farm_id: UUID,
    session: Session,
    user: CurrentUser,
    scope: Literal["all", "mine", "given"] = "all",
    status_filter: Annotated[
        Literal["TODO", "IN_PROGRESS", "DONE"] | None, Query(alias="status")
    ] = None,
) -> list[TaskRead]:
    try:
        return await TaskService(session).list(farm_id, user, scope, status_filter)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/farms/{farm_id}/tasks/assignable", response_model=list[AssignablePerson])
async def assignable_people(
    farm_id: UUID, session: Session, user: CurrentUser
) -> list[AssignablePerson]:
    try:
        return await TaskService(session).assignable(farm_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/farms/{farm_id}/tasks", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
async def create_task(
    farm_id: UUID, data: TaskCreate, session: Session, user: CurrentUser
) -> TaskRead:
    service = TaskService(session)
    try:
        return await service.read(await service.create(farm_id, data, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/tasks/{task_id}", response_model=TaskRead)
async def get_task(task_id: UUID, session: Session, user: CurrentUser) -> TaskRead:
    service = TaskService(session)
    try:
        return await service.read(await service.get(task_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.patch("/tasks/{task_id}", response_model=TaskRead)
async def update_task(
    task_id: UUID, data: TaskUpdate, session: Session, user: CurrentUser
) -> TaskRead:
    service = TaskService(session)
    try:
        return await service.read(await service.update(task_id, data, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/tasks/{task_id}/start", response_model=TaskRead)
async def start_task(task_id: UUID, session: Session, user: CurrentUser) -> TaskRead:
    service = TaskService(session)
    try:
        return await service.read(await service.start(task_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/tasks/{task_id}/done", response_model=TaskRead)
async def finish_task(
    task_id: UUID, data: TaskDone, session: Session, user: CurrentUser
) -> TaskRead:
    service = TaskService(session)
    try:
        task, _following = await service.done(task_id, data, user)
        return await service.read(task)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/tasks/{task_id}/reopen", response_model=TaskRead)
async def reopen_task(
    task_id: UUID, data: TaskReopen, session: Session, user: CurrentUser
) -> TaskRead:
    service = TaskService(session)
    try:
        return await service.read(await service.reopen(task_id, data, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: UUID, session: Session, user: CurrentUser) -> Response:
    try:
        await TaskService(session).delete(task_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
