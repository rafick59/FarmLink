from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.user import User


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_id(self, user_id: UUID) -> User | None:
        statement = (
            select(User)
            .options(selectinload(User.roles), selectinload(User.farm_permissions))
            .where(User.id == user_id)
        )
        return await self.session.scalar(statement)

    async def get_by_email(self, email: str) -> User | None:
        statement = (
            select(User)
            .options(selectinload(User.roles), selectinload(User.farm_permissions))
            .where(User.email == email.lower())
        )
        return await self.session.scalar(statement)

    async def list(self) -> list[User]:
        statement = select(User).options(selectinload(User.roles)).order_by(User.email)
        return list(await self.session.scalars(statement))

    async def add(self, user: User) -> User:
        self.session.add(user)
        await self.session.flush()
        return user
