"""The farm calendar: what each person did, day by day, and what is planned.

Done: every signed and dated record (care, registers, reproduction, movements,
documents, visits, alerts…) plus the modification journal.
To do: planned visits, end of milk / meat withdrawal, vaccine boosters, next
dewormings, expected calvings, end of reinforced watch.

What an account sees depends on its role on the farm (checked here, server side):
owner, manager and administrator see everything; a veterinarian sees the health
activity of everyone and the planned things; a worker (or read-only member) sees
their own actions and the planned things.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import SpatialRuleViolation
from app.core.permissions import FARM_MANAGER, FARM_OWNER, SYSTEM_ADMIN, VETERINARIAN
from app.core.time import FARM_TIMEZONE, farm_today
from app.models.animal import Animal, AnimalOrigin, Movement
from app.models.audit_log import AuditLog
from app.models.business import Alert, MilkProduction, ReproductionEvent
from app.models.document import Document
from app.models.farm import UserFarmPermission
from app.models.health_records import (
    ClinicalExam,
    Deworming,
    LamenessRecord,
    MastitisRecord,
    Screening,
    Vaccination,
)
from app.models.task import FarmTask, TaskStatus
from app.models.user import User
from app.models.veterinary import AnimalWatch, Diagnosis, Treatment, VetVisit
from app.schemas.calendar import (
    CalendarDocument,
    CalendarItem,
    CalendarPerson,
    CalendarRead,
)
from app.services.reproduction_indicators import Event, compute
from app.services.veterinary_service import VeterinaryService

MAX_DAYS = 93  # about three months per request
FULL_VIEW = {SYSTEM_ADMIN, FARM_OWNER, FARM_MANAGER}
# The veterinarian's part of the activity.
HEALTH_TYPES = {
    "DIAGNOSIS",
    "TREATMENT",
    "VACCINATION",
    "DEWORMING",
    "SCREENING",
    "CLINICAL_EXAM",
    "MASTITIS",
    "LAMENESS",
    "REPRODUCTION",
    "VISIT",
    "WATCH",
    "DOCUMENT",
}
HEALTH_AUDIT_PREFIXES = ("treatment.", "watch.", "thresholds.", "document.")
TASK_TYPES = {"TASK_DUE", "TASK_DONE"}
# The document column that ties a file to each kind of act.
ACT_DOCUMENT_LINKS = {
    "DIAGNOSIS": "diagnosis_id",
    "TREATMENT": "treatment_id",
    "VISIT": "visit_id",
    "VACCINATION": "vaccination_id",
    "DEWORMING": "deworming_id",
    "SCREENING": "screening_id",
}
REGISTERS = (
    (
        "VACCINATION",
        Vaccination,
        "administered_on",
        ("vaccine", "disease", "dose", "batch_number", "booster_due_on", "notes"),
    ),
    ("DEWORMING", Deworming, "administered_on", ("product", "dose", "next_due_on", "notes")),
    (
        "SCREENING",
        Screening,
        "tested_on",
        ("disease", "result", "sample_type", "laboratory", "notes"),
    ),
    ("CLINICAL_EXAM", ClinicalExam, "examined_at", ("temperature_c",)),
    ("MASTITIS", MastitisRecord, "detected_on", ("quarter", "cmt_score")),
    ("LAMENESS", LamenessRecord, "observed_on", ("limb", "score")),
)


def _zone() -> ZoneInfo:
    return ZoneInfo(FARM_TIMEZONE)


def _day(moment: datetime) -> date:
    return moment.astimezone(_zone()).date()


class CalendarService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    async def calendar(
        self,
        farm_id: UUID,
        user: User,
        start: date,
        end: date,
        *,
        actor_id: UUID | None = None,
        role: str | None = None,
        types: set[str] | None = None,
        kind: str | None = None,
    ) -> CalendarRead:
        if end < start or (end - start).days > MAX_DAYS:
            raise SpatialRuleViolation(f"Ask for {MAX_DAYS} days at most, end after start")
        viewer_role = await self.members.member_role(farm_id, user)
        scope = (
            "all"
            if viewer_role in FULL_VIEW
            else "health"
            if viewer_role == VETERINARIAN
            else "own"
        )
        self.farm_id = farm_id
        self.start, self.end = start, end
        self.low = datetime.combine(start, time.min, _zone())
        self.high = datetime.combine(end + timedelta(days=1), time.min, _zone())
        self.people = await self._people()
        self.animals = await self._animals()

        items: list[CalendarItem] = []
        if kind in (None, "done"):
            items += await self._done()
        if kind in (None, "todo"):
            items += await self._todo()

        # Tasks follow their own rules: only the tasks this account may see.
        visible_tasks = await self._visible_task_ids(user, viewer_role)
        items = [
            item
            for item in items
            if item.type not in TASK_TYPES or item.data.get("task_id") in visible_tasks
        ]
        # Visibility first (server side), then the filters asked for.
        if scope == "health":
            items = [item for item in items if item.kind == "todo" or self._is_health(item)]
        elif scope == "own":
            items = [item for item in items if item.kind == "todo" or item.actor_id == user.id]
        if actor_id is not None:
            items = [item for item in items if item.actor_id == actor_id]
        if role:
            items = [item for item in items if item.actor_role == role]
        if types:
            items = [item for item in items if item.type in types]

        items = await self._attach_documents(items)
        items.sort(
            key=lambda item: (item.day, item.at or datetime.combine(item.day, time.max, _zone()))
        )
        people = [
            CalendarPerson(id=person_id, name=name, role=person_role)
            for person_id, (name, person_role) in sorted(self.people.items(), key=lambda p: p[1][0])
            if scope != "own" or person_id == user.id
        ]
        return CalendarRead(start=start, end=end, scope=scope, people=people, items=items)

    async def _visible_task_ids(self, user: User, role: str) -> set[str]:
        from app.services.task_service import TASK_ROLES, TaskService

        if role not in TASK_ROLES:
            return set()
        condition = await TaskService(self.session)._visible(self.farm_id, user, role)
        rows = await self.session.scalars(select(FarmTask.id).where(condition))
        return {str(task_id) for task_id in rows}

    # --- reference data -------------------------------------------------------------------

    async def _people(self) -> dict[UUID, tuple[str, str | None]]:
        rows = await self.session.execute(
            select(User.id, User.full_name, UserFarmPermission.role_name)
            .join(UserFarmPermission, UserFarmPermission.user_id == User.id)
            .where(UserFarmPermission.farm_id == self.farm_id)
        )
        return {user_id: (name, role_name) for user_id, name, role_name in rows}

    async def _animals(self) -> dict[UUID, Animal]:
        rows = await self.session.scalars(select(Animal).where(Animal.farm_id == self.farm_id))
        return {animal.id: animal for animal in rows}

    async def _person(self, user_id: UUID | None) -> tuple[str | None, str | None]:
        if user_id is None:
            return None, None
        if user_id not in self.people:
            user = await self.session.get(User, user_id)
            role = SYSTEM_ADMIN if user is not None and user.is_superuser else None
            self.people[user_id] = (user.full_name if user else "?", role)
        return self.people[user_id]

    async def _item(
        self,
        kind: str,
        item_type: str,
        record_id: Any,
        when: date | datetime,
        actor_id: UUID | None,
        animal_id: UUID | None,
        data: dict[str, Any] | None = None,
    ) -> CalendarItem:
        name, actor_role = await self._person(actor_id)
        animal = self.animals.get(animal_id) if animal_id else None
        day = _day(when) if isinstance(when, datetime) else when
        return CalendarItem(
            id=f"{item_type.lower()}:{record_id}",
            kind=kind,  # type: ignore[arg-type]
            type=item_type,
            day=day,
            at=when if isinstance(when, datetime) else None,
            actor_id=actor_id,
            actor_name=name,
            actor_role=actor_role,
            animal_id=animal_id,
            animal_label=(animal.name or animal.ear_tag) if animal else None,
            overdue=kind == "todo" and day < farm_today(),
            data={key: _plain(value) for key, value in (data or {}).items()},
        )

    async def _attach_documents(self, items: list[CalendarItem]) -> list[CalendarItem]:
        """Each act shows its documents on its own line; they are not listed twice."""
        acts: dict[tuple[str, str], CalendarItem] = {}
        for item in items:
            column = ACT_DOCUMENT_LINKS.get(item.type)
            if column and item.kind == "done":
                acts[(column, item.id.split(":", 1)[1])] = item
        if not acts:
            return items
        filters = [
            getattr(Document, column).in_([UUID(key) for (name, key) in acts if name == column])
            for column in {name for (name, _) in acts}
        ]
        attached: set[str] = set()
        for document in await self.session.scalars(
            select(Document)
            .where(Document.farm_id == self.farm_id, Document.deleted_at.is_(None), or_(*filters))
            .order_by(Document.created_at)
        ):
            for column in ACT_DOCUMENT_LINKS.values():
                act = acts.get((column, str(getattr(document, column) or "")))
                if act is None:
                    continue
                act.documents.append(
                    CalendarDocument(
                        id=document.id,
                        number=document.number,
                        title=document.title,
                        doc_type=document.doc_type,
                        mime_type=document.mime_type,
                        has_thumbnail=document.thumbnail_path is not None,
                    )
                )
                attached.add(f"document:{document.id}")
        return [item for item in items if item.id not in attached]

    def _datetime_range(self, column):
        return (column >= self.low) & (column < self.high)

    def _date_range(self, column):
        return (column >= self.start) & (column <= self.end)

    @staticmethod
    def _is_health(item: CalendarItem) -> bool:
        if item.type == "AUDIT":
            return str(item.data.get("action", "")).startswith(HEALTH_AUDIT_PREFIXES)
        return item.type in HEALTH_TYPES

    # --- done -----------------------------------------------------------------------------

    async def _done(self) -> list[CalendarItem]:
        items: list[CalendarItem] = []
        farm = self.farm_id

        for row in await self.session.scalars(
            select(Diagnosis).where(
                Diagnosis.farm_id == farm, self._datetime_range(Diagnosis.diagnosed_at)
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "DIAGNOSIS",
                    row.id,
                    row.diagnosed_at,
                    row.vet_id,
                    row.animal_id,
                    {
                        "diagnosis": row.diagnosis,
                        "other_label": row.other_label,
                        "severity": row.severity,
                        "notes": row.notes,
                    },
                )
            )
        for row in await self.session.scalars(
            select(Treatment).where(
                Treatment.farm_id == farm, self._datetime_range(Treatment.created_at)
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "TREATMENT",
                    row.id,
                    row.created_at,
                    row.recorded_by,
                    row.animal_id,
                    {
                        "product": row.product,
                        "verified": row.verified_by_vet,
                        "route": row.route,
                        "dose": row.dose,
                        "start_date": row.start_date,
                        "end_date": row.end_date,
                        "milk_withdrawal_days": row.milk_withdrawal_days,
                        "meat_withdrawal_days": row.meat_withdrawal_days,
                        "milk_free_on": row.milk_free_on,
                        "notes": row.notes,
                    },
                )
            )
        for item_type, model, date_field, fields in REGISTERS:
            column = getattr(model, date_field)
            in_range = (
                self._datetime_range(column)
                if date_field == "examined_at"
                else self._date_range(column)
            )
            for row in await self.session.scalars(
                select(model).where(model.farm_id == farm, in_range)
            ):
                items.append(
                    await self._item(
                        "done",
                        item_type,
                        row.id,
                        getattr(row, date_field),
                        row.recorded_by,
                        row.animal_id,
                        {field: getattr(row, field) for field in fields},
                    )
                )
        for row in await self.session.scalars(
            select(ReproductionEvent)
            .join(Animal, Animal.id == ReproductionEvent.animal_id)
            .where(Animal.farm_id == farm, self._datetime_range(ReproductionEvent.occurred_at))
        ):
            items.append(
                await self._item(
                    "done",
                    "REPRODUCTION",
                    row.id,
                    row.occurred_at,
                    row.recorded_by,
                    row.animal_id,
                    {"event_type": row.event_type, "outcome": row.outcome},
                )
            )
        # Milk is weighed every day for many cows: one line per person and day.
        milk = await self.session.execute(
            select(
                func.date(func.timezone(FARM_TIMEZONE, MilkProduction.produced_at)).label("day"),
                MilkProduction.recorded_by,
                func.count(),
                func.sum(MilkProduction.quantity_litres),
            )
            .join(Animal, Animal.id == MilkProduction.animal_id)
            .where(Animal.farm_id == farm, self._datetime_range(MilkProduction.produced_at))
            .group_by("day", MilkProduction.recorded_by)
        )
        for day, recorded_by, count, litres in milk:
            items.append(
                await self._item(
                    "done",
                    "MILK",
                    f"{day}:{recorded_by}",
                    day,
                    recorded_by,
                    None,
                    {"count": count, "litres": round(float(litres or 0), 1)},
                )
            )
        for row in await self.session.scalars(
            select(Movement).where(Movement.farm_id == farm, self._date_range(Movement.occurred_on))
        ):
            items.append(
                await self._item(
                    "done",
                    "MOVEMENT",
                    row.id,
                    row.occurred_on,
                    row.recorded_by,
                    row.animal_id,
                    {"movement_type": row.movement_type, "cause": row.cause},
                )
            )
        for row in await self.session.scalars(
            select(Document).where(
                Document.farm_id == farm, self._datetime_range(Document.created_at)
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "DOCUMENT",
                    row.id,
                    row.created_at,
                    row.uploaded_by,
                    row.animal_id,
                    {
                        "title": row.title,
                        "doc_type": row.doc_type,
                        "number": row.number,
                        "source": row.source,
                        "deleted": row.deleted_at is not None,
                    },
                )
            )
        for row in await self.session.scalars(
            select(VetVisit).where(
                VetVisit.farm_id == farm,
                VetVisit.done_at.is_not(None),
                self._datetime_range(VetVisit.done_at),
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "VISIT",
                    row.id,
                    row.done_at,
                    row.vet_id,
                    None,
                    {
                        "reason": row.reason,
                        "notes": row.notes,
                        "animals": len(row.animals),
                        "animal_labels": [animal.name or animal.ear_tag for animal in row.animals],
                    },
                )
            )
        for row in await self.session.scalars(
            select(AnimalWatch).where(
                AnimalWatch.farm_id == farm, self._datetime_range(AnimalWatch.created_at)
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "WATCH",
                    row.id,
                    row.created_at,
                    row.vet_id,
                    row.animal_id,
                    {"until": row.until, "reason": row.reason},
                )
            )
        for row in await self.session.scalars(
            select(Alert).where(
                Alert.farm_id == farm,
                Alert.resolved_at.is_not(None),
                self._datetime_range(Alert.resolved_at),
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "ALERT_CLOSED",
                    row.id,
                    row.resolved_at,
                    row.resolved_by,
                    row.animal_id,
                    {"alert_type": row.alert_type, "status": row.status},
                )
            )
        for row in await self.session.scalars(
            select(Alert).where(
                Alert.farm_id == farm,
                Alert.feedback_at.is_not(None),
                self._datetime_range(Alert.feedback_at),
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "ALERT_FEEDBACK",
                    f"{row.id}:feedback",
                    row.feedback_at,
                    row.feedback_by,
                    row.animal_id,
                    {"alert_type": row.alert_type, "feedback": row.farmer_feedback},
                )
            )
        for row in await self.session.scalars(
            select(Animal).where(
                Animal.farm_id == farm,
                Animal.origin != AnimalOrigin.ANCESTOR.value,
                self._datetime_range(Animal.created_at),
            )
        ):
            item_type = "BIRTH" if row.origin == AnimalOrigin.BORN_ON_FARM.value else "ANIMAL_ADDED"
            items.append(
                await self._item(
                    "done",
                    item_type,
                    row.id,
                    row.created_at,
                    row.created_by,
                    row.id,
                    {"ear_tag": row.ear_tag},
                )
            )
        for row in await self.session.scalars(
            select(FarmTask).where(
                FarmTask.farm_id == farm,
                FarmTask.status == TaskStatus.DONE.value,
                self._datetime_range(FarmTask.completed_at),
            )
        ):
            items.append(
                await self._item(
                    "done",
                    "TASK_DONE",
                    row.id,
                    row.completed_at,
                    row.assigned_to,
                    _single(row),
                    {"task_id": str(row.id), "title": row.title, "comment": row.completion_comment},
                )
            )
        for row in await self.session.scalars(
            select(AuditLog).where(
                AuditLog.farm_id == farm,
                self._datetime_range(AuditLog.created_at),
                AuditLog.resource_type != "task",  # tasks have their own lines
            )
        ):
            metadata = dict(row.event_metadata or {})
            animal_id = _uuid(metadata.get("animal_id")) or (
                _uuid(row.resource_id) if row.resource_type == "animal" else None
            )
            items.append(
                await self._item(
                    "done",
                    "AUDIT",
                    row.id,
                    row.created_at,
                    row.actor_user_id,
                    animal_id,
                    {"action": row.action, **{k: v for k, v in metadata.items() if k != "role"}},
                )
            )
        return items

    # --- to do ----------------------------------------------------------------------------

    async def _todo(self) -> list[CalendarItem]:
        items: list[CalendarItem] = []
        farm = self.farm_id

        for row in await self.session.scalars(
            select(VetVisit).where(
                VetVisit.farm_id == farm,
                VetVisit.done_at.is_(None),
                self._datetime_range(VetVisit.planned_for),
            )
        ):
            animal_ids = [animal.id for animal in row.animals]
            items.append(
                await self._item(
                    "todo",
                    "VISIT_PLANNED",
                    row.id,
                    row.planned_for,
                    row.vet_id,
                    animal_ids[0] if len(animal_ids) == 1 else None,
                    {"reason": row.reason, "animals": len(animal_ids)},
                )
            )
        for row in await self.session.scalars(
            select(Treatment).where(
                Treatment.farm_id == farm,
                Treatment.milk_withdrawal_days > 0,
                self._date_range(Treatment.milk_free_on),
            )
        ):
            items.append(
                await self._item(
                    "todo",
                    "MILK_RELEASE",
                    row.id,
                    row.milk_free_on,
                    None,
                    row.animal_id,
                    {"product": row.product},
                )
            )
        for row in await self.session.scalars(
            select(Treatment).where(
                Treatment.farm_id == farm,
                Treatment.meat_withdrawal_days > 0,
                self._date_range(Treatment.meat_free_on),
            )
        ):
            items.append(
                await self._item(
                    "todo",
                    "MEAT_RELEASE",
                    row.id,
                    row.meat_free_on,
                    None,
                    row.animal_id,
                    {"product": row.product},
                )
            )
        for row in await self.session.scalars(
            select(Vaccination).where(
                Vaccination.farm_id == farm, self._date_range(Vaccination.booster_due_on)
            )
        ):
            items.append(
                await self._item(
                    "todo",
                    "VACCINE_BOOSTER",
                    row.id,
                    row.booster_due_on,
                    None,
                    row.animal_id,
                    {"vaccine": row.vaccine},
                )
            )
        for row in await self.session.scalars(
            select(Deworming).where(
                Deworming.farm_id == farm, self._date_range(Deworming.next_due_on)
            )
        ):
            items.append(
                await self._item(
                    "todo",
                    "DEWORMING_DUE",
                    row.id,
                    row.next_due_on,
                    None,
                    row.animal_id,
                    {"product": row.product},
                )
            )
        for row in await self.session.scalars(
            select(AnimalWatch).where(
                AnimalWatch.farm_id == farm,
                AnimalWatch.ended_at.is_(None),
                self._date_range(AnimalWatch.until),
            )
        ):
            items.append(
                await self._item(
                    "todo",
                    "WATCH_END",
                    row.id,
                    row.until,
                    row.vet_id,
                    row.animal_id,
                    {"reason": row.reason},
                )
            )
        for row in await self.session.scalars(
            select(FarmTask).where(
                FarmTask.farm_id == farm,
                FarmTask.status != TaskStatus.DONE.value,
                self._date_range(FarmTask.due_date),
            )
        ):
            items.append(
                await self._item(
                    "todo",
                    "TASK_DUE",
                    row.id,
                    row.due_date,
                    row.assigned_to,
                    _single(row),
                    {
                        "task_id": str(row.id),
                        "title": row.title,
                        "priority": row.priority,
                        "status": row.status,
                        "due_time": row.due_time.isoformat(timespec="minutes")
                        if row.due_time
                        else None,
                    },
                )
            )
        items += await self._expected_calvings()
        return items

    async def _expected_calvings(self) -> list[CalendarItem]:
        rows = await self.session.execute(
            select(
                ReproductionEvent.animal_id,
                ReproductionEvent.event_type,
                ReproductionEvent.occurred_at,
                ReproductionEvent.outcome,
            )
            .join(Animal, Animal.id == ReproductionEvent.animal_id)
            .where(Animal.farm_id == self.farm_id)
        )
        events: dict[UUID, list[Event]] = defaultdict(list)
        for animal_id, event_type, occurred_at, outcome in rows:
            events[animal_id].append(Event(event_type, _day(occurred_at), outcome))
        items = []
        for animal_id, animal_events in events.items():
            animal = self.animals.get(animal_id)
            if animal is None or animal.sex == "MALE":
                continue
            result = compute(animal_events, animal.species, farm_today())
            expected = result.expected_calving
            if expected is not None and self.start <= expected <= self.end:
                items.append(
                    await self._item(
                        "todo",
                        "CALVING_EXPECTED",
                        animal_id,
                        expected,
                        None,
                        animal_id,
                        {"conception": result.conception_date},
                    )
                )
        return items


def _plain(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    return value


def _uuid(value: Any) -> UUID | None:
    try:
        return UUID(str(value)) if value else None
    except ValueError:
        return None


def _single(task: FarmTask) -> UUID | None:
    """The task's animal, when it concerns exactly one."""
    return task.animals[0].id if len(task.animals) == 1 else None
