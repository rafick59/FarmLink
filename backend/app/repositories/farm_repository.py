from __future__ import annotations

from collections.abc import Collection
from uuid import UUID

from geoalchemy2.functions import ST_AsGeoJSON
from sqlalchemy import Select, func, select, text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.farm import Farm, FarmStatus
from app.models.infrastructure import LoRaGateway
from app.models.sector import Sector
from app.models.zone import FarmZone


class FarmRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def _farm_overview_statement(self) -> Select:
        lora_count = (
            select(func.count())
            .select_from(LoRaGateway)
            .where(LoRaGateway.farm_id == Farm.id)
            .scalar_subquery()
        )
        zone_count = (
            select(func.count())
            .select_from(FarmZone)
            .where(FarmZone.farm_id == Farm.id)
            .scalar_subquery()
        )
        return select(
            Farm.id,
            Farm.name,
            Farm.code,
            Farm.owner_name,
            Farm.address,
            Farm.city,
            Farm.region,
            Farm.country,
            Farm.postal_code,
            Farm.status,
            Farm.area_hectares,
            ST_AsGeoJSON(Farm.boundary).label("boundary_geojson"),
            lora_count.label("lora_gateway_count"),
            zone_count.label("zone_count"),
        )

    async def list_overviews(
        self, farm_ids: Collection[UUID] | None = None, *, include_archived: bool = False
    ) -> list[RowMapping]:
        statement = self._farm_overview_statement().order_by(Farm.name)
        if farm_ids is not None:
            statement = statement.where(Farm.id.in_(farm_ids))
        if not include_archived:
            statement = statement.where(Farm.status != FarmStatus.ARCHIVED.value)
        result = await self.session.execute(statement)
        return list(result.mappings())

    async def get_overview(self, farm_id: UUID) -> RowMapping | None:
        result = await self.session.execute(
            self._farm_overview_statement().where(Farm.id == farm_id)
        )
        return result.mappings().one_or_none()

    async def get(self, farm_id: UUID) -> Farm | None:
        statement = select(Farm).where(Farm.id == farm_id)
        return await self.session.scalar(statement)

    async def get_topology(self, farm_id: UUID) -> Farm | None:
        statement = (
            select(Farm)
            .options(
                selectinload(Farm.lora_gateways),
                selectinload(Farm.zones),
            )
            .where(Farm.id == farm_id)
        )
        return await self.session.scalar(statement)

    async def add(self, farm: Farm) -> Farm:
        self.session.add(farm)
        await self.session.flush()
        return farm

    async def calculate_area_hectares(self, farm_id: UUID) -> float:
        result = await self.session.scalar(
            text("SELECT ST_Area(boundary::geography) / 10000.0 FROM farms WHERE id = :farm_id"),
            {"farm_id": farm_id},
        )
        return float(result or 0)

    async def list_zone_rows(self, farm_id: UUID) -> list[RowMapping]:
        statement = (
            select(
                FarmZone.id,
                FarmZone.farm_id,
                FarmZone.name,
                FarmZone.code,
                FarmZone.zone_type,
                FarmZone.is_restricted,
                FarmZone.entry_alert_enabled,
                FarmZone.exit_alert_enabled,
                FarmZone.description,
                ST_AsGeoJSON(FarmZone.boundary).label("boundary_geojson"),
            )
            .where(FarmZone.farm_id == farm_id)
            .order_by(FarmZone.name)
        )
        result = await self.session.execute(statement)
        return list(result.mappings())

    async def get_zone_row(self, zone_id: UUID) -> RowMapping | None:
        result = await self.session.execute(
            select(
                FarmZone.id,
                FarmZone.farm_id,
                FarmZone.name,
                FarmZone.code,
                FarmZone.zone_type,
                FarmZone.is_restricted,
                FarmZone.entry_alert_enabled,
                FarmZone.exit_alert_enabled,
                FarmZone.description,
                ST_AsGeoJSON(FarmZone.boundary).label("boundary_geojson"),
            ).where(FarmZone.id == zone_id)
        )
        return result.mappings().one_or_none()

    async def get_zone(self, zone_id: UUID) -> FarmZone | None:
        return await self.session.get(FarmZone, zone_id)

    async def count_zones(self, farm_id: UUID) -> int:
        count = await self.session.scalar(
            select(func.count()).select_from(FarmZone).where(FarmZone.farm_id == farm_id)
        )
        return int(count or 0)

    async def list_lora_gateways_for_zone(self, zone_id: UUID) -> list[LoRaGateway]:
        result = await self.session.scalars(
            select(LoRaGateway).where(LoRaGateway.zone_id == zone_id)
        )
        return list(result)

    async def sector_names_in_zone(self, zone_id: UUID) -> list[str]:
        """The sectors lying in a zone (a zone holding sectors is not deleted)."""
        rows = await self.session.scalars(
            select(Sector.name).where(Sector.zone_id == zone_id).order_by(Sector.name)
        )
        return list(rows)
