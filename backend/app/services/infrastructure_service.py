from __future__ import annotations

from uuid import UUID

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import (
    FarmPermissionSnapshot,
    can_manage_infrastructure,
    is_system_administrator,
)
from app.models.infrastructure import LoRaGateway
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.infrastructure_repository import InfrastructureRepository
from app.schemas.infrastructure import LoRaNodeCreate, LoRaNodeRead, LoRaNodeUpdate
from app.services.sync_service import SyncService


class InfrastructureService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = InfrastructureRepository(session)
        self.permissions = FarmPermissionRepository(session)

    async def list_lora(self, user: User) -> list[LoRaNodeRead]:
        return [
            self._lora_read(node)
            for node in await self.repository.list_lora(await self._farm_ids(user))
        ]

    async def get_lora(self, lora_id: UUID, user: User) -> LoRaNodeRead:
        node = await self._lora_or_not_found(lora_id)
        await self._farm_permission(node.farm_id, user)
        return self._lora_read(node)

    async def create_lora(self, data: LoRaNodeCreate, user: User) -> LoRaNodeRead:
        self._require_infrastructure(user, await self._farm_permission(data.farm_id, user))
        node = LoRaGateway(
            farm_id=data.farm_id,
            name=data.name,
            hardware_id=data.hardware_id,
            network_address=data.network_address,
            ip_address=data.ip_address,
            communication_protocol=data.communication_protocol,
            firmware_version=data.firmware_version,
            frequency_band=data.frequency_band,
            latitude=data.latitude,
            longitude=data.longitude,
            coverage_radius_meters=data.coverage_radius_meters,
            status=data.status,
        )
        try:
            await self.repository.add(node)
            await SyncService(self.session).enqueue(
                "gateway.snapshot",
                self._gateway_payload(node),
                farm_id=node.farm_id,
            )
            await self.session.commit()
        except (IntegrityError, SQLAlchemyError) as error:
            await self.session.rollback()
            raise SpatialRuleViolation("The LoRa gateway could not be saved") from error
        return await self.get_lora(node.id, user)

    async def update_lora(self, lora_id: UUID, data: LoRaNodeUpdate, user: User) -> LoRaNodeRead:
        node = await self._lora_or_not_found(lora_id)
        self._require_infrastructure(user, await self._farm_permission(node.farm_id, user))
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(node, field, value.strip() if isinstance(value, str) else value)
        await SyncService(self.session).enqueue(
            "gateway.snapshot",
            self._gateway_payload(node),
            farm_id=node.farm_id,
        )
        await self.session.commit()
        return self._lora_read(node)

    async def _farm_ids(self, user: User) -> set[UUID] | None:
        if is_system_administrator(user):
            return None
        return await self.permissions.list_infrastructure_farm_ids(user.id)

    async def _farm_permission(self, farm_id: UUID, user: User) -> FarmPermissionSnapshot | None:
        if await self.repository.get_farm(farm_id) is None:
            raise ResourceNotFound("Farm not found")
        if is_system_administrator(user):
            return None
        permission = await self.permissions.get_user_farm_permission(user.id, farm_id)
        if permission is None or not permission.can_view:
            raise PermissionDenied("You are not assigned to this farm")
        return permission

    async def _lora_or_not_found(self, lora_id: UUID) -> LoRaGateway:
        node = await self.repository.get_lora(lora_id)
        if node is None:
            raise ResourceNotFound("LoRa gateway not found")
        return node

    @staticmethod
    def _require_infrastructure(user: User, permission: FarmPermissionSnapshot | None) -> None:
        if not can_manage_infrastructure(user, permission):
            raise PermissionDenied("You cannot modify the technical infrastructure of this farm")

    @staticmethod
    def _lora_read(node: LoRaGateway) -> LoRaNodeRead:
        return LoRaNodeRead(
            id=node.id,
            farm_id=node.farm_id,
            zone_id=node.zone_id,
            name=node.name,
            hardware_id=node.hardware_id,
            network_address=node.network_address,
            ip_address=node.ip_address,
            communication_protocol=node.communication_protocol,
            firmware_version=node.firmware_version,
            description=node.description,
            frequency_band=node.frequency_band,
            latitude=node.latitude,
            longitude=node.longitude,
            coverage_radius_meters=node.coverage_radius_meters,
            status=node.status,
            is_active=node.is_active,
            last_seen_at=node.last_seen_at,
        )

    @staticmethod
    def _gateway_payload(node: LoRaGateway) -> dict:
        return {
            "id": str(node.id),
            "farm_id": str(node.farm_id),
            "name": node.name,
            "hardware_id": node.hardware_id,
            "network_address": node.network_address,
            "ip_address": node.ip_address,
            "frequency_band": node.frequency_band,
            "communication_protocol": node.communication_protocol,
            "firmware_version": node.firmware_version,
            "latitude": node.latitude,
            "longitude": node.longitude,
            "coverage_radius_meters": node.coverage_radius_meters,
            "status": node.status,
            "is_active": node.is_active,
        }
