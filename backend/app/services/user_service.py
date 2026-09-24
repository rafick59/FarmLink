from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_password_hash
from app.models.user import User
from app.repositories.role_repository import RoleRepository
from app.repositories.user_repository import UserRepository
from app.schemas.user import UserCreate, UserPasswordUpdate


class UserService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.users = UserRepository(session)
        self.roles = RoleRepository(session)

    async def list_users(self) -> list[User]:
        return await self.users.list()

    async def create_user(self, payload: UserCreate) -> User:
        existing = await self.users.get_by_email(payload.email)
        if existing is not None:
            raise ValueError("A user with this email already exists")

        roles = await self.roles.ensure_many(payload.role_names)
        user = User(
            email=payload.email.lower(),
            full_name=payload.full_name,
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
        await self.session.delete(user)
        await self.session.commit()
