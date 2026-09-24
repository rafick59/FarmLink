from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import Role


class RoleRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_name(self, name: str) -> Role | None:
        return await self.session.scalar(select(Role).where(Role.name == name))

    async def ensure_many(self, names: list[str]) -> list[Role]:
        roles: list[Role] = []
        for name in names:
            normalized = name.strip().upper()
            if not normalized:
                continue
            role = await self.get_by_name(normalized)
            if role is None:
                role = Role(name=normalized)
                self.session.add(role)
                await self.session.flush()
            roles.append(role)
        return roles
