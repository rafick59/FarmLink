from __future__ import annotations

from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.health_rules import RULES, check_consistency
from app.core.permissions import FARM_OWNER, SYSTEM_ADMIN, VETERINARIAN
from app.models.animal import Animal
from app.models.user import User
from app.models.veterinary import HealthThreshold
from app.schemas.veterinary import ThresholdRead
from app.services.audit import record_action
from app.services.veterinary_service import VeterinaryService

# « Régler les seuils d'alerte santé »: farm owner and veterinarians.
THRESHOLD_EDITORS = {FARM_OWNER, VETERINARIAN, SYSTEM_ADMIN}


async def effective_thresholds(
    session: AsyncSession, farm_id: UUID, animal_id: UUID | None = None
) -> dict[str, float]:
    """Thresholds in force: the animal's value > the farm's value > the default."""
    values = {key: rule.default for key, rule in RULES.items()}
    farm_rows, animal_rows = await _stored(session, farm_id, animal_id)
    values.update(farm_rows)
    values.update(animal_rows)
    return values


async def _stored(
    session: AsyncSession, farm_id: UUID, animal_id: UUID | None
) -> tuple[dict[str, float], dict[str, float]]:
    statement = select(HealthThreshold).where(HealthThreshold.farm_id == farm_id)
    if animal_id is None:
        statement = statement.where(HealthThreshold.animal_id.is_(None))
    else:
        statement = statement.where(
            HealthThreshold.animal_id.is_(None) | (HealthThreshold.animal_id == animal_id)
        )
    farm_rows: dict[str, float] = {}
    animal_rows: dict[str, float] = {}
    for row in await session.scalars(statement):
        if row.rule in RULES:
            (farm_rows if row.animal_id is None else animal_rows)[row.rule] = row.value
    return farm_rows, animal_rows


class ThresholdService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    async def farm_thresholds(self, farm_id: UUID, user: User) -> list[ThresholdRead]:
        await self.members.member_role(farm_id, user)
        return await self._read(farm_id, None)

    async def animal_thresholds(self, animal_id: UUID, user: User) -> list[ThresholdRead]:
        animal = await self._animal(animal_id)
        await self.members.member_role(animal.farm_id, user)
        return await self._read(animal.farm_id, animal.id)

    async def set_farm_thresholds(
        self, farm_id: UUID, values: dict[str, float | None], user: User
    ) -> list[ThresholdRead]:
        await self._require_editor(farm_id, user)
        await self._save(farm_id, None, values, user)
        return await self._read(farm_id, None)

    async def set_animal_thresholds(
        self, animal_id: UUID, values: dict[str, float | None], user: User
    ) -> list[ThresholdRead]:
        animal = await self._animal(animal_id)
        await self._require_editor(animal.farm_id, user)
        farm_only = [key for key in values if key in RULES and not RULES[key].per_animal]
        if farm_only:
            raise SpatialRuleViolation(f"Farm-wide setting, not per animal: {', '.join(farm_only)}")
        await self._save(animal.farm_id, animal.id, values, user)
        return await self._read(animal.farm_id, animal.id)

    async def _save(
        self,
        farm_id: UUID,
        animal_id: UUID | None,
        values: dict[str, float | None],
        user: User,
    ) -> None:
        """Store the given values; None resets a rule to the level above."""
        unknown = sorted(set(values) - set(RULES))
        if unknown:
            raise SpatialRuleViolation(f"Unknown threshold: {', '.join(unknown)}")
        for key, value in values.items():
            rule = RULES[key]
            if value is not None and not rule.minimum <= value <= rule.maximum:
                raise SpatialRuleViolation(
                    f"{key} must be between {rule.minimum:g} and {rule.maximum:g} {rule.unit}"
                )

        # Thresholds as they will be after this change, to check they stay consistent.
        farm_rows, animal_rows = await _stored(self.session, farm_id, animal_id)
        future_before = dict(animal_rows if animal_id is not None else farm_rows)
        future = {key: rule.default for key, rule in RULES.items()}
        future.update(farm_rows)
        future.update(animal_rows)
        for key, value in values.items():
            if value is not None:
                future[key] = value
            elif animal_id is not None:  # back to the farm's value, else the default
                future[key] = farm_rows.get(key, RULES[key].default)
            else:  # farm level: back to the default
                future[key] = RULES[key].default
        try:
            check_consistency(future)
        except ValueError as error:
            raise SpatialRuleViolation(str(error)) from error

        scope = (
            HealthThreshold.animal_id.is_(None)
            if animal_id is None
            else (HealthThreshold.animal_id == animal_id)
        )
        await self.session.execute(
            delete(HealthThreshold).where(
                HealthThreshold.farm_id == farm_id, scope, HealthThreshold.rule.in_(list(values))
            )
        )
        await record_action(
            self.session,
            actor=user,
            farm_id=farm_id,
            action="thresholds.updated",
            resource_type="thresholds",
            resource_id=animal_id or farm_id,
            changes={
                key: {"from": future_before.get(key), "to": value} for key, value in values.items()
            },
            details={"animal_id": animal_id},
        )
        for key, value in values.items():
            if value is not None:
                self.session.add(
                    HealthThreshold(
                        farm_id=farm_id,
                        animal_id=animal_id,
                        rule=key,
                        value=value,
                        updated_by=user.id,
                    )
                )
        await self.session.commit()

    async def _read(self, farm_id: UUID, animal_id: UUID | None) -> list[ThresholdRead]:
        farm_rows, animal_rows = await _stored(self.session, farm_id, animal_id)
        rows = []
        for key, rule in RULES.items():
            farm_value = farm_rows.get(key)
            animal_value = animal_rows.get(key) if animal_id is not None else None
            effective = next(
                value for value in (animal_value, farm_value, rule.default) if value is not None
            )
            rows.append(
                ThresholdRead(
                    rule=key,
                    unit=rule.unit,
                    default=rule.default,
                    minimum=rule.minimum,
                    maximum=rule.maximum,
                    per_animal=rule.per_animal,
                    farm_value=farm_value,
                    animal_value=animal_value,
                    value=effective,
                )
            )
        return rows

    async def _require_editor(self, farm_id: UUID, user: User) -> None:
        if await self.members.member_role(farm_id, user) not in THRESHOLD_EDITORS:
            raise PermissionDenied("Only the farm owner or a veterinarian can set thresholds")

    async def _animal(self, animal_id: UUID) -> Animal:
        animal = await self.session.get(Animal, animal_id)
        if animal is None:
            raise ResourceNotFound("Animal not found")
        return animal
