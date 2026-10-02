"""Sectors of a farm: every member sees them, the owner (and the administrator) changes them."""

from __future__ import annotations

import builtins
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict, PermissionDenied, ResourceNotFound
from app.core.permissions import FARM_OWNER, SYSTEM_ADMIN
from app.models.sector import Sector
from app.models.user import User
from app.models.zone import FarmZone
from app.schemas.sector import SectorCreate, SectorUpdate
from app.services import camera_client
from app.services.audit import changes_between, record_action, snapshot
from app.services.veterinary_service import VeterinaryService

EDITORS = {SYSTEM_ADMIN, FARM_OWNER}


class SectorService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    async def list(self, farm_id: UUID, user: User) -> list[Sector]:
        await self.members.member_role(farm_id, user)
        rows = await self.session.scalars(
            select(Sector).where(Sector.farm_id == farm_id).order_by(func.lower(Sector.name))
        )
        return list(rows)

    async def create(self, farm_id: UUID, data: SectorCreate, user: User) -> Sector:
        await self._require_editor(farm_id, user)
        await self._check_name(farm_id, data.name)
        await self._check_zone(farm_id, data.zone_id)
        sector = Sector(
            farm_id=farm_id,
            name=data.name,
            description=data.description,
            zone_id=data.zone_id,
            created_by=user.id,
        )
        self.session.add(sector)
        await self.session.flush()
        await record_action(
            self.session,
            actor=user,
            farm_id=farm_id,
            action="sector.created",
            resource_type="sector",
            resource_id=sector.id,
            details={"sector": sector.name},
        )
        await self.session.commit()
        await self.session.refresh(sector)
        return sector

    async def update(self, sector_id: UUID, data: SectorUpdate, user: User) -> Sector:
        sector = await self._get(sector_id)
        await self._require_editor(sector.farm_id, user)
        changes = data.model_dump(exclude_unset=True)
        if changes.get("name") and changes["name"] != sector.name:
            await self._check_name(sector.farm_id, changes["name"])
        if "zone_id" in changes:
            await self._check_zone(sector.farm_id, changes["zone_id"])
        before = snapshot(sector, changes.keys())
        for field, value in changes.items():
            if value is not None or field in {"description", "zone_id"}:
                setattr(sector, field, value)
        await record_action(
            self.session,
            actor=user,
            farm_id=sector.farm_id,
            action="sector.updated",
            resource_type="sector",
            resource_id=sector.id,
            details={"sector": sector.name, "changes": changes_between(before, changes)},
        )
        await self.session.commit()
        await self.session.refresh(sector)
        return sector

    async def delete(self, sector_id: UUID, user: User) -> None:
        """Refused while cameras are in it — and when the camera service cannot say."""
        sector = await self._get(sector_id)
        await self._require_editor(sector.farm_id, user)
        count = await camera_client.cameras_in_sector(sector.id)
        if count:
            raise Conflict(f"{count} camera(s) still in this sector: move or delete them first")
        await record_action(
            self.session,
            actor=user,
            farm_id=sector.farm_id,
            action="sector.deleted",
            resource_type="sector",
            resource_id=sector.id,
            details={"sector": sector.name},
        )
        await self.session.delete(sector)
        await self.session.commit()

    async def internal_get(self, farm_id: UUID, sector_id: UUID) -> Sector:
        """For the other farm services: the sector, only if it belongs to this farm."""
        sector = await self.session.get(Sector, sector_id)
        if sector is None or sector.farm_id != farm_id:
            raise ResourceNotFound("Sector not found on this farm")
        return sector

    async def internal_list(self, farm_id: UUID) -> builtins.list[Sector]:
        rows = await self.session.scalars(
            select(Sector).where(Sector.farm_id == farm_id).order_by(func.lower(Sector.name))
        )
        return list(rows)

    async def _get(self, sector_id: UUID) -> Sector:
        sector = await self.session.get(Sector, sector_id)
        if sector is None:
            raise ResourceNotFound("Sector not found")
        return sector

    async def _require_editor(self, farm_id: UUID, user: User) -> None:
        if await self.members.member_role(farm_id, user) not in EDITORS:
            raise PermissionDenied("Only the owner changes the sectors of the farm")

    async def _check_zone(self, farm_id: UUID, zone_id: UUID | None) -> None:
        """A sector lies in a zone of its own farm (or in none yet)."""
        if zone_id is None:
            return
        zone = await self.session.get(FarmZone, zone_id)
        if zone is None or zone.farm_id != farm_id:
            raise ResourceNotFound("This zone is not on the farm")

    async def _check_name(self, farm_id: UUID, name: str) -> None:
        taken = await self.session.scalar(
            select(Sector.id).where(
                Sector.farm_id == farm_id, func.lower(Sector.name) == name.lower()
            )
        )
        if taken is not None:
            raise Conflict("A sector already has this name on the farm")
