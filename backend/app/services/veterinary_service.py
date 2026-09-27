from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict, PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import (
    FARM_MANAGER,
    FARM_OWNER,
    FARM_WORKER,
    READ_ONLY,
    SYSTEM_ADMIN,
    VETERINARIAN,
    is_system_administrator,
)
from app.core.time import farm_today
from app.models.animal import Animal
from app.models.business import Alert
from app.models.farm import Farm
from app.models.user import User
from app.models.veterinary import AnimalWatch, Diagnosis, DiagnosisCode, Treatment, VetVisit
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.schemas.veterinary import (
    AlertFeedback,
    AnimalDiagnosisCreate,
    DiagnosisCreate,
    TreatmentCreate,
    TreatmentUpdate,
    VisitAnimal,
    VisitCreate,
    VisitRead,
    VisitUpdate,
    WatchCreate,
    WatchRead,
    WithdrawalRead,
)
from app.services.audit import changes_between, record_action, snapshot
from app.services.notification_service import notify_vet_act, publish

OPEN_BEFORE_DIAGNOSIS = {"ACTIVE", "READ"}
# Roles that may note a treatment themselves; it stays « not verified » until a vet checks it.
TREATMENT_NOTE_ROLES = {FARM_OWNER, FARM_MANAGER, FARM_WORKER, SYSTEM_ADMIN}
# Same principle for a diagnosis, but restricted to the owner and administrators.
DIAGNOSIS_NOTE_ROLES = {FARM_OWNER, SYSTEM_ADMIN}


async def active_watch(session: AsyncSession, animal_id: UUID) -> AnimalWatch | None:
    """The animal's reinforced watch in force today, if any."""
    statement = (
        select(AnimalWatch)
        .where(
            AnimalWatch.animal_id == animal_id,
            AnimalWatch.ended_at.is_(None),
            AnimalWatch.until >= farm_today(),
        )
        .order_by(AnimalWatch.created_at.desc())
    )
    return await session.scalar(statement)


def withdrawal_end(end_date: date, days: int) -> date:
    """First day milk or meat may be delivered again: last treatment day + withdrawal."""
    return end_date + timedelta(days=days)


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
        notes = await self._notify_diagnosis(diagnosis, user)
        await self.session.commit()
        await publish(notes)
        return diagnosis

    async def add_diagnosis(
        self, animal_id: UUID, data: AnimalDiagnosisCreate, user: User
    ) -> Diagnosis:
        animal = await self.get_animal(animal_id)
        verified = await self._diagnosis_author(animal.farm_id, user)
        if data.alert_id is not None:
            # Settling an alert stays a veterinary verdict.
            await self._require_veterinarian(animal.farm_id, user)
            alert = await self._alert(data.alert_id)
            if alert.animal_id != animal.id:
                raise SpatialRuleViolation("This alert is about another animal")
            if alert.vet_verdict is not None:
                raise Conflict("This alert has already been diagnosed")
        else:
            alert = None

        diagnosis = self._new_diagnosis(
            animal.farm_id, animal.id, data.alert_id, data, user, verified
        )
        self.session.add(diagnosis)
        if alert is not None:
            self._apply_verdict(alert, diagnosis, user)
        notes = await self._notify_diagnosis(diagnosis, user)
        await self.session.commit()
        await publish(notes)
        return diagnosis

    async def update_diagnosis(
        self, animal_id: UUID, diagnosis_id: UUID, data: DiagnosisCreate, user: User
    ) -> Diagnosis:
        """Correct a diagnosis. A veterinarian's conclusion stays the veterinarian's to change."""
        diagnosis = await self.session.get(Diagnosis, diagnosis_id)
        if diagnosis is None or diagnosis.animal_id != animal_id:
            raise ResourceNotFound("Diagnosis not found")
        verified = await self._diagnosis_author(diagnosis.farm_id, user)
        if diagnosis.verified_by_vet and not verified:
            raise PermissionDenied("Only a veterinarian can change a verified diagnosis")

        diagnosis.diagnosis = data.diagnosis.value
        diagnosis.other_label = data.other_label
        diagnosis.severity = data.severity.value
        diagnosis.notes = data.notes
        if data.diagnosed_at is not None:
            diagnosis.diagnosed_at = data.diagnosed_at
        await self.session.commit()
        return diagnosis

    async def list_diagnoses(self, animal_id: UUID, user: User) -> list[Diagnosis]:
        animal = await self.get_animal(animal_id)
        await self.member_role(animal.farm_id, user)
        statement = (
            select(Diagnosis)
            .where(Diagnosis.animal_id == animal.id)
            .order_by(Diagnosis.diagnosed_at.desc())
        )
        return list(await self.session.scalars(statement))

    # --- alert feedback ------------------------------------------------------------

    async def alert_feedback(self, alert_id: UUID, data: AlertFeedback, user: User) -> Alert:
        alert = await self._alert(alert_id)
        if await self.member_role(alert.farm_id, user) == READ_ONLY:
            raise PermissionDenied("Read-only members cannot answer alerts")
        alert.farmer_feedback = data.feedback
        alert.feedback_by = user.id
        alert.feedback_at = datetime.now(timezone.utc)
        await self.session.commit()
        return alert

    # --- treatments ----------------------------------------------------------------

    async def add_treatment(self, animal_id: UUID, data: TreatmentCreate, user: User) -> Treatment:
        animal = await self.get_animal(animal_id)
        verified = await self._treatment_author(animal.farm_id, user)
        if data.diagnosis_id is not None:
            diagnosis = await self.session.get(Diagnosis, data.diagnosis_id)
            if diagnosis is None or diagnosis.animal_id != animal.id:
                raise SpatialRuleViolation("This diagnosis is about another animal")

        treatment = Treatment(
            farm_id=animal.farm_id,
            animal_id=animal.id,
            recorded_by=user.id,
            **data.model_dump(),
        )
        self._sign(treatment, user, verified)
        self._compute_withdrawals(treatment)
        self.session.add(treatment)
        notes = []
        if verified:  # a prescription by the veterinarian
            notes = await notify_vet_act(
                self.session,
                vet=user,
                farm_id=animal.farm_id,
                kind="VET_TREATMENT",
                animal_id=animal.id,
                animal_label=animal.name or animal.ear_tag,
                data={
                    "product": treatment.product,
                    "milk_free_on": treatment.milk_free_on,
                    "meat_free_on": treatment.meat_free_on,
                },
            )
        await self.session.commit()
        await publish(notes)
        return treatment

    async def update_treatment(
        self, animal_id: UUID, treatment_id: UUID, data: TreatmentUpdate, user: User
    ) -> Treatment:
        treatment = await self.session.get(Treatment, treatment_id)
        if treatment is None or treatment.animal_id != animal_id:
            raise ResourceNotFound("Treatment not found")
        verified = await self._treatment_author(treatment.farm_id, user)
        if treatment.verified_by_vet and not verified:
            raise PermissionDenied("Only a veterinarian can change a verified treatment")

        changes = {
            field: value
            for field, value in data.model_dump(exclude_unset=True).items()
            if value is not None
        }
        start = changes.get("start_date", treatment.start_date)
        if changes.get("end_date", treatment.end_date) < start:
            raise SpatialRuleViolation("The treatment cannot end before it starts")
        was_verified = treatment.verified_by_vet
        before = snapshot(treatment, changes.keys())
        for field, value in changes.items():
            setattr(treatment, field, value)
        self._sign(treatment, user, verified)
        self._compute_withdrawals(treatment)
        await record_action(
            self.session,
            actor=user,
            farm_id=treatment.farm_id,
            action="treatment.verified" if verified and not was_verified else "treatment.updated",
            resource_type="treatment",
            resource_id=treatment.id,
            changes=changes_between(before, changes),
            details={"animal_id": treatment.animal_id, "product": treatment.product},
        )
        await self.session.commit()
        return treatment

    async def list_treatments(self, animal_id: UUID, user: User) -> list[Treatment]:
        animal = await self.get_animal(animal_id)
        await self.member_role(animal.farm_id, user)
        statement = (
            select(Treatment)
            .where(Treatment.animal_id == animal.id)
            .order_by(Treatment.start_date.desc(), Treatment.created_at.desc())
        )
        return list(await self.session.scalars(statement))

    async def withdrawals(self, farm_id: UUID, day: date | None = None) -> list[WithdrawalRead]:
        """Treatments whose milk or meat withdrawal is still running on `day` (default today)."""
        day = day or farm_today()
        statement = (
            select(Treatment, Animal.ear_tag, Animal.name)
            .join(Animal, Animal.id == Treatment.animal_id)
            .where(
                Treatment.farm_id == farm_id,
                Treatment.start_date <= day,
                (Treatment.milk_free_on > day) | (Treatment.meat_free_on > day),
            )
            .order_by(Treatment.milk_free_on.desc(), Animal.ear_tag)
        )
        return [
            WithdrawalRead(
                day=day,
                treatment_id=treatment.id,
                animal_id=treatment.animal_id,
                ear_tag=ear_tag,
                animal_name=name,
                product=treatment.product,
                end_date=treatment.end_date,
                milk_free_on=treatment.milk_free_on,
                meat_free_on=treatment.meat_free_on,
                milk_withheld=treatment.milk_free_on > day,
                meat_withheld=treatment.meat_free_on > day,
                verified_by_vet=treatment.verified_by_vet,
            )
            for treatment, ear_tag, name in await self.session.execute(statement)
        ]

    async def _treatment_author(self, farm_id: UUID, user: User) -> bool:
        """True when a veterinarian writes it (verified), False for a breeder's note."""
        role = await self.member_role(farm_id, user)
        if role == VETERINARIAN:
            return True
        if role in TREATMENT_NOTE_ROLES:
            return False
        raise PermissionDenied("You cannot record treatments for this farm")

    @staticmethod
    def _sign(treatment: Treatment, user: User, verified: bool) -> None:
        if verified:
            treatment.verified_by_vet = True
            treatment.vet_id = user.id
        else:
            treatment.verified_by_vet = False

    @staticmethod
    def _compute_withdrawals(treatment: Treatment) -> None:
        treatment.milk_free_on = withdrawal_end(treatment.end_date, treatment.milk_withdrawal_days)
        treatment.meat_free_on = withdrawal_end(treatment.end_date, treatment.meat_withdrawal_days)

    # --- reinforced watch -----------------------------------------------------------

    async def start_watch(self, animal_id: UUID, data: WatchCreate, user: User) -> WatchRead:
        animal = await self.get_animal(animal_id)
        await self._require_veterinarian(animal.farm_id, user)
        current = await active_watch(self.session, animal.id)
        if current is not None:  # a new decision replaces the previous one
            current.ended_at = datetime.now(timezone.utc)
            current.ended_by = user.id
        watch = AnimalWatch(
            farm_id=animal.farm_id,
            animal_id=animal.id,
            vet_id=user.id,
            until=farm_today() + timedelta(days=data.days),
            reason=data.reason,
            sensitivity_pct=data.sensitivity_pct,
        )
        self.session.add(watch)
        await self.session.commit()
        return self._watch_read(watch, animal)

    async def stop_watch(self, animal_id: UUID, user: User) -> None:
        animal = await self.get_animal(animal_id)
        await self._require_veterinarian(animal.farm_id, user)
        current = await active_watch(self.session, animal.id)
        if current is None:
            raise ResourceNotFound("This animal is not under watch")
        current.ended_at = datetime.now(timezone.utc)
        current.ended_by = user.id
        await record_action(
            self.session,
            actor=user,
            farm_id=animal.farm_id,
            action="watch.stopped",
            resource_type="watch",
            resource_id=current.id,
            details={"animal_id": animal.id, "animal": animal.name or animal.ear_tag},
        )
        await self.session.commit()

    async def current_watch(self, animal_id: UUID, user: User) -> WatchRead | None:
        animal = await self.get_animal(animal_id)
        await self.member_role(animal.farm_id, user)
        watch = await active_watch(self.session, animal.id)
        return None if watch is None else self._watch_read(watch, animal)

    async def farm_watches(self, farm_id: UUID) -> list[WatchRead]:
        statement = (
            select(AnimalWatch, Animal)
            .join(Animal, Animal.id == AnimalWatch.animal_id)
            .where(
                AnimalWatch.farm_id == farm_id,
                AnimalWatch.ended_at.is_(None),
                AnimalWatch.until >= farm_today(),
            )
            .order_by(AnimalWatch.until, Animal.ear_tag)
        )
        return [
            self._watch_read(watch, animal)
            for watch, animal in await self.session.execute(statement)
        ]

    @staticmethod
    def _watch_read(watch: AnimalWatch, animal: Animal) -> WatchRead:
        return WatchRead(
            id=watch.id,
            farm_id=watch.farm_id,
            animal_id=animal.id,
            ear_tag=animal.ear_tag,
            animal_name=animal.name,
            vet_id=watch.vet_id,
            until=watch.until,
            days_left=(watch.until - farm_today()).days,
            reason=watch.reason,
            sensitivity_pct=watch.sensitivity_pct,
        )

    # --- visits ----------------------------------------------------------------------

    async def list_visits(self, farm_id: UUID, scope: str = "all") -> list[VisitRead]:
        statement = select(VetVisit).where(VetVisit.farm_id == farm_id)
        if scope == "upcoming":
            statement = statement.where(VetVisit.done_at.is_(None)).order_by(VetVisit.planned_for)
        elif scope == "past":
            statement = statement.where(VetVisit.done_at.is_not(None)).order_by(
                VetVisit.done_at.desc()
            )
        else:
            statement = statement.order_by(VetVisit.planned_for.desc())
        return [await self.visit_read(visit) for visit in await self.session.scalars(statement)]

    async def plan_visit(self, farm_id: UUID, data: VisitCreate, user: User) -> VisitRead:
        role = await self.member_role(farm_id, user)
        vet_id = data.vet_id or (user.id if role == VETERINARIAN else None)
        if vet_id is not None:
            await self._check_farm_veterinarian(farm_id, vet_id)
        visit = VetVisit(
            farm_id=farm_id,
            vet_id=vet_id,
            created_by=user.id,
            planned_for=data.planned_for,
            reason=data.reason,
            notes=data.notes,
            animals=await self._farm_animals(farm_id, data.animal_ids),
        )
        self.session.add(visit)
        await self.session.commit()
        return await self.visit_read(visit)

    async def update_visit(
        self, farm_id: UUID, visit_id: UUID, data: VisitUpdate, user: User
    ) -> VisitRead:
        visit = await self.session.get(VetVisit, visit_id)
        if visit is None or visit.farm_id != farm_id:
            raise ResourceNotFound("Visit not found")
        changes = data.model_dump(exclude_unset=True)
        if changes.get("vet_id") is not None:
            await self._check_farm_veterinarian(farm_id, changes["vet_id"])
        animal_ids = changes.pop("animal_ids", None)
        animals = None if animal_ids is None else await self._farm_animals(farm_id, animal_ids)
        closing = visit.done_at is None and changes.get("done_at") is not None
        for field, value in changes.items():
            if value is not None or field in {"notes", "done_at"}:
                setattr(visit, field, value)
        if animals is not None:
            visit.animals = animals
        notes = []
        if closing:
            notes = await notify_vet_act(
                self.session,
                vet=user,
                farm_id=farm_id,
                kind="VET_VISIT_DONE",
                animal_id=None,
                animal_label=None,
                data={"reason": visit.reason, "animals": len(visit.animals)},
                day=visit.done_at,
            )
        await self.session.commit()
        await publish(notes)
        return await self.visit_read(visit)

    async def _farm_animals(self, farm_id: UUID, animal_ids: list[UUID]) -> list[Animal]:
        if not animal_ids:
            return []
        wanted = set(animal_ids)
        animals = list(
            await self.session.scalars(
                select(Animal).where(Animal.id.in_(wanted), Animal.farm_id == farm_id)
            )
        )
        if len(animals) != len(wanted):
            raise SpatialRuleViolation("Every animal of a visit must belong to this farm")
        return animals

    async def _check_farm_veterinarian(self, farm_id: UUID, vet_id: UUID) -> None:
        member = await self.permissions.get_assignment(vet_id, farm_id)
        if member is None or not member.active or member.role_name != VETERINARIAN:
            raise SpatialRuleViolation("The visit's veterinarian must be one of this farm's")

    async def visit_read(self, visit: VetVisit) -> VisitRead:
        vet = await self.session.get(User, visit.vet_id) if visit.vet_id else None
        return VisitRead(
            id=visit.id,
            farm_id=visit.farm_id,
            vet_id=visit.vet_id,
            vet_name=vet.full_name if vet else None,
            planned_for=visit.planned_for,
            done_at=visit.done_at,
            reason=visit.reason,
            notes=visit.notes,
            animals=[
                VisitAnimal(id=animal.id, ear_tag=animal.ear_tag, name=animal.name)
                for animal in sorted(visit.animals, key=lambda animal: animal.ear_tag)
            ],
        )

    # --- helpers -------------------------------------------------------------------

    async def _notify_diagnosis(self, diagnosis: Diagnosis, user: User) -> list:
        animal = await self.get_animal(diagnosis.animal_id)
        return await notify_vet_act(
            self.session,
            vet=user,
            farm_id=diagnosis.farm_id,
            kind="VET_DIAGNOSIS",
            animal_id=animal.id,
            animal_label=animal.name or animal.ear_tag,
            data={
                "diagnosis": diagnosis.diagnosis,
                "other_label": diagnosis.other_label,
                "severity": diagnosis.severity,
            },
            day=diagnosis.diagnosed_at,
        )

    @staticmethod
    def _new_diagnosis(
        farm_id: UUID,
        animal_id: UUID,
        alert_id: UUID | None,
        data: DiagnosisCreate,
        user: User,
        verified: bool = True,
    ) -> Diagnosis:
        return Diagnosis(
            farm_id=farm_id,
            animal_id=animal_id,
            alert_id=alert_id,
            vet_id=user.id if verified else None,
            recorded_by=user.id,
            diagnosed_at=data.diagnosed_at or datetime.now(timezone.utc),
            diagnosis=data.diagnosis.value,
            other_label=data.other_label,
            severity=data.severity.value,
            verified_by_vet=verified,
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

    async def member_role(self, farm_id: UUID, user: User) -> str:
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
        # A veterinary verdict (settling an alert, reinforced watch) stays the vet's alone,
        # system administrators included. Recording a plain diagnosis is wider: see below.
        if await self.member_role(farm_id, user) != VETERINARIAN:
            raise PermissionDenied("Only a veterinarian of this farm can do this")

    async def _diagnosis_author(self, farm_id: UUID, user: User) -> bool:
        """True when a veterinarian writes it (verified), False for an owner's note."""
        role = await self.member_role(farm_id, user)
        if role == VETERINARIAN:
            return True
        if role in DIAGNOSIS_NOTE_ROLES:
            return False
        raise PermissionDenied("You cannot record diagnoses for this farm")

    async def get_animal(self, animal_id: UUID) -> Animal:
        animal = await self.session.get(Animal, animal_id)
        if animal is None:
            raise ResourceNotFound("Animal not found")
        return animal

    async def _alert(self, alert_id: UUID) -> Alert:
        alert = await self.session.get(Alert, alert_id)
        if alert is None:
            raise ResourceNotFound("Alert not found")
        return alert
