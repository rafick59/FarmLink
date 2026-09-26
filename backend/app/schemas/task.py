from __future__ import annotations

from datetime import date, datetime, time
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.task import TaskPriority, TaskRecurrence


class TaskCreate(BaseModel):
    model_config = {"use_enum_values": True}

    title: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    due_date: date
    due_time: time | None = None
    priority: TaskPriority = TaskPriority.NORMAL
    recurrence: TaskRecurrence = TaskRecurrence.NONE
    assigned_to: UUID
    animal_ids: list[UUID] = Field(default_factory=list, max_length=100)


class TaskUpdate(BaseModel):
    model_config = {"use_enum_values": True}

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    due_date: date | None = None
    due_time: time | None = None
    priority: TaskPriority | None = None
    recurrence: TaskRecurrence | None = None
    assigned_to: UUID | None = None
    animal_ids: list[UUID] | None = Field(default=None, max_length=100)


class TaskDone(BaseModel):
    comment: str | None = Field(default=None, max_length=4000)
    document_id: UUID | None = None  # a photo, uploaded as a farm document


class TaskReopen(BaseModel):
    comment: str | None = Field(default=None, max_length=4000)


class TaskAnimal(BaseModel):
    id: UUID
    label: str


class TaskRead(BaseModel):
    id: UUID
    farm_id: UUID
    title: str
    description: str | None
    due_date: date
    due_time: time | None
    priority: str
    status: str
    recurrence: str
    overdue: bool
    assigned_to: UUID | None
    assigned_to_name: str | None
    assigned_by: UUID | None
    assigned_by_name: str | None
    animals: list[TaskAnimal]
    started_at: datetime | None
    completed_at: datetime | None
    completion_comment: str | None
    completion_document_id: UUID | None
    created_at: datetime


class AssignablePerson(BaseModel):
    id: UUID
    name: str
    role: str
    phone: str | None
