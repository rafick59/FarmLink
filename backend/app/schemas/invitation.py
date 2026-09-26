from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.schemas.auth import TokenPair

InvitableRole = Literal["FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "FARM_WORKER", "READ_ONLY"]


class InvitationCreate(BaseModel):
    role_name: InvitableRole
    expires_in_days: int | None = Field(default=None, ge=1, le=30)


class InvitationCreated(BaseModel):
    """Returned once: the clear code is never stored nor shown again."""

    id: UUID
    farm_id: UUID
    role_name: str
    code: str
    accept_path: str
    expires_at: datetime


class InvitationPreview(BaseModel):
    farm_id: UUID
    farm_name: str
    role_name: str
    expires_at: datetime


class InvitationAccept(BaseModel):
    """Account details, required only when the person is not signed in."""

    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=40)


class InvitationAccepted(BaseModel):
    farm_id: UUID
    farm_name: str
    role_name: str
    tokens: TokenPair | None = None


class MyFarmRead(BaseModel):
    farm_id: UUID
    name: str
    code: str
    role_name: str
    open_alerts: int
    critical_alerts: int


class InvitationPending(BaseModel):
    """A pending invitation (its code is shown only once, when created)."""

    id: UUID
    role_name: str
    expires_at: datetime
    created_at: datetime
