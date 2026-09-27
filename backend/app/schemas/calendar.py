from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel


class CalendarDocument(BaseModel):
    """A document attached to an act (prescription, vaccine label, lab result…)."""

    id: UUID
    number: str
    title: str
    doc_type: str
    mime_type: str
    has_thumbnail: bool


class CalendarItem(BaseModel):
    """One action done on the farm, or one thing planned there."""

    id: str
    kind: Literal["done", "todo"]
    type: str  # DIAGNOSIS, TREATMENT, VACCINATION, …, AUDIT; VISIT_PLANNED, MILK_RELEASE, …
    day: date  # the farm's day (Africa/Tunis)
    at: datetime | None  # when the time of day is known
    actor_id: UUID | None
    actor_name: str | None
    actor_role: str | None
    animal_id: UUID | None
    animal_label: str | None
    overdue: bool = False  # a planned thing whose date has passed
    data: dict[str, Any] = {}
    documents: list[CalendarDocument] = []


class CalendarPerson(BaseModel):
    id: UUID
    name: str
    role: str | None


class CalendarRead(BaseModel):
    start: date
    end: date
    scope: Literal["all", "health", "own"]  # what this account is allowed to see
    people: list[CalendarPerson]
    items: list[CalendarItem]
