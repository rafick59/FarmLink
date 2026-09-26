from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict, PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import (
    READ_ONLY,
    SYSTEM_ADMIN,
    VETERINARIAN,
    is_system_administrator,
)
from app.models.animal import Animal
from app.models.business import Alert
from app.models.farm import Farm
from app.models.user import User
from app.models.veterinary import Diagnosis, DiagnosisCode
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.schemas.veterinary import AlertFeedback, AnimalDiagnosisCreate, DiagnosisCreate

OPEN_BEFORE_DIAGNOSIS = {"ACTIVE", "READ"}


class VeterinaryService:
    """Medical follow-up: diagnoses and verdicts on alerts."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.permissions = FarmPermissionRepository(session)

    # --- diagnoses -----------------------------------------------------------------

    async def diagnose_alert(self, alert_id: UUID, data: DiagnosisCreate, user: User) -> Diagnosis:
        alert = await self._alert(alert_id)
        await self._require_veterinarian(alert.farm_id, user)
        if alert.animal_id is None:
            raise SpatialRuleViolation("This alert is not about an animal")
        if alert.vet_verdict is not None:
            raise Conflict("This alert has already been diagnosed")

        diagnosis = self._new_diagnosis(alert.farm_id, alert.animal_id, alert.id, data, user)
        self.session.add(diagnosis)
        self._apply_verdict(alert, diagnosis, user)
        await self.session.commit()
        return diagnosis

    async def add_diagnosis(
        self, animal_id: UUID, data: AnimalDiagnosisCreate, user: User
    ) -> Diagnosis:
        animal = await self._animal(animal_id)
        await self._require_veterinarian(animal.farm_id, user)
        if data.alert_id is not None:
            alert = await self._alert(data.alert_id)
            if alert.animal_id != animal.id:
                raise SpatialRuleViolation("This alert is about another animal")
            if alert.vet_verdict is not None:
                raise Conflict("This alert has already been diagnosed")
        else:
            alert = None

        diagnosis = self._new_diagnosis(animal.farm_id, animal.id, data.alert_id, data, user)
        self.session.add(diagnosis)
        if alert is not None:
            self._apply_verdict(alert, diagnosis, user)
        await self.session.commit()
        return diagnosis

    async def list_diagnoses(self, animal_id: UUID, user: User) -> list[Diagnosis]:
        animal = await self._animal(animal_id)
        await self._member_role(animal.farm_id, user)
        statement = (
            select(Diagnosis)
            .where(Diagnosis.animal_id == animal.id)
            .order_by(Diagnosis.diagnosed_at.desc())
        )
        return list(await self.session.scalars(statement))

    # --- alert feedback ------------------------------------------------------------

    async def alert_feedback(self, alert_id: UUID, data: AlertFeedback, user: User) -> Alert:
        alert = await self._alert(alert_id)
        if await self._member_role(alert.farm_id, user) == READ_ONLY:
            raise PermissionDenied("Read-only members cannot answer alerts")
        alert.farmer_feedback = data.feedback
        alert.feedback_by = user.id
        alert.feedback_at = datetime.now(timezone.utc)
        await self.session.commit()
        return alert

    # --- helpers -------------------------------------------------------------------

    @staticmethod
    def _new_diagnosis(
        farm_id: UUID,
        animal_id: UUID,
        alert_id: UUID | None,
        data: DiagnosisCreate,
        user: User,
    ) -> Diagnosis:
        return Diagnosis(
            farm_id=farm_id,
            animal_id=animal_id,
            alert_id=alert_id,
            vet_id=user.id,
            diagnosed_at=data.diagnosed_at or datetime.now(timezone.utc),
            diagnosis=data.diagnosis.value,
            other_label=data.other_label,
            severity=data.severity.value,
            notes=data.notes,
        )

    @staticmethod
    def _apply_verdict(alert: Alert, diagnosis: Diagnosis, user: User) -> None:
        """A « false alarm » diagnosis dismisses the alert; any other confirms it."""
        if diagnosis.diagnosis == DiagnosisCode.FALSE_ALARM.value:
            alert.vet_verdict = "REJECTED"
            alert.status = "DISMISSED"
            alert.resolved_at = datetime.now(timezone.utc)
            alert.resolved_by = user.id
        else:
            alert.vet_verdict = "CONFIRMED"
            if alert.status in OPEN_BEFORE_DIAGNOSIS:
                alert.status = "IN_PROGRESS"

    async def _member_role(self, farm_id: UUID, user: User) -> str:
        """The user's role on the farm (SYSTEM_ADMIN for administrators)."""
        if await self.session.get(Farm, farm_id) is None:
            raise ResourceNotFound("Farm not found")
        if is_system_administrator(user):
            return SYSTEM_ADMIN
        member = await self.permissions.get_assignment(user.id, farm_id)
        if member is None or not member.active or not member.can_view:
            raise PermissionDenied("You are not assigned to this farm")
        return member.role_name

    async def _require_veterinarian(self, farm_id: UUID, user: User) -> None:
        # A medical act: only the farm's veterinarians, system administrators included.
        if await self._member_role(farm_id, user) != VETERINARIAN:
            raise PermissionDenied("Only a veterinarian of this farm can do this")

    async def _animal(self, animal_id: UUID) -> Animal:
        animal = await self.session.get(Animal, animal_id)
        if animal is None:
            raise ResourceNotFound("Animal not found")
        return animal

    async def _alert(self, alert_id: UUID) -> Alert:
        alert = await self.session.get(Alert, alert_id)
        if alert is None:
            raise ResourceNotFound("Alert not found")
        return alert
