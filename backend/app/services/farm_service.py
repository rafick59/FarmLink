from __future__ import annotations

import json
import logging
from typing import Any
from uuid import UUID, uuid4

from geoalchemy2.functions import ST_GeomFromGeoJSON, ST_SetSRID
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    Conflict,
    PermissionDenied,
    ResourceNotFound,
    SpatialRuleViolation,
)
from app.core.permissions import (
    FARM_OWNER,
    MULTI_FARM_ROLES,
    FarmPermissionSnapshot,
    apply_role_profile,
    can_change_farm_member_password,
    can_create_farm_member,
    can_create_zones,
    can_manage_farm_users,
    can_remove_farm_member,
    can_update_farm_member,
    farm_role_profile,
    is_system_administrator,
)
from app.core.security import get_password_hash
from app.models.farm import Farm, FarmStatus, UserFarmPermission
from app.models.infrastructure import LoRaGateway
from app.models.sector import Sector
from app.models.user import User
from app.models.zone import FarmZone
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.farm_repository import FarmRepository
from app.repositories.role_repository import RoleRepository
from app.repositories.user_repository import UserRepository
from app.schemas.farm import (
    FarmCapabilitiesRead,
    FarmCreate,
    FarmEmployeeCreate,
    FarmFeatureCollectionRead,
    FarmMemberAssign,
    FarmMemberPasswordUpdate,
    FarmMemberRead,
    FarmMemberUpdate,
    FarmRead,
    FarmTopologyRead,
    FarmUpdate,
    FarmZoneCreate,
    FarmZoneRead,
    FarmZoneUpdate,
    LoRaGatewayRead,
    PolygonGeometry,
)
from app.services import camera_client
from app.services.audit import changes_between, record_action, snapshot
from app.services.sync_service import SyncService

logger = logging.getLogger(__name__)


def _geometry_expression(boundary: PolygonGeometry) -> Any:
    return ST_SetSRID(ST_GeomFromGeoJSON(json.dumps(boundary.model_dump(mode="json"))), 4326)


class FarmService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = FarmRepository(session)
        self.permissions = FarmPermissionRepository(session)
        self.users = UserRepository(session)
        self.roles = RoleRepository(session)

    async def accessible_farm_ids(self, user: User) -> set[UUID] | None:
        if is_system_administrator(user):
            return None
        return await self.permissions.list_viewable_farm_ids(user.id)

    async def list_farms(self, user: User, include_archived: bool = False) -> list[FarmRead]:
        farm_ids = await self.accessible_farm_ids(user)
        # Archived farms stay readable by the system administrator only.
        rows = await self.repository.list_overviews(
            farm_ids, include_archived=include_archived and is_system_administrator(user)
        )
        return [self._overview_from_row(row) for row in rows]

    async def farm_feature_collection(self, user: User) -> FarmFeatureCollectionRead:
        farms = await self.list_farms(user)
        return FarmFeatureCollectionRead(
            features=[
                {
                    "type": "Feature",
                    "id": str(farm.id),
                    "geometry": farm.boundary.model_dump(mode="json"),
                    "properties": {
                        "name": farm.name,
                        "code": farm.code,
                        "status": farm.status,
                        "lora_gateway_count": farm.lora_gateway_count,
                        "zone_count": farm.zone_count,
                    },
                }
                for farm in farms
            ]
        )

    async def get_farm(self, farm_id: UUID, user: User) -> FarmTopologyRead:
        permission = await self._require_farm_access(farm_id, user)
        farm = await self.repository.get_topology(farm_id)
        overview = await self.repository.get_overview(farm_id)
        if farm is None or overview is None:
            raise ResourceNotFound("Farm not found")
        return FarmTopologyRead(
            **self._overview_from_row(overview).model_dump(),
            lora_gateways=[
                LoRaGatewayRead(
                    id=gateway.id,
                    zone_id=gateway.zone_id,
                    name=gateway.name,
                    hardware_id=gateway.hardware_id,
                    network_address=gateway.network_address,
                    ip_address=gateway.ip_address,
                    frequency_band=gateway.frequency_band,
                    communication_protocol=gateway.communication_protocol,
                    firmware_version=gateway.firmware_version,
                    status=gateway.status,
                    latitude=gateway.latitude,
                    longitude=gateway.longitude,
                    last_seen_at=gateway.last_seen_at,
                    is_active=gateway.is_active,
                )
                for gateway in farm.lora_gateways
            ],
            capabilities=self._capabilities_from_permission(user, permission).model_copy(
                update={
                    "can_edit_details": is_system_administrator(user)
                    or await self._role_or_none(farm_id, user) == FARM_OWNER,
                    "can_archive": is_system_administrator(user),
                    "can_manage_zones": can_create_zones(user, permission),
                }
            ),
        )

    async def create_farm(self, data: FarmCreate, user: User) -> FarmTopologyRead:
        self._require_system_administrator(user)

        farm = Farm(
            name=data.name.strip(),
            code=self._generated_identifier("FARM"),
            address=data.address.strip() if data.address else None,
            city=data.city.strip() if data.city else None,
            region=data.region.strip() if data.region else None,
            country=data.country.strip() if data.country else None,
            postal_code=data.postal_code.strip() if data.postal_code else None,
            latitude=data.latitude,
            longitude=data.longitude,
            status=data.status,
            boundary=_geometry_expression(data.boundary),
        )
        try:
            await self.repository.add(farm)
            created_zones: list[tuple[FarmZone, Any]] = []
            for index, zone_data in enumerate(data.zones, start=1):
                zone_code = f"{farm.code}-ZONE-{index:02d}"
                initial_zone = FarmZone(
                    farm_id=farm.id,
                    name=zone_data.name.strip(),
                    code=zone_code,
                    zone_type=zone_data.zone_type,
                    is_restricted=zone_data.is_restricted,
                    entry_alert_enabled=zone_data.entry_alert_enabled,
                    exit_alert_enabled=zone_data.exit_alert_enabled,
                    description=zone_data.description.strip() if zone_data.description else None,
                    created_by=user.id,
                    boundary=_geometry_expression(zone_data.boundary),
                )
                self.session.add(initial_zone)
                await self.session.flush()
                created_zones.append((initial_zone, zone_data))

            created_gateways: list[LoRaGateway] = []
            for gateway_data in data.lora_gateways:
                gateway = LoRaGateway(
                    farm_id=farm.id,
                    name=gateway_data.name,
                    hardware_id=gateway_data.hardware_id,
                    network_address=gateway_data.network_address,
                    ip_address=gateway_data.ip_address,
                    frequency_band=gateway_data.frequency_band,
                    communication_protocol=gateway_data.communication_protocol,
                    firmware_version=gateway_data.firmware_version,
                    latitude=gateway_data.latitude,
                    longitude=gateway_data.longitude,
                    status="offline",
                )
                self.session.add(gateway)
                created_gateways.append(gateway)

            await self.session.flush()
            farm.area_hectares = await self.repository.calculate_area_hectares(farm.id)
            await SyncService(self.session).enqueue(
                "farm.snapshot",
                {
                    "farm": {
                        "id": str(farm.id),
                        "name": farm.name,
                        "code": farm.code,
                        "address": farm.address,
                        "city": farm.city,
                        "region": farm.region,
                        "country": farm.country,
                        "postal_code": farm.postal_code,
                        "latitude": farm.latitude,
                        "longitude": farm.longitude,
                        "area_hectares": farm.area_hectares,
                        "status": farm.status,
                        "boundary": data.boundary.model_dump(mode="json"),
                    },
                    "zones": [
                        {
                            "id": str(zone.id),
                            "name": zone.name,
                            "code": zone.code,
                            "zone_type": zone.zone_type,
                            "is_restricted": zone.is_restricted,
                            "entry_alert_enabled": zone.entry_alert_enabled,
                            "exit_alert_enabled": zone.exit_alert_enabled,
                            "description": zone.description,
                            "boundary": zone_data.boundary.model_dump(mode="json"),
                        }
                        for zone, zone_data in created_zones
                    ],
                    "gateways": [
                        {
                            "id": str(gateway.id),
                            "name": gateway.name,
                            "hardware_id": gateway.hardware_id,
                            "network_address": gateway.network_address,
                            "ip_address": gateway.ip_address,
                            "frequency_band": gateway.frequency_band,
                            "communication_protocol": gateway.communication_protocol,
                            "firmware_version": gateway.firmware_version,
                            "latitude": gateway.latitude,
                            "longitude": gateway.longitude,
                            "status": gateway.status,
                        }
                        for gateway in created_gateways
                    ],
                },
                farm_id=farm.id,
            )
            await self.session.commit()
        except (SQLAlchemyError, SpatialRuleViolation) as error:
            await self.session.rollback()
            if isinstance(error, SpatialRuleViolation):
                raise
            logger.exception("Farm creation transaction failed")
            raise SpatialRuleViolation(
                "Farm could not be saved. Check that every gateway identity is unique "
                "and that all zones are inside the farm."
            ) from error
        return await self.get_farm(farm.id, user)

    async def create_zone(self, farm_id: UUID, data: FarmZoneCreate, user: User) -> FarmZoneRead:
        self._require_zone_editor(user, await self._require_farm_access(farm_id, user))
        await self.require_sectors_of_farm(farm_id, {data.sector_id})
        zone = FarmZone(
            farm_id=farm_id,
            sector_id=data.sector_id,
            name=data.name.strip(),
            code=self._generated_identifier("ZONE"),
            zone_type=data.zone_type,
            is_restricted=data.is_restricted,
            entry_alert_enabled=data.entry_alert_enabled,
            exit_alert_enabled=data.exit_alert_enabled,
            description=data.description.strip() if data.description else None,
            created_by=user.id,
            boundary=_geometry_expression(data.boundary),
        )
        self.session.add(zone)
        try:
            await self.session.flush()
            await self.session.commit()
        except SQLAlchemyError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "Zone must be a valid polygon contained by its farm"
            ) from error
        zone_row = await self.repository.get_zone_row(zone.id)
        if zone_row is None:
            raise ResourceNotFound("Zone not found after creation")
        return self._zone_from_row(zone_row)

    async def list_zones(self, farm_id: UUID, user: User) -> list[FarmZoneRead]:
        await self._require_farm_access(farm_id, user)
        return [self._zone_from_row(row) for row in await self.repository.list_zone_rows(farm_id)]

    async def get_zone(self, zone_id: UUID, user: User) -> FarmZoneRead:
        row = await self.repository.get_zone_row(zone_id)
        if row is None:
            raise ResourceNotFound("Zone not found")
        await self._require_farm_access(row["farm_id"], user)
        return self._zone_from_row(row)

    async def update_farm(self, farm_id: UUID, data: FarmUpdate, user: User) -> FarmTopologyRead:
        """The farm owner edits the farm's details; its status stays with the administrator."""
        await self._require_farm_access(farm_id, user)
        if not is_system_administrator(user):
            if await self._farm_role(farm_id, user) != FARM_OWNER:
                raise PermissionDenied("Only the farm owner can edit the farm's details")
            if "status" in data.model_fields_set:
                raise PermissionDenied("Only a system administrator archives or restores a farm")
        farm = await self.repository.get(farm_id)
        if farm is None:
            raise ResourceNotFound("Farm not found")
        values = {
            field: value.strip() if isinstance(value, str) else value
            for field, value in data.model_dump(exclude_unset=True).items()
        }
        changes = changes_between(snapshot(farm, values.keys()), values)
        for field, value in values.items():
            setattr(farm, field, value)
        if changes:
            await record_action(
                self.session,
                actor=user,
                farm_id=farm.id,
                action="farm.updated",
                resource_type="farm",
                resource_id=farm.id,
                changes=changes,
            )
        await self.session.commit()
        return await self.get_farm(farm_id, user)

    async def set_archived(self, farm_id: UUID, archived: bool, user: User) -> FarmTopologyRead:
        """Archive: the farm leaves every list and stops receiving data; nothing is deleted."""
        self._require_system_administrator(user)
        farm = await self.repository.get(farm_id)
        if farm is None:
            raise ResourceNotFound("Farm not found")
        farm.status = (FarmStatus.ARCHIVED if archived else FarmStatus.ACTIVE).value
        await record_action(
            self.session,
            actor=user,
            farm_id=farm.id,
            action="farm.archived" if archived else "farm.restored",
            resource_type="farm",
            resource_id=farm.id,
        )
        await self.session.commit()
        return await self.get_farm(farm_id, user)

    async def update_farm_boundary(
        self, farm_id: UUID, boundary: PolygonGeometry, user: User
    ) -> FarmTopologyRead:
        self._require_system_administrator(user)
        await self._require_farm_access(farm_id, user)
        farm = await self.repository.get(farm_id)
        if farm is None:
            raise ResourceNotFound("Farm not found")
        farm.boundary = _geometry_expression(boundary)
        try:
            await self.session.flush()
            farm.area_hectares = await self.repository.calculate_area_hectares(farm.id)
            await self.session.commit()
        except SQLAlchemyError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "Farm boundary must be valid and must continue to cover every zone"
            ) from error
        return await self.get_farm(farm_id, user)

    async def update_zone(self, zone_id: UUID, data: FarmZoneUpdate, user: User) -> FarmZoneRead:
        zone = await self.repository.get_zone(zone_id)
        if zone is None:
            raise ResourceNotFound("Zone not found")
        self._require_zone_editor(user, await self._require_farm_access(zone.farm_id, user))
        values = data.model_dump(exclude_unset=True)
        if values.get("sector_id"):
            await self.require_sectors_of_farm(zone.farm_id, {values["sector_id"]})
        for field, value in values.items():
            if field == "boundary" and data.boundary is not None:
                # The validated polygon (model_dump turned it into a plain dict).
                zone.boundary = _geometry_expression(data.boundary)
            elif field == "description" and value is not None:
                zone.description = value.strip()
            elif field == "name" and value is not None:
                zone.name = value.strip()
            else:
                setattr(zone, field, value)
        try:
            await self.session.commit()
        except SQLAlchemyError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "Zone must be valid, inside its farm, and must not overlap another zone"
            ) from error
        row = await self.repository.get_zone_row(zone.id)
        if row is None:
            raise ResourceNotFound("Zone not found after update")
        return self._zone_from_row(row)

    async def delete_zone(self, zone_id: UUID, user: User) -> None:
        zone = await self.repository.get_zone(zone_id)
        if zone is None:
            raise ResourceNotFound("Zone not found")
        self._require_zone_editor(user, await self._require_farm_access(zone.farm_id, user))
        if await self.repository.count_zones(zone.farm_id) <= 1:
            raise SpatialRuleViolation("Every farm must keep at least one zone")
        # A camera's crossing line or place may use this zone: refused while one does,
        # and when the camera service cannot say.
        drawings = await camera_client.lines_using_zone(zone.id)
        if drawings:
            used_by = ", ".join(f"{item['name']} ({item['camera']})" for item in drawings)
            raise Conflict(f"Zone used by camera drawing(s): {used_by}")
        await self.session.delete(zone)
        await self.session.commit()

    @staticmethod
    def _generated_identifier(prefix: str) -> str:
        return f"{prefix}-{uuid4().hex[:10].upper()}"

    async def list_members(self, farm_id: UUID, actor: User) -> list[FarmMemberRead]:
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")
        return [
            self._member_from_assignment(member)
            for member in await self.permissions.list_members(farm_id)
        ]

    async def assign_member(
        self, farm_id: UUID, data: FarmMemberAssign, actor: User
    ) -> FarmMemberRead:
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")
        if not is_system_administrator(actor):
            actor_role = await self._farm_role(farm_id, actor)
            if not can_create_farm_member(actor_role, data.role_name):
                raise PermissionDenied("You cannot assign this role in the selected farm")
        user = await self.users.get_by_id(data.user_id)
        if user is None:
            raise ResourceNotFound("User not found")
        await self._check_single_farm(user.id, farm_id, data.role_name)
        profile = farm_role_profile(data.role_name)
        role = (await self.roles.ensure_many([profile.role_name]))[0]
        if not any(existing_role.id == role.id for existing_role in user.roles):
            user.roles.append(role)

        assignment = await self.permissions.get_assignment(user.id, farm_id)
        if assignment is None:
            assignment = UserFarmPermission(
                user_id=user.id, farm_id=farm_id, role_name=profile.role_name
            )
            self.session.add(assignment)
        assignment.role_name = profile.role_name
        assignment.can_view = profile.can_view
        assignment.can_manage_farm = profile.can_manage_farm
        assignment.can_manage_users = profile.can_manage_users
        assignment.can_manage_infrastructure = profile.can_manage_infrastructure
        assignment.can_create_zones = profile.can_create_zones
        assignment.can_manage_animals = profile.can_manage_animals
        assignment.can_record_animal_data = profile.can_record_animal_data
        assignment.can_manage_health = profile.can_manage_health
        if profile.role_name == FARM_OWNER:
            farm = await self.repository.get(farm_id)
            if farm is not None:
                farm.owner_id = user.id
                farm.owner_name = user.full_name
        await record_action(
            self.session,
            actor=actor,
            farm_id=farm_id,
            action="member.assigned",
            resource_type="member",
            resource_id=user.id,
            details={"member": user.full_name, "member_role": profile.role_name},
        )
        await self.session.commit()
        await self.session.refresh(assignment)
        assignment.user = user
        return self._member_from_assignment(assignment)

    async def create_employee(
        self, farm_id: UUID, data: FarmEmployeeCreate, actor: User
    ) -> FarmMemberRead:
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")

        existing_user = await self.users.get_by_email(data.email)
        if existing_user is not None:
            raise SpatialRuleViolation("A user already exists with this email address")

        if not is_system_administrator(actor):
            actor_role = await self._farm_role(farm_id, actor)
            if not can_create_farm_member(actor_role, data.role_name):
                raise PermissionDenied("You cannot create this user role in the selected farm")

        profile = farm_role_profile(data.role_name)
        user_role = (await self.roles.ensure_many([data.role_name]))[0]
        user = User(
            email=data.email.lower(),
            full_name=data.full_name.strip(),
            phone=(data.phone or "").strip() or None,
            hashed_password=get_password_hash(data.password),
            is_active=True,
            is_superuser=False,
            roles=[user_role],
        )
        await self.users.add(user)
        assignment = UserFarmPermission(
            user_id=user.id,
            farm_id=farm_id,
            role_name=profile.role_name,
            can_view=profile.can_view,
            can_manage_farm=profile.can_manage_farm,
            can_manage_users=profile.can_manage_users,
            can_manage_infrastructure=profile.can_manage_infrastructure,
            can_create_zones=profile.can_create_zones,
            can_manage_animals=profile.can_manage_animals,
            can_record_animal_data=profile.can_record_animal_data,
            can_manage_health=profile.can_manage_health,
        )
        self.session.add(assignment)
        await record_action(
            self.session,
            actor=actor,
            farm_id=farm_id,
            action="member.created",
            resource_type="member",
            resource_id=user.id,
            details={"member": user.full_name, "member_role": profile.role_name},
        )
        await self.session.commit()
        assignment.user = user
        return self._member_from_assignment(assignment)

    async def update_member(
        self,
        farm_id: UUID,
        user_id: UUID,
        data: FarmMemberUpdate,
        actor: User,
    ) -> FarmMemberRead:
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")
        assignment = await self.permissions.get_assignment(user_id, farm_id)
        if assignment is None:
            raise ResourceNotFound("Farm member not found")

        if not is_system_administrator(actor):
            actor_role = await self._farm_role(farm_id, actor)
            if not can_update_farm_member(actor_role, assignment.role_name):
                raise PermissionDenied("Only the farm owner can update this user")
            if data.role_name is not None and not can_create_farm_member(
                actor_role, data.role_name
            ):
                raise PermissionDenied("You cannot give this role in the selected farm")
        if data.role_name is not None and assignment.active:
            await self._check_single_farm(user_id, farm_id, data.role_name)

        user = assignment.user
        before = {
            "email": user.email,
            "full_name": user.full_name,
            "role_name": assignment.role_name,
        }
        if data.email is not None and data.email.lower() != user.email:
            existing_user = await self.users.get_by_email(data.email)
            if existing_user is not None:
                raise SpatialRuleViolation("A user already exists with this email address")
            user.email = data.email.lower()
        if data.full_name is not None:
            user.full_name = data.full_name.strip()
        if data.role_name is not None and data.role_name != assignment.role_name:
            previous_role = assignment.role_name
            profile = farm_role_profile(data.role_name)
            replacement_role = (await self.roles.ensure_many([data.role_name]))[0]
            if not any(role.id == replacement_role.id for role in user.roles):
                user.roles.append(replacement_role)
            if not await self.permissions.has_role_on_other_farm(user.id, previous_role, farm_id):
                user.roles = [role for role in user.roles if role.name != previous_role]
            self._apply_role_profile(assignment, profile)

        changes = changes_between(
            before,
            {"email": user.email, "full_name": user.full_name, "role_name": assignment.role_name},
        )
        if changes:
            await record_action(
                self.session,
                actor=actor,
                farm_id=farm_id,
                action="member.updated",
                resource_type="member",
                resource_id=user.id,
                changes=changes,
                details={"member": user.full_name},
            )
        await self.session.commit()
        assignment.user = user
        return self._member_from_assignment(assignment)

    async def change_member_password(
        self,
        farm_id: UUID,
        user_id: UUID,
        data: FarmMemberPasswordUpdate,
        actor: User,
    ) -> None:
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")
        assignment = await self.permissions.get_assignment(user_id, farm_id)
        if assignment is None:
            raise ResourceNotFound("Farm member not found")

        if not is_system_administrator(actor):
            actor_role = await self._farm_role(farm_id, actor)
            if not can_change_farm_member_password(
                actor_role,
                assignment.role_name,
                changing_own_password=actor.id == user_id,
            ):
                raise PermissionDenied("You cannot change this user's password")

        assignment.user.hashed_password = get_password_hash(data.password)
        await self.session.commit()

    async def remove_member(self, farm_id: UUID, user_id: UUID, actor: User) -> None:
        """Remove a user's farm assignment without deleting the user account."""
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")
        assignment = await self.permissions.get_assignment(user_id, farm_id)
        if assignment is None:
            raise ResourceNotFound("Farm member not found")
        if user_id == actor.id:
            raise PermissionDenied("You cannot remove your own farm access")
        if not is_system_administrator(actor):
            actor_role = await self._farm_role(farm_id, actor)
            if not can_remove_farm_member(actor_role, assignment.role_name):
                raise PermissionDenied("Only the farm owner can remove this user")
        if not await self.permissions.has_role_on_other_farm(
            user_id, assignment.role_name, farm_id
        ):
            assignment.user.roles = [
                role for role in assignment.user.roles if role.name != assignment.role_name
            ]
        await record_action(
            self.session,
            actor=actor,
            farm_id=farm_id,
            action="member.removed",
            resource_type="member",
            resource_id=user_id,
            details={"member": assignment.user.full_name, "member_role": assignment.role_name},
        )
        await self.session.delete(assignment)
        await self.session.flush()
        await self._refresh_principal_owner(farm_id)
        await self.session.commit()

    async def set_member_active(
        self, farm_id: UUID, user_id: UUID, active: bool, actor: User
    ) -> FarmMemberRead:
        """Deactivate (or reactivate) a member on this farm only; the account stays."""
        permission = await self._require_farm_access(farm_id, actor)
        if not can_manage_farm_users(actor, permission):
            raise PermissionDenied("You cannot manage users for this farm")
        assignment = await self.permissions.get_assignment(user_id, farm_id)
        if assignment is None:
            raise ResourceNotFound("Farm member not found")
        if user_id == actor.id:
            raise PermissionDenied("You cannot deactivate your own farm access")
        if not is_system_administrator(actor):
            actor_role = await self._farm_role(farm_id, actor)
            if not can_remove_farm_member(actor_role, assignment.role_name):
                raise PermissionDenied("Only the farm owner can deactivate this user")
        if active and not assignment.active:
            await self._check_single_farm(user_id, farm_id, assignment.role_name)
        assignment.active = active
        await self.session.flush()
        await self._refresh_principal_owner(farm_id)
        await record_action(
            self.session,
            actor=actor,
            farm_id=farm_id,
            action="member.reactivated" if active else "member.deactivated",
            resource_type="member",
            resource_id=user_id,
            details={"member": assignment.user.full_name, "member_role": assignment.role_name},
        )
        await self.session.commit()
        return self._member_from_assignment(assignment)

    async def _refresh_principal_owner(self, farm_id: UUID) -> None:
        """The owner shown on the farm stays one of its active owners (the latest named),
        or none: the earlier owners keep their access until they are removed."""
        farm = await self.repository.get(farm_id)
        if farm is None:
            return
        owners = [
            member
            for member in await self.permissions.list_members(farm_id)
            if member.role_name == FARM_OWNER and member.active
        ]
        if any(member.user_id == farm.owner_id for member in owners):
            return
        latest = max(owners, key=lambda member: member.created_at, default=None)
        farm.owner_id = None if latest is None else latest.user_id
        farm.owner_name = None if latest is None else latest.user.full_name

    async def _check_single_farm(self, user_id: UUID, farm_id: UUID, role_name: str) -> None:
        """Only an owner or a veterinarian works on several farms at once."""
        if role_name in MULTI_FARM_ROLES:
            return
        other = await self.permissions.other_single_farm_assignment(
            user_id, farm_id, MULTI_FARM_ROLES
        )
        if other is not None:
            raise Conflict(
                "This account already works on another farm: only an owner or a veterinarian "
                "may be on several farms. Remove it from the other farm first."
            )

    async def _role_or_none(self, farm_id: UUID, user: User) -> str | None:
        assignment = await self.permissions.get_assignment(user.id, farm_id)
        return assignment.role_name if assignment is not None and assignment.active else None

    async def _farm_role(self, farm_id: UUID, actor: User) -> str:
        assignment = await self.permissions.get_assignment(actor.id, farm_id)
        if assignment is None:
            raise PermissionDenied("You are not assigned to this farm")
        return assignment.role_name

    @staticmethod
    def _apply_role_profile(
        assignment: UserFarmPermission,
        profile: Any,
    ) -> None:
        apply_role_profile(assignment, profile)

    async def require_sectors_of_farm(self, farm_id: UUID, sector_ids: set[UUID | None]) -> None:
        """Every sector given (None: no sector) is a sector of this farm."""
        wanted = {sector_id for sector_id in sector_ids if sector_id is not None}
        if not wanted:
            return
        found = set(
            await self.session.scalars(
                select(Sector.id).where(Sector.id.in_(wanted), Sector.farm_id == farm_id)
            )
        )
        if found != wanted:
            raise SpatialRuleViolation("The sector of a zone must be a sector of this farm")

    async def _require_farm_access(
        self, farm_id: UUID, user: User
    ) -> FarmPermissionSnapshot | None:
        if await self.repository.get(farm_id) is None:
            raise ResourceNotFound("Farm not found")
        if is_system_administrator(user):
            return None
        permission = await self.permissions.get_user_farm_permission(user.id, farm_id)
        if permission is None or not permission.can_view:
            raise PermissionDenied("You are not assigned to this farm")
        return permission

    @staticmethod
    def _require_system_administrator(user: User) -> None:
        if not is_system_administrator(user):
            raise PermissionDenied("Only system administrators can modify farms")

    @staticmethod
    def _require_zone_editor(user: User, permission: FarmPermissionSnapshot | None) -> None:
        if not can_create_zones(user, permission):
            raise PermissionDenied("You cannot modify the zones of this farm")

    @staticmethod
    def _capabilities_from_permission(
        user: User, permission: FarmPermissionSnapshot | None
    ) -> FarmCapabilitiesRead:
        if is_system_administrator(user):
            return FarmCapabilitiesRead(
                can_manage_users=True,
                can_manage_infrastructure=True,
                can_manage_animals=True,
                can_record_animal_data=True,
                can_manage_health=True,
            )
        if permission is None:
            return FarmCapabilitiesRead(
                can_manage_users=False,
                can_manage_infrastructure=False,
                can_manage_animals=False,
                can_record_animal_data=False,
                can_manage_health=False,
            )
        return FarmCapabilitiesRead(
            can_manage_users=permission.can_manage_users,
            can_manage_infrastructure=permission.can_manage_infrastructure,
            can_manage_animals=permission.can_manage_animals,
            can_record_animal_data=permission.can_record_animal_data,
            can_manage_health=permission.can_manage_health,
        )

    @staticmethod
    def _overview_from_row(row: Any) -> FarmRead:
        return FarmRead(
            id=row["id"],
            name=row["name"],
            code=row["code"],
            owner_name=row["owner_name"],
            address=row["address"],
            city=row["city"],
            region=row["region"],
            country=row["country"],
            postal_code=row["postal_code"],
            status=row["status"],
            area_hectares=row["area_hectares"],
            boundary=PolygonGeometry.model_validate(json.loads(row["boundary_geojson"])),
            lora_gateway_count=int(row["lora_gateway_count"]),
            zone_count=int(row["zone_count"]),
        )

    @staticmethod
    def _zone_from_row(row: Any) -> FarmZoneRead:
        return FarmZoneRead(
            id=row["id"],
            farm_id=row["farm_id"],
            name=row["name"],
            code=row["code"],
            zone_type=row["zone_type"],
            is_restricted=row["is_restricted"],
            entry_alert_enabled=row["entry_alert_enabled"],
            exit_alert_enabled=row["exit_alert_enabled"],
            description=row["description"],
            boundary=PolygonGeometry.model_validate(json.loads(row["boundary_geojson"])),
            sector_id=row["sector_id"],
        )

    @staticmethod
    def _member_from_assignment(assignment: UserFarmPermission) -> FarmMemberRead:
        return FarmMemberRead(
            user_id=assignment.user_id,
            full_name=assignment.user.full_name,
            email=assignment.user.email,
            phone=assignment.user.phone,
            role_name=assignment.role_name,
            active=assignment.active,
            can_manage_farm=assignment.can_manage_farm,
            can_manage_users=assignment.can_manage_users,
            can_manage_infrastructure=assignment.can_manage_infrastructure,
            can_create_zones=assignment.can_create_zones,
            can_manage_animals=assignment.can_manage_animals,
            can_record_animal_data=assignment.can_record_animal_data,
            can_manage_health=assignment.can_manage_health,
        )
