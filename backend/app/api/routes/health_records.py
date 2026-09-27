"""GET / POST /animals/{animal_id}/<register> for each health register, typed per register."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Body, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.exceptions import FarmPulseError
from app.models.user import User
from app.services.health_record_service import REGISTERS, HealthRecordService, Register

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


def _add_routes(register: Register) -> None:
    async def list_records(animal_id: UUID, session: Session, user: CurrentUser) -> list[Any]:
        try:
            records = await HealthRecordService(session).list(register, animal_id, user)
        except FarmPulseError as error:
            raise http_error(error) from error
        return [register.read.model_validate(record) for record in records]

    async def add_record(
        animal_id: UUID,
        data: Annotated[register.create, Body()],  # type: ignore[name-defined]
        session: Session,
        user: CurrentUser,
    ) -> Any:
        try:
            record = await HealthRecordService(session).add(register, animal_id, data, user)
        except FarmPulseError as error:
            raise http_error(error) from error
        return register.read.model_validate(record)

    async def update_record(
        animal_id: UUID,
        record_id: UUID,
        data: Annotated[register.create, Body()],  # type: ignore[name-defined]
        session: Session,
        user: CurrentUser,
    ) -> Any:
        try:
            record = await HealthRecordService(session).update(
                register, animal_id, record_id, data, user
            )
        except FarmPulseError as error:
            raise http_error(error) from error
        return register.read.model_validate(record)

    name = register.path.replace("-", "_")
    router.add_api_route(
        f"/animals/{{animal_id}}/{register.path}",
        list_records,
        methods=["GET"],
        response_model=list[register.read],  # type: ignore[name-defined]
        name=f"list_{name}",
    )
    router.add_api_route(
        f"/animals/{{animal_id}}/{register.path}",
        add_record,
        methods=["POST"],
        response_model=register.read,
        status_code=status.HTTP_201_CREATED,
        name=f"add_{name}",
    )
    # A full replacement, so every cross-field rule of the register is checked again.
    router.add_api_route(
        f"/animals/{{animal_id}}/{register.path}/{{record_id}}",
        update_record,
        methods=["PUT"],
        response_model=register.read,
        name=f"update_{name}",
    )


for _register in REGISTERS:
    _add_routes(_register)
