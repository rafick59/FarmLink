"""Tasks: the owner gives work to the manager or a worker, the manager to a worker.

Who sees what: the owner and the system administrator see every task of the farm;
the manager sees the tasks he gave, his own and the workers'; a worker sees his own.
Veterinarians and read-only members have no tasks.
"""

from __future__ import annotations

import builtins
import calendar
from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import (
    FARM_MANAGER,
    FARM_OWNER,
    FARM_WORKER,
    SYSTEM_ADMIN,
    can_assign_task,
)
from app.core.time import farm_today
from app.models.animal import Animal
from app.models.document import Document
from app.models.farm import UserFarmPermission
from app.models.notification import Notification
from app.models.task import FarmTask, TaskRecurrence, TaskStatus
from app.models.user import User
from app.schemas.task import (
    AssignablePerson,
    TaskAnimal,
    TaskCreate,
    TaskDone,
    TaskRead,
    TaskReopen,
    TaskUpdate,
)
from app.services.audit import changes_between, record_action, snapshot
from app.services.notification_service import notify, publish
from app.services.veterinary_service import VeterinaryService

TASK_ROLES = {SYSTEM_ADMIN, FARM_OWNER, FARM_MANAGER, FARM_WORKER}
SUPERVISORS = {SYSTEM_ADMIN, FARM_OWNER}  # see, edit and reopen every task of the farm


def next_due_date(due: date, recurrence: str) -> date | None:
    """Due date of the next occurrence of a repeated task."""
    if recurrence == TaskRecurrence.DAILY.value:
        return due + timedelta(days=1)
    if recurrence == TaskRecurrence.WEEKLY.value:
        return due + timedelta(weeks=1)
    if recurrence == TaskRecurrence.MONTHLY.value:
        year, month = (due.year + 1, 1) if due.month == 12 else (due.year, due.month + 1)
        return date(year, month, min(due.day, calendar.monthrange(year, month)[1]))
    return None


class TaskService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    # --- reading ------------------------------------------------------------------------

    async def assignable(self, farm_id: UUID, user: User) -> list[AssignablePerson]:
        role = await self._task_role(farm_id, user)
        rows = await self.session.execute(
            select(User, UserFarmPermission.role_name)
            .join(UserFarmPermission, UserFarmPermission.user_id == User.id)
            .where(
                UserFarmPermission.farm_id == farm_id,
                UserFarmPermission.active.is_(True),
                User.is_active.is_(True),
                User.id != user.id,
            )
            .order_by(User.full_name)
        )
        return [
            AssignablePerson(
                id=member.id, name=member.full_name, role=member_role, phone=member.phone
            )
            for member, member_role in rows
            if role == SYSTEM_ADMIN or can_assign_task(role, member_role)
        ]

    async def list(
        self, farm_id: UUID, user: User, scope: str = "all", status: str | None = None
    ) -> list[TaskRead]:
        role = await self._task_role(farm_id, user)
        statement = select(FarmTask).where(FarmTask.farm_id == farm_id)
        if scope == "mine":
            statement = statement.where(FarmTask.assigned_to == user.id)
        elif scope == "given":
            statement = statement.where(FarmTask.assigned_by == user.id)
        statement = statement.where(await self._visible(farm_id, user, role))
        if status:
            statement = statement.where(FarmTask.status == status)
        statement = statement.order_by(FarmTask.due_date, FarmTask.due_time, FarmTask.created_at)
        return [await self.read(task) for task in await self.session.scalars(statement)]

    async def get(self, task_id: UUID, user: User) -> FarmTask:
        task = await self.session.get(FarmTask, task_id)
        if task is None:
            raise ResourceNotFound("Task not found")
        role = await self._task_role(task.farm_id, user)
        visible = await self.session.scalar(
            select(FarmTask.id).where(
                FarmTask.id == task.id, await self._visible(task.farm_id, user, role)
            )
        )
        if visible is None:
            raise PermissionDenied("This task is not yours")
        return task

    # --- changing -----------------------------------------------------------------------

    async def create(self, farm_id: UUID, data: TaskCreate, user: User) -> FarmTask:
        role = await self._task_role(farm_id, user)
        await self._check_assignee(farm_id, role, data.assigned_to)
        task = FarmTask(
            farm_id=farm_id,
            title=data.title.strip(),
            description=data.description,
            due_date=data.due_date,
            due_time=data.due_time,
            priority=data.priority,
            recurrence=data.recurrence,
            status=TaskStatus.TODO.value,
            assigned_to=data.assigned_to,
            assigned_by=user.id,
            animals=await self._farm_animals(farm_id, data.animal_ids),
        )
        self.session.add(task)
        await self.session.flush()
        await record_action(
            self.session,
            actor=user,
            farm_id=farm_id,
            action="task.created",
            resource_type="task",
            resource_id=task.id,
            details={"title": task.title, "assigned_to": task.assigned_to},
        )
        notes = await self._notify(task, [task.assigned_to], "TASK_ASSIGNED", user)
        await self.session.commit()
        await publish(notes)
        return task

    async def update(self, task_id: UUID, data: TaskUpdate, user: User) -> FarmTask:
        task = await self.get(task_id, user)
        role = await self._require_giver(task, user)
        changes = data.model_dump(exclude_unset=True)
        animal_ids = changes.pop("animal_ids", None)
        if changes.get("assigned_to") and changes["assigned_to"] != task.assigned_to:
            await self._check_assignee(task.farm_id, role, changes["assigned_to"])
        before = snapshot(task, changes.keys())
        reassigned = changes.get("assigned_to") not in (None, task.assigned_to)
        for field, value in changes.items():
            if value is not None or field in {"description", "due_time"}:
                setattr(task, field, value)
        if animal_ids is not None:
            task.animals = await self._farm_animals(task.farm_id, animal_ids)
        await record_action(
            self.session,
            actor=user,
            farm_id=task.farm_id,
            action="task.updated",
            resource_type="task",
            resource_id=task.id,
            changes=changes_between(before, changes),
            details={"title": task.title},
        )
        notes: builtins.list[Notification] = []
        if reassigned:
            notes = await self._notify(task, [task.assigned_to], "TASK_ASSIGNED", user)
        await self.session.commit()
        await publish(notes)
        return task

    async def start(self, task_id: UUID, user: User) -> FarmTask:
        task = await self.get(task_id, user)
        self._require_assignee(task, user)
        if task.status != TaskStatus.TODO.value:
            raise SpatialRuleViolation("Only a task still to do can be started")
        task.status = TaskStatus.IN_PROGRESS.value
        task.started_at = datetime.now(timezone.utc)
        await record_action(
            self.session,
            actor=user,
            farm_id=task.farm_id,
            action="task.started",
            resource_type="task",
            resource_id=task.id,
            details={"title": task.title},
        )
        await self.session.commit()
        return task

    async def done(
        self, task_id: UUID, data: TaskDone, user: User
    ) -> tuple[FarmTask, FarmTask | None]:
        """Mark done; a repeated task gets its next occurrence (returned second)."""
        task = await self.get(task_id, user)
        self._require_assignee(task, user)
        if task.status == TaskStatus.DONE.value:
            raise SpatialRuleViolation("This task is already done")
        if data.document_id is not None:
            document = await self.session.get(Document, data.document_id)
            if document is None or document.farm_id != task.farm_id or document.deleted_at:
                raise SpatialRuleViolation("The photo must be a document of this farm")
        task.status = TaskStatus.DONE.value
        task.completed_at = datetime.now(timezone.utc)
        task.completion_comment = data.comment
        task.completion_document_id = data.document_id
        following = None
        due = next_due_date(task.due_date, task.recurrence)
        if due is not None:
            following = FarmTask(
                farm_id=task.farm_id,
                title=task.title,
                description=task.description,
                due_date=max(due, farm_today()),  # never scheduled in the past
                due_time=task.due_time,
                priority=task.priority,
                recurrence=task.recurrence,
                status=TaskStatus.TODO.value,
                assigned_to=task.assigned_to,
                assigned_by=task.assigned_by,
                animals=list(task.animals),
            )
            self.session.add(following)
        await record_action(
            self.session,
            actor=user,
            farm_id=task.farm_id,
            action="task.done",
            resource_type="task",
            resource_id=task.id,
            details={"title": task.title, "comment": data.comment},
        )
        notes = await self._notify(
            task, [task.assigned_by], "TASK_DONE", user, comment=data.comment
        )
        await self.session.commit()
        await publish(notes)
        return task, following

    async def reopen(self, task_id: UUID, data: TaskReopen, user: User) -> FarmTask:
        task = await self.get(task_id, user)
        await self._require_giver(task, user)
        if task.status == TaskStatus.TODO.value:
            raise SpatialRuleViolation("This task is still to do")
        task.status = TaskStatus.TODO.value
        task.started_at = None
        task.completed_at = None
        await record_action(
            self.session,
            actor=user,
            farm_id=task.farm_id,
            action="task.reopened",
            resource_type="task",
            resource_id=task.id,
            details={"title": task.title, "comment": data.comment},
        )
        notes = await self._notify(
            task, [task.assigned_to], "TASK_REOPENED", user, comment=data.comment
        )
        await self.session.commit()
        await publish(notes)
        return task

    async def delete(self, task_id: UUID, user: User) -> FarmTask:
        task = await self.get(task_id, user)
        await self._require_giver(task, user)
        await record_action(
            self.session,
            actor=user,
            farm_id=task.farm_id,
            action="task.deleted",
            resource_type="task",
            resource_id=task.id,
            details={"title": task.title},
        )
        await self.session.delete(task)
        await self.session.commit()
        return task

    # --- view ---------------------------------------------------------------------------

    async def read(self, task: FarmTask) -> TaskRead:
        names = {
            user_id: name
            for user_id, name in await self.session.execute(
                select(User.id, User.full_name).where(
                    User.id.in_([uid for uid in (task.assigned_to, task.assigned_by) if uid])
                )
            )
        }
        return TaskRead(
            id=task.id,
            farm_id=task.farm_id,
            title=task.title,
            description=task.description,
            due_date=task.due_date,
            due_time=task.due_time,
            priority=task.priority,
            status=task.status,
            recurrence=task.recurrence,
            overdue=task.status != TaskStatus.DONE.value and task.due_date < farm_today(),
            assigned_to=task.assigned_to,
            assigned_to_name=names.get(task.assigned_to) if task.assigned_to else None,
            assigned_by=task.assigned_by,
            assigned_by_name=names.get(task.assigned_by) if task.assigned_by else None,
            animals=[
                TaskAnimal(id=animal.id, label=animal.name or animal.ear_tag)
                for animal in sorted(task.animals, key=lambda animal: animal.ear_tag)
            ],
            started_at=task.started_at,
            completed_at=task.completed_at,
            completion_comment=task.completion_comment,
            completion_document_id=task.completion_document_id,
            created_at=task.created_at,
        )

    async def _notify(
        self,
        task: FarmTask,
        user_ids: Sequence[UUID | None],
        kind: str,
        actor: User | None,
        comment: str | None = None,
    ) -> builtins.list[Notification]:
        return await notify(
            self.session,
            farm_id=task.farm_id,
            user_ids=user_ids,
            kind=kind,
            data={
                "task_id": task.id,
                "title": task.title,
                "due_date": task.due_date,
                "due_time": task.due_time,
                "priority": task.priority,
                "by": actor.full_name if actor else None,
                "comment": comment,
            },
            link=f"/tasks?task={task.id}",
            exclude=actor.id if actor else None,
        )

    # --- rules --------------------------------------------------------------------------

    async def _task_role(self, farm_id: UUID, user: User) -> str:
        role = await self.members.member_role(farm_id, user)
        if role not in TASK_ROLES:
            raise PermissionDenied("Tasks are for the farm's owner, manager and workers")
        return role

    async def _visible(self, farm_id: UUID, user: User, role: str):
        if role in SUPERVISORS:
            return FarmTask.farm_id == farm_id
        if role == FARM_MANAGER:
            workers = select(UserFarmPermission.user_id).where(
                UserFarmPermission.farm_id == farm_id,
                UserFarmPermission.role_name == FARM_WORKER,
            )
            return or_(
                FarmTask.assigned_to == user.id,
                FarmTask.assigned_by == user.id,
                FarmTask.assigned_to.in_(workers),
            )
        return FarmTask.assigned_to == user.id

    async def _check_assignee(self, farm_id: UUID, role: str, assignee_id: UUID) -> None:
        member = await self.members.permissions.get_assignment(assignee_id, farm_id)
        if member is None or not member.active:
            raise SpatialRuleViolation("The task must go to an active member of this farm")
        if role != SYSTEM_ADMIN and not can_assign_task(role, member.role_name):
            raise PermissionDenied("You cannot give a task to this person")

    async def _require_giver(self, task: FarmTask, user: User) -> str:
        role = await self._task_role(task.farm_id, user)
        if role not in SUPERVISORS and task.assigned_by != user.id:
            raise PermissionDenied("Only who gave the task (or the owner) can change it")
        return role

    @staticmethod
    def _require_assignee(task: FarmTask, user: User) -> None:
        if task.assigned_to != user.id:
            raise PermissionDenied("Only the person the task was given to can do this")

    async def _farm_animals(
        self, farm_id: UUID, animal_ids: builtins.list[UUID]
    ) -> builtins.list[Animal]:
        if not animal_ids:
            return []
        wanted = set(animal_ids)
        animals = list(
            await self.session.scalars(
                select(Animal).where(Animal.id.in_(wanted), Animal.farm_id == farm_id)
            )
        )
        if len(animals) != len(wanted):
            raise SpatialRuleViolation("Every animal of a task must belong to this farm")
        return animals
