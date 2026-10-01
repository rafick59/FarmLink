from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

import app.models  # noqa: F401  (every table must be known to find a user's history)
from app.core.exceptions import Conflict
from app.core.security import get_password_hash
from app.database.base import Base
from app.models.farm import Farm, UserFarmPermission
from app.models.user import User
from app.repositories.role_repository import RoleRepository
from app.repositories.user_repository import UserRepository
from app.schemas.user import (
    AdminUserUpdate,
    UserCreate,
    UserFarmLink,
    UserListItem,
    UserPasswordUpdate,
    UserRead,
)

# Links that only describe access, not something the person did.
ACCESS_LINKS = {("farm_members", "user_id"), ("user_roles", "user_id")}


class UserService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.users = UserRepository(session)
        self.roles = RoleRepository(session)

    async def list_users(self) -> list[User]:
        return await self.users.list()

    async def list_users_with_farms(self) -> list[UserListItem]:
        """Every account with the farms it is attached to, in one query for all farms."""
        users = await self.users.list()
        statement = (
            select(UserFarmPermission, Farm.name)
            .join(Farm, Farm.id == UserFarmPermission.farm_id)
            .where(UserFarmPermission.user_id.in_([user.id for user in users]))
            .order_by(Farm.name)
        )
        links: dict[UUID, list[UserFarmLink]] = {}
        for member, farm_name in await self.session.execute(statement):
            links.setdefault(member.user_id, []).append(
                UserFarmLink(
                    farm_id=member.farm_id,
                    farm_name=farm_name,
                    role_name=member.role_name,
                    active=member.active,
                )
            )
        return [
            UserListItem(**UserRead.model_validate(user).model_dump(), farms=links.get(user.id, []))
            for user in users
        ]

    async def create_user(self, payload: UserCreate) -> User:
        existing = await self.users.get_by_email(payload.email)
        if existing is not None:
            raise ValueError("A user with this email already exists")

        roles = await self.roles.ensure_many(payload.role_names)
        user = User(
            email=payload.email.lower(),
            full_name=payload.full_name,
            phone=(payload.phone or "").strip() or None,
            hashed_password=get_password_hash(payload.password),
            is_active=payload.is_active,
            is_superuser=payload.is_superuser,
            roles=roles,
        )
        await self.users.add(user)
        await self.session.commit()
        await self.session.refresh(user)
        return user

    async def change_password(self, user_id, payload: UserPasswordUpdate) -> None:
        user = await self.users.get_by_id(user_id)
        if user is None:
            raise ValueError("User not found")
        user.hashed_password = get_password_hash(payload.password)
        await self.session.commit()

    async def delete_user(self, user_id, acting_user_id) -> None:
        if user_id == acting_user_id:
            raise ValueError("You cannot delete the account currently signed in")
        user = await self.users.get_by_id(user_id)
        if user is None:
            raise ValueError("User not found")
        if await self.history_count(user.id):
            raise Conflict(
                "This account has a history (care, documents, animals…): deactivate it instead"
            )
        await self.session.delete(user)
        await self.session.commit()

    async def history_count(self, user_id: UUID) -> int:
        """Rows that name this account as their author (every table pointing to users)."""
        total = 0
        for table in Base.metadata.sorted_tables:
            for foreign_key in table.foreign_keys:
                target = foreign_key.column
                if target.table.name != "users" or target.name != "id":
                    continue
                if (table.name, foreign_key.parent.name) in ACCESS_LINKS:
                    continue
                total += (
                    await self.session.scalar(
                        select(func.count()).select_from(table).where(foreign_key.parent == user_id)
                    )
                    or 0
                )
        return total

    async def update_user(
        self, user_id: UUID, payload: AdminUserUpdate, acting_user_id: UUID
    ) -> User:
        user = await self.users.get_by_id(user_id)
        if user is None:
            raise ValueError("User not found")
        if payload.is_active is False and user_id == acting_user_id:
            raise Conflict("You cannot deactivate the account currently signed in")
        if payload.email is not None and payload.email.lower() != user.email:
            if await self.users.get_by_email(payload.email) is not None:
                raise Conflict("A user with this email already exists")
            user.email = payload.email.lower()
        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if "phone" in payload.model_fields_set:
            user.phone = (payload.phone or "").strip() or None
        if payload.is_active is not None:
            user.is_active = payload.is_active
        await self.session.commit()
        await self.session.refresh(user)
        return user
