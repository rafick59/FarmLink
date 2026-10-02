from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.permissions import FARM_WORKER, FarmPermissionSnapshot
from app.models.farm import UserFarmPermission


class FarmPermissionRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_user_farm_permission(
        self, user_id: UUID, farm_id: UUID
    ) -> FarmPermissionSnapshot | None:
        statement = select(UserFarmPermission).where(
            UserFarmPermission.user_id == user_id,
            UserFarmPermission.farm_id == farm_id,
            UserFarmPermission.active.is_(True),
        )
        permission = await self.session.scalar(statement)
        if permission is None:
            return None
        return FarmPermissionSnapshot(
            can_view=permission.can_view,
            can_manage_farm=permission.can_manage_farm,
            can_manage_users=permission.can_manage_users,
            can_manage_infrastructure=permission.can_manage_infrastructure,
            can_create_zones=permission.can_create_zones,
            can_manage_animals=permission.can_manage_animals,
            can_record_animal_data=permission.can_record_animal_data,
            can_manage_health=permission.can_manage_health,
        )

    async def list_viewable_farm_ids(self, user_id: UUID) -> set[UUID]:
        statement = select(UserFarmPermission.farm_id).where(
            UserFarmPermission.user_id == user_id,
            UserFarmPermission.can_view.is_(True),
            UserFarmPermission.active.is_(True),
        )
        return set(await self.session.scalars(statement))

    async def list_infrastructure_farm_ids(self, user_id: UUID) -> set[UUID]:
        """Farms whose collars and gateways this account may see: never as a worker."""
        statement = select(UserFarmPermission.farm_id).where(
            UserFarmPermission.user_id == user_id,
            UserFarmPermission.can_view.is_(True),
            UserFarmPermission.active.is_(True),
            UserFarmPermission.role_name != FARM_WORKER,
        )
        return set(await self.session.scalars(statement))

    async def get_assignment(self, user_id: UUID, farm_id: UUID) -> UserFarmPermission | None:
        statement = (
            select(UserFarmPermission)
            .options(selectinload(UserFarmPermission.user))
            .where(
                UserFarmPermission.user_id == user_id,
                UserFarmPermission.farm_id == farm_id,
            )
        )
        return await self.session.scalar(statement)

    async def list_members(self, farm_id: UUID) -> list[UserFarmPermission]:
        statement = (
            select(UserFarmPermission)
            .options(selectinload(UserFarmPermission.user))
            .where(UserFarmPermission.farm_id == farm_id)
            .order_by(UserFarmPermission.role_name, UserFarmPermission.created_at)
        )
        return list(await self.session.scalars(statement))

    async def has_role_on_other_farm(
        self,
        user_id: UUID,
        role_name: str,
        excluding_farm_id: UUID,
    ) -> bool:
        statement = select(UserFarmPermission.id).where(
            UserFarmPermission.user_id == user_id,
            UserFarmPermission.role_name == role_name,
            UserFarmPermission.farm_id != excluding_farm_id,
        )
        return await self.session.scalar(statement) is not None

    async def other_single_farm_assignment(
        self, user_id: UUID, excluding_farm_id: UUID, multi_farm_roles: frozenset[str]
    ) -> UserFarmPermission | None:
        """An active place on another farm with a role that works on one farm only."""
        statement = (
            select(UserFarmPermission)
            .where(
                UserFarmPermission.user_id == user_id,
                UserFarmPermission.farm_id != excluding_farm_id,
                UserFarmPermission.active.is_(True),
                UserFarmPermission.role_name.not_in(multi_farm_roles),
            )
            .limit(1)
        )
        return await self.session.scalar(statement)
