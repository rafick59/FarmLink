"""The full edit of a farm by the platform administrator: details, outline, zones and LoRa
gateways, saved in ONE transaction.

The database checks its spatial rules when the transaction is committed (every zone inside
the farm, the farm covering its zones, at least one gateway): saving everything together is
what lets an outline shrink while a zone moves inwards. Nothing is half saved.

History is never lost: a zone or a gateway that already has history (receptions, positions,
measurements, zone events) is not deleted; the answer says so (a gateway can be deactivated).
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict, ResourceNotFound, SpatialRuleViolation
from app.models.infrastructure import LoRaGateway
from app.models.user import User
from app.models.zone import FarmZone
from app.schemas.farm import FarmLayoutUpdate, FarmTopologyRead
from app.services import camera_client
from app.services.audit import record_action
from app.services.farm_service import FarmService, _geometry_expression
from app.services.sync_service import SyncService

logger = logging.getLogger(__name__)

# Tables whose rows keep a gateway's or a zone's history (never deleted with it).
GATEWAY_HISTORY = {
    "gateway_receptions": "lora_gateway_id",
    "device_route_history": "lora_gateway_id",
    "current_animal_locations": "source_lora_gateway_id",
    "animal_location_history": "source_lora_gateway_id",
    "zone_events": "source_lora_gateway_id",
    "sensor_measurements": "source_lora_gateway_id",
}
ZONE_HISTORY = {
    "zone_events": "zone_id",
    "animal_location_history": "zone_id",
    "current_animal_locations": "current_zone_id",
}
FARM_FIELDS = ("name", "owner_name", "address", "city", "region", "country", "postal_code")
GATEWAY_FIELDS = (
    "name",
    "hardware_id",
    "network_address",
    "frequency_band",
    "communication_protocol",
    "firmware_version",
    "ip_address",
    "latitude",
    "longitude",
    "is_active",
)
ZONE_FIELDS = (
    "name",
    "zone_type",
    "is_restricted",
    "entry_alert_enabled",
    "exit_alert_enabled",
    "description",
)


class FarmLayoutService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.farms = FarmService(session)

    async def _has_history(self, tables: dict[str, str], item_id: UUID) -> bool:
        for table, column in tables.items():
            found = await self.session.scalar(
                text(f"SELECT 1 FROM {table} WHERE {column} = :id LIMIT 1"), {"id": item_id}
            )
            if found:
                return True
        return False

    async def update(self, farm_id: UUID, data: FarmLayoutUpdate, user: User) -> FarmTopologyRead:
        self.farms._require_system_administrator(user)
        farm = await self.farms.repository.get(farm_id)
        if farm is None:
            raise ResourceNotFound("Farm not found")

        zones = {
            zone.id: zone
            for zone in await self.session.scalars(
                select(FarmZone).where(FarmZone.farm_id == farm_id)
            )
        }
        gateways = {
            gateway.id: gateway
            for gateway in await self.session.scalars(
                select(LoRaGateway).where(LoRaGateway.farm_id == farm_id)
            )
        }
        sent: list[tuple[UUID | None, str, set[UUID], str]] = [
            *((zone.id, zone.name, set(zones), "zone") for zone in data.zones),
            *((gw.id, gw.name, set(gateways), "gateway") for gw in data.lora_gateways),
        ]
        for item_id, item_name, known, what in sent:
            if item_id is not None and item_id not in known:
                raise SpatialRuleViolation(f"The {what} « {item_name} » is not on this farm")

        kept_zones = {zone.id for zone in data.zones if zone.id}
        kept_gateways = {gateway.id for gateway in data.lora_gateways if gateway.id}
        removed_zones = [zone for zone_id, zone in zones.items() if zone_id not in kept_zones]
        removed_gateways = [gw for gw_id, gw in gateways.items() if gw_id not in kept_gateways]

        # Checks before touching anything.
        for zone in removed_zones:
            if await self._has_history(ZONE_HISTORY, zone.id):
                raise Conflict(f"Zone « {zone.name} » has history and cannot be deleted")
            sectors = await self.farms.repository.sector_names_in_zone(zone.id)
            if sectors:
                raise Conflict(
                    f"Zone « {zone.name} » holds sector(s): {', '.join(sectors)}; move them first"
                )
            drawings = await camera_client.lines_using_zone(zone.id)
            if drawings:
                used_by = ", ".join(f"{item['name']} ({item['camera']})" for item in drawings)
                raise Conflict(f"Zone « {zone.name} » is used by camera drawing(s): {used_by}")
        for gateway in removed_gateways:
            if await self._has_history(GATEWAY_HISTORY, gateway.id):
                raise Conflict(
                    f"Gateway « {gateway.name} » has already received data: deactivate it "
                    "instead of deleting it"
                )
        taken = await self.session.scalar(
            select(func.count())
            .select_from(LoRaGateway)
            .where(
                LoRaGateway.hardware_id.in_([gw.hardware_id for gw in data.lora_gateways]),
                LoRaGateway.farm_id != farm_id,
            )
        )
        if taken:
            raise Conflict("A printed gateway identifier is already used by another farm")

        before = {name: getattr(farm, name) for name in FARM_FIELDS}
        try:
            for name in FARM_FIELDS:
                value = getattr(data, name)
                setattr(farm, name, value.strip() or None if isinstance(value, str) else value)
            farm.name = data.name.strip()
            farm.boundary = _geometry_expression(data.boundary)

            for zone in removed_zones:
                await self.session.delete(zone)
            for gateway in removed_gateways:
                await self.session.delete(gateway)
            # Unique names and identifiers may be swapped between items: parked first.
            for zone_item in data.zones:
                if zone_item.id:
                    zones[zone_item.id].name = f"~{uuid4().hex}"
            for gateway_item in data.lora_gateways:
                if gateway_item.id:
                    gateways[gateway_item.id].hardware_id = f"~{uuid4().hex}"
            await self.session.flush()

            for item in data.zones:
                zone = (
                    zones[item.id]
                    if item.id
                    else FarmZone(
                        farm_id=farm_id,
                        code=f"{farm.code}-ZONE-{uuid4().hex[:6].upper()}",
                        created_by=user.id,
                    )
                )
                for name in ZONE_FIELDS:
                    value = getattr(item, name)
                    setattr(zone, name, value.strip() if isinstance(value, str) else value)
                zone.boundary = _geometry_expression(item.boundary)
                if not item.id:
                    self.session.add(zone)
            for gateway_data in data.lora_gateways:
                gateway = (
                    gateways[gateway_data.id]
                    if gateway_data.id
                    else LoRaGateway(farm_id=farm_id, status="offline")
                )
                for name in GATEWAY_FIELDS:
                    setattr(gateway, name, getattr(gateway_data, name))
                if not gateway_data.id:
                    self.session.add(gateway)
            await self.session.flush()
            farm.area_hectares = await self.farms.repository.calculate_area_hectares(farm.id)
            await record_action(
                self.session,
                actor=user,
                farm_id=farm_id,
                action="farm.layout_updated",
                resource_type="farm",
                resource_id=farm_id,
                changes={
                    name: {"from": before[name], "to": getattr(farm, name)}
                    for name in FARM_FIELDS
                    if before[name] != getattr(farm, name)
                },
                details={
                    "zones": len(data.zones),
                    "zones_removed": len(removed_zones),
                    "gateways": len(data.lora_gateways),
                    "gateways_removed": len(removed_gateways),
                },
            )
            await SyncService(self.session).enqueue(
                "farm.layout",
                self._snapshot(farm_id, data),
                farm_id=farm_id,
            )
            await self.session.commit()
        except SQLAlchemyError as error:
            await self.session.rollback()
            logger.warning("Farm layout refused by the database: %s", type(error).__name__)
            raise SpatialRuleViolation(
                "The farm could not be saved: every zone must be a valid polygon inside the "
                "farm outline, and the farm keeps at least one LoRa gateway."
            ) from error
        # Read back from the database: the farm's gateways and zones changed.
        await self.session.refresh(farm, attribute_names=["lora_gateways"])
        return await self.farms.get_farm(farm_id, user)

    @staticmethod
    def _snapshot(farm_id: UUID, data: FarmLayoutUpdate) -> dict[str, Any]:
        return {
            "farm_id": str(farm_id),
            "name": data.name,
            "boundary": data.boundary.model_dump(mode="json"),
            "zones": [
                {"id": str(zone.id) if zone.id else None, "name": zone.name, "type": zone.zone_type}
                for zone in data.zones
            ],
            "gateways": [
                {
                    "id": str(gateway.id) if gateway.id else None,
                    "name": gateway.name,
                    "hardware_id": gateway.hardware_id,
                    "active": gateway.is_active,
                }
                for gateway in data.lora_gateways
            ],
        }
