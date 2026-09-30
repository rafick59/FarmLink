"""The farm map's background image (plan, drone photo): send, set, versions, file."""

from __future__ import annotations

import hashlib
import re
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Header, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core.config import get_settings
from app.core.exceptions import FarmPulseError, FileTooLarge, ResourceNotFound, UnsupportedFile
from app.models.user import User
from app.schemas.map_background import CalibrationIn, MapBackgroundRead
from app.services.map_background_service import MapBackgroundService

router = APIRouter()
Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
HASH = r"^[0-9a-f]{64}$"


async def _content(upload: UploadFile) -> bytes:
    """Read at most the allowed size: a bigger file is refused without reading it all."""
    limit_mb = get_settings().MAP_BACKGROUND_MAX_MB
    content = await upload.read(limit_mb * 1024 * 1024 + 1)
    if len(content) > limit_mb * 1024 * 1024:
        raise http_error(FileTooLarge(f"A map image is {limit_mb} MB at most"))
    if not content:
        raise http_error(UnsupportedFile("The file is empty"))
    return content


@router.post(
    "/farms/{farm_id}/map/backgrounds",
    response_model=MapBackgroundRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_background(
    farm_id: UUID, session: Session, user: CurrentUser, file: Annotated[UploadFile, File()]
) -> MapBackgroundRead:
    """A new version, active at once; it still has to be set on the map (calibration)."""
    content = await _content(file)
    try:
        return await MapBackgroundService(session).upload(farm_id, content, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/farms/{farm_id}/map/background", response_model=MapBackgroundRead)
async def active_background(
    farm_id: UUID,
    session: Session,
    user: CurrentUser,
    if_none_match: Annotated[str | None, Header()] = None,
) -> Response:
    """The current version. 204 when there is none; 304 when the phone already has it."""
    try:
        background = await MapBackgroundService(session).active(farm_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    if background is None:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    body = background.model_dump_json()
    etag = f'"{hashlib.sha256(body.encode()).hexdigest()[:32]}"'
    headers = {"ETag": etag, "Cache-Control": "private, no-cache"}
    if if_none_match and etag in {tag.strip() for tag in if_none_match.split(",")}:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


@router.get("/farms/{farm_id}/map/backgrounds", response_model=list[MapBackgroundRead])
async def background_versions(
    farm_id: UUID, session: Session, user: CurrentUser
) -> list[MapBackgroundRead]:
    """The kept versions, newest first (date, author, setting)."""
    try:
        return await MapBackgroundService(session).versions(farm_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.put(
    "/farms/{farm_id}/map/backgrounds/{background_id}/calibration",
    response_model=MapBackgroundRead,
)
async def calibrate_background(
    farm_id: UUID, background_id: UUID, data: CalibrationIn, session: Session, user: CurrentUser
) -> MapBackgroundRead:
    try:
        return await MapBackgroundService(session).calibrate(farm_id, background_id, data, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post(
    "/farms/{farm_id}/map/backgrounds/{background_id}/restore",
    response_model=MapBackgroundRead,
)
async def restore_background(
    farm_id: UUID, background_id: UUID, session: Session, user: CurrentUser
) -> MapBackgroundRead:
    """This version becomes the current one again, with its own setting."""
    try:
        return await MapBackgroundService(session).restore(farm_id, background_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error


@router.get("/map/bg/{file_hash}.webp", response_class=FileResponse)
async def background_file(file_hash: str, session: Session, user: CurrentUser) -> FileResponse:
    """The image itself. Its address changes with its content: kept for a year."""
    if not re.fullmatch(HASH, file_hash):
        raise http_error(ResourceNotFound("Background image not found"))
    try:
        path = await MapBackgroundService(session).file(file_hash, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return FileResponse(
        path,
        media_type="image/webp",
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
