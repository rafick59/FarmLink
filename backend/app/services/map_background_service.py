"""The farm map's background image: versions, setting on the map, rights.

Every member of the farm sees it; only the owner and the administrators send, set or
restore it. The last MAP_BACKGROUND_KEEP versions are kept, each with its own setting.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import homography, map_image
from app.core.config import get_settings
from app.core.exceptions import (
    PermissionDenied,
    ResourceNotFound,
    SpatialRuleViolation,
    UnsupportedFile,
)
from app.core.permissions import FARM_OWNER, SYSTEM_ADMIN
from app.models.map_background import MapBackground
from app.models.user import User
from app.schemas.map_background import CalibrationIn, MapBackgroundRead
from app.services.audit import record_action
from app.services.veterinary_service import VeterinaryService

EDITORS = {FARM_OWNER, SYSTEM_ADMIN}
URL_PREFIX = "/map/bg"


def to_read(background: MapBackground, author: str | None) -> MapBackgroundRead:
    pitch = background.gimbal_pitch
    return MapBackgroundRead(
        id=background.id,
        farm_id=background.farm_id,
        url=f"{URL_PREFIX}/{background.file_hash}.webp",
        width=background.width,
        height=background.height,
        size_bytes=background.size_bytes,
        calibration=background.calibration,
        exif_gps=background.exif_gps,
        gimbal_pitch=pitch,
        oblique=pitch is not None and abs(pitch + 90) > map_image.VERTICAL_WITHIN_DEGREES,
        is_active=background.is_active,
        created_at=background.created_at,
        created_by=background.created_by,
        created_by_name=author,
    )


class MapBackgroundService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    async def _require_editor(self, farm_id: UUID, user: User) -> None:
        if await self.members.member_role(farm_id, user) not in EDITORS:
            raise PermissionDenied("Only the farm owner can change the map background")

    async def _read(self, backgrounds: list[MapBackground]) -> list[MapBackgroundRead]:
        authors_ids = {item.created_by for item in backgrounds if item.created_by}
        authors = {
            author.id: author.full_name
            for author in await self.session.scalars(select(User).where(User.id.in_(authors_ids)))
        }
        return [
            to_read(item, authors.get(item.created_by) if item.created_by else None)
            for item in backgrounds
        ]

    async def _get(self, farm_id: UUID, background_id: UUID) -> MapBackground:
        background = await self.session.get(MapBackground, background_id)
        if background is None or background.farm_id != farm_id:
            raise ResourceNotFound("Background image not found")
        return background

    # --- reading -----------------------------------------------------------------------

    async def active(self, farm_id: UUID, user: User) -> MapBackgroundRead | None:
        await self.members.member_role(farm_id, user)
        background = await self.session.scalar(
            select(MapBackground).where(
                MapBackground.farm_id == farm_id, MapBackground.is_active.is_(True)
            )
        )
        return (await self._read([background]))[0] if background else None

    async def versions(self, farm_id: UUID, user: User) -> list[MapBackgroundRead]:
        await self.members.member_role(farm_id, user)
        rows = await self.session.scalars(
            select(MapBackground)
            .where(MapBackground.farm_id == farm_id)
            .order_by(MapBackground.created_at.desc(), MapBackground.id)
        )
        return await self._read(list(rows))

    async def file(self, file_hash: str, user: User) -> Path:
        """The WebP, for a member of a farm that has this image."""
        farms = list(
            await self.session.scalars(
                select(MapBackground.farm_id).where(MapBackground.file_hash == file_hash).distinct()
            )
        )
        for farm_id in farms:
            try:
                await self.members.member_role(farm_id, user)
            except (PermissionDenied, ResourceNotFound):
                continue
            path = map_image.resolve(farm_id, file_hash)
            if path.is_file():
                return path
        raise ResourceNotFound("Background image not found")

    # --- changing ----------------------------------------------------------------------

    async def upload(self, farm_id: UUID, content: bytes, user: User) -> MapBackgroundRead:
        await self._require_editor(farm_id, user)
        try:
            image = map_image.process(content)
        except map_image.InvalidImage as error:
            raise UnsupportedFile(str(error)) from error
        map_image.save(farm_id, image)
        await self._deactivate(farm_id)
        background = MapBackground(
            farm_id=farm_id,
            file_hash=image.file_hash,
            width=image.width,
            height=image.height,
            size_bytes=len(image.content),
            calibration=None,
            exif_gps=image.gps,
            gimbal_pitch=image.gimbal_pitch,
            is_active=True,
            created_by=user.id,
            # Dated here: several versions sent in one transaction still come in order.
            created_at=datetime.now(timezone.utc),
        )
        self.session.add(background)
        await self.session.flush()
        await record_action(
            self.session,
            actor=user,
            farm_id=farm_id,
            action="map_background.uploaded",
            resource_type="map_background",
            resource_id=background.id,
            details={"width": image.width, "height": image.height, "gps": bool(image.gps)},
        )
        removed = await self._prune(farm_id)
        await self.session.commit()
        for old_hash in removed:
            if not await self._hash_still_used(farm_id, old_hash):
                map_image.delete(farm_id, old_hash)
        await self.session.refresh(background)
        return (await self._read([background]))[0]

    async def calibrate(
        self, farm_id: UUID, background_id: UUID, data: CalibrationIn, user: User
    ) -> MapBackgroundRead:
        await self._require_editor(farm_id, user)
        background = await self._get(farm_id, background_id)
        image_points = [(point.image[0], point.image[1]) for point in data.points]
        ground_points = [(point.map[0], point.map[1]) for point in data.points]
        for x, y in image_points:
            if not (0 <= x <= background.width and 0 <= y <= background.height):
                raise SpatialRuleViolation("A setting point is outside the image")
        try:
            homography.check_setting(image_points, ground_points)
        except homography.DegenerateSetting as error:
            raise SpatialRuleViolation(f"Unusable setting: {error}") from error
        background.calibration = {
            "points": [point.model_dump() for point in data.points],
            "opacity": data.opacity,
        }
        await record_action(
            self.session,
            actor=user,
            farm_id=farm_id,
            action="map_background.calibrated",
            resource_type="map_background",
            resource_id=background.id,
            details={"opacity": data.opacity},
        )
        await self.session.commit()
        await self.session.refresh(background)
        return (await self._read([background]))[0]

    async def restore(self, farm_id: UUID, background_id: UUID, user: User) -> MapBackgroundRead:
        await self._require_editor(farm_id, user)
        background = await self._get(farm_id, background_id)
        if not background.is_active:
            await self._deactivate(farm_id)
            background.is_active = True
            await record_action(
                self.session,
                actor=user,
                farm_id=farm_id,
                action="map_background.restored",
                resource_type="map_background",
                resource_id=background.id,
                details={},
            )
            await self.session.commit()
            await self.session.refresh(background)
        return (await self._read([background]))[0]

    # --- helpers -----------------------------------------------------------------------

    async def _deactivate(self, farm_id: UUID) -> None:
        await self.session.execute(
            update(MapBackground)
            .where(MapBackground.farm_id == farm_id, MapBackground.is_active.is_(True))
            .values(is_active=False)
        )
        await self.session.flush()

    async def _prune(self, farm_id: UUID) -> list[str]:
        """Only the last MAP_BACKGROUND_KEEP versions stay (the active one always does)."""
        rows = list(
            await self.session.scalars(
                select(MapBackground)
                .where(MapBackground.farm_id == farm_id)
                .order_by(MapBackground.created_at.desc(), MapBackground.id)
            )
        )
        keep = max(get_settings().MAP_BACKGROUND_KEEP, 1)
        older = [row for row in rows if not row.is_active][keep - 1 :]
        for old in older:
            await self.session.delete(old)
        await self.session.flush()
        return [old.file_hash for old in older]

    async def _hash_still_used(self, farm_id: UUID, file_hash: str) -> bool:
        found = await self.session.scalar(
            select(MapBackground.id).where(
                MapBackground.farm_id == farm_id, MapBackground.file_hash == file_hash
            )
        )
        return found is not None
