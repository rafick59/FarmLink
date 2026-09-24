from __future__ import annotations

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import can_create_zones, can_manage_infrastructure, can_view_farm
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository


class PermissionService:
    def __init__(self, session: AsyncSession) -> None:
        self.repository = FarmPermissionRepository(session)

    async def user_can_view_farm(self, user: User, farm_id: UUID) -> bool:
        permission = await self.repository.get_user_farm_permission(user.id, farm_id)
        return can_view_farm(user, permission)

    async def user_can_create_zones(self, user: User, farm_id: UUID) -> bool:
        permission = await self.repository.get_user_farm_permission(user.id, farm_id)
        return can_create_zones(user, permission)

    async def user_can_manage_infrastructure(self, user: User, farm_id: UUID) -> bool:
        permission = await self.repository.get_user_farm_permission(user.id, farm_id)
        return can_manage_infrastructure(user, permission)
