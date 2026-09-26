"""The signed-in account's own profile: name, phone, password."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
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
