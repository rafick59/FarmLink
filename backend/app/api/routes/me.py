"""The signed-in account's own profile: name, phone, password, photo."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core import avatar_image
from app.core.config import get_settings
from app.core.exceptions import FileTooLarge, ResourceNotFound, UnsupportedFile
from app.core.media import media_root
from app.core.security import get_password_hash, verify_password
from app.models.user import User
from app.schemas.user import OwnPasswordChange, ProfileUpdate, UserRead

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/me", response_model=UserRead)
async def read_profile(user: CurrentUser) -> User:
    return user


@router.patch("/me", response_model=UserRead)
async def update_profile(data: ProfileUpdate, session: Session, user: CurrentUser) -> User:
    if data.full_name is not None:
        user.full_name = data.full_name.strip()
    if "phone" in data.model_fields_set:
        user.phone = data.phone.strip() or None if data.phone else None
    await session.commit()
    await session.refresh(user)
    return user


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_own_password(data: OwnPasswordChange, session: Session, user: CurrentUser) -> None:
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="The current password is incorrect"
        )
    if data.new_password == data.current_password:
        raise HTTPException(
            status_code=422, detail="The new password must differ from the current one"
        )
    user.hashed_password = get_password_hash(data.new_password)
    await session.commit()


@router.post("/me/avatar", response_model=UserRead)
async def upload_avatar(
    session: Session, user: CurrentUser, file: Annotated[UploadFile, File()]
) -> User:
    """A new profile photo: cropped square, cleaned, kept in WebP; the old one is deleted."""
    limit = avatar_image.max_bytes()
    content = await file.read(limit + 1)  # a bigger file is refused without reading it all
    if len(content) > limit:
        raise http_error(
            FileTooLarge(f"A profile photo is {get_settings().AVATAR_MAX_MB} MB at most")
        )
    if not content:
        raise http_error(UnsupportedFile("The file is empty"))
    try:
        encoded = avatar_image.process(content)
    except avatar_image.InvalidAvatar as error:
        raise http_error(UnsupportedFile(str(error))) from error
    previous = user.avatar_path
    user.avatar_path = avatar_image.save(user.id, encoded)
    await session.commit()
    await session.refresh(user)
    if previous != user.avatar_path:
        avatar_image.remove(previous)
    return user


@router.delete("/me/avatar", response_model=UserRead)
async def delete_avatar(session: Session, user: CurrentUser) -> User:
    """Back to the initials."""
    previous = user.avatar_path
    user.avatar_path = None
    await session.commit()
    await session.refresh(user)
    avatar_image.remove(previous)
    return user


@router.get("/users/{user_id}/avatar", response_class=FileResponse)
async def avatar_file(user_id: UUID, session: Session, _user: CurrentUser) -> FileResponse:
    """An account's photo, for any signed-in person. Its address changes with the photo."""
    owner = await session.get(User, user_id)
    if owner is None or not owner.avatar_path:
        raise http_error(ResourceNotFound("No profile photo"))
    root = media_root()
    path = (root / owner.avatar_path).resolve()
    if root not in path.parents or not path.is_file():
        raise http_error(ResourceNotFound("No profile photo"))
    return FileResponse(
        path,
        media_type="image/webp",
        headers={
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
