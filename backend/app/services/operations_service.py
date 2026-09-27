from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import is_system_administrator
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.operations_repository import OperationsRepository
from app.schemas.farm import FarmRead
from app.schemas.operations import (
    DashboardRead,
    InfrastructureDeviceRead,
    InfrastructureRead,
    MetricRead,
    PermissionRead,
)
from app.services.farm_service import FarmService


class OperationsService:
    def __init__(self, session: AsyncSession) -> None:
        self.repository = OperationsRepository(session)

    async def dashboard(self, user: User) -> DashboardRead:
        counts = await self._counts(user)
        return DashboardRead(
            metrics=[
                MetricRead(
                    label="Registered farms",
                    value=str(counts["farms"]),
                    detail=f"{counts['active_farms']} active",
                ),
                MetricRead(
                    label="Animals", value=str(counts["animals"]), detail="Across accessible farms"
                ),
                MetricRead(
                    label="Cattle",
                    value=str(counts["cattle"]),
                    detail="Connected livestock registry",
                ),
                MetricRead(
                    label="Sheep", value=str(counts["sheep"]), detail="Connected livestock registry"
                ),
                MetricRead(
                    label="Goats", value=str(counts["goats"]), detail="Connected livestock registry"
                ),
                MetricRead(
                    label="Active alerts",
                    value=str(counts["alerts"]),
                    detail="Needs operational attention",
                ),
            ]
        )

    async def farms(self, user: User, include_archived: bool = False) -> list[FarmRead]:
        return await FarmService(self.repository.session).list_farms(user, include_archived)

    async def infrastructure(self, user: User) -> InfrastructureRead:
        # Workers see the animals, never the collars and gateways behind them.
        farm_ids = (
            None
            if is_system_administrator(user)
            else await FarmPermissionRepository(
                self.repository.session
            ).list_infrastructure_farm_ids(user.id)
        )
        devices = await self.repository.list_devices(farm_ids)
        total = len(devices)
        online = sum(device["status"] == "online" for device in devices)
        gateways = sum(device["device_type"] == "lora_gateway" for device in devices)
        return InfrastructureRead(
            metrics=[
                MetricRead(
                    label="Registered devices",
                    value=str(total),
                    detail=f"{online} currently online",
                ),
                MetricRead(
                    label="LoRa gateways",
                    value=str(gateways),
                    detail="Connected to the device registry",
                ),
                MetricRead(
                    label="Devices needing attention",
                    value=str(total - online),
                    detail="Offline or in maintenance",
                ),
            ],
            devices=[InfrastructureDeviceRead.model_validate(device) for device in devices],
        )

    async def permissions(self) -> PermissionRead:
        users = await self.repository.count_users()
        policies = await self.repository.count_policies()
        roles = await self.repository.list_role_names()
        return PermissionRead(
            metrics=[
                MetricRead(
                    label="Active users", value=str(users), detail="Accounts in the database"
                ),
                MetricRead(
                    label="Farm access policies",
                    value=str(policies),
                    detail="Farm-scoped permissions",
                ),
                MetricRead(
                    label="Available roles", value=str(len(roles)), detail="Global role definitions"
                ),
            ],
            roles=roles,
        )

    async def _counts(self, user: User) -> dict[str, int]:
        farm_ids = await FarmService(self.repository.session).accessible_farm_ids(user)
        farms = await self.repository.count_farms(farm_ids=farm_ids)
        active_farms = await self.repository.count_farms(active_only=True, farm_ids=farm_ids)
        devices = await self.repository.list_devices(farm_ids)
        total_devices = len(devices)
        online_devices = sum(device["status"] == "online" for device in devices)
        gateways = await self.repository.count_lora_gateways(farm_ids)
        policies = await self.repository.count_policies(farm_ids)
        return {
            "farms": farms,
            "active_farms": active_farms,
            "devices": total_devices,
            "online_devices": online_devices,
            "gateways": gateways,
            "policies": policies,
            "animals": await self.repository.count_animals(farm_ids),
            "cattle": await self.repository.count_animals(farm_ids, "COW"),
            "sheep": await self.repository.count_animals(farm_ids, "SHEEP"),
            "goats": await self.repository.count_animals(farm_ids, "GOAT"),
            "alerts": await self.repository.count_active_alerts(farm_ids),
        }
