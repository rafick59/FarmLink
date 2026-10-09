from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RoleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str | None = None


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    password: str = Field(min_length=8, max_length=128)
    role_names: list[str] = Field(default_factory=list)
    is_active: bool = True
    is_superuser: bool = False


class UserPasswordUpdate(BaseModel):
    password: str = Field(min_length=8, max_length=128)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    full_name: str
    phone: str | None = None
    is_active: bool
    is_superuser: bool
    roles: list[RoleRead] = Field(default_factory=list)
    # Address of the profile photo (under the API prefix); None = show the initials.
    avatar_url: str | None = None


class UserFarmLink(BaseModel):
    """A farm the account is attached to, with its role there."""

    farm_id: UUID
    farm_name: str
    role_name: str
    active: bool


class UserListItem(UserRead):
    """An account as the administrator's list shows it: with its farms."""

    farms: list[UserFarmLink] = Field(default_factory=list)


class ProfileUpdate(BaseModel):
    """What every account changes about itself."""

    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=40)


class OwnPasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AdminUserUpdate(BaseModel):
    """What the system administrator changes on any account."""

    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    is_active: bool | None = None
