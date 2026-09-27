"""The search bar at the top of the app: animals, tasks, documents, people and farms.

Each person only finds what their role already lets them open. The farm is small
(hundreds of rows, not millions): candidates are read per farm and matched here,
with the same forgiving rules as the screens (no accents, no capitals, no Arabic
short vowels, words in any order).
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import (
    FARM_MANAGER,
    FARM_OWNER,
    SYSTEM_ADMIN,
    VETERINARIAN,
    is_system_administrator,
)
from app.models.animal import Animal, AnimalOrigin, Esp32Device
from app.models.document import Document
from app.models.farm import Farm, UserFarmPermission
from app.models.task import FarmTask
from app.models.user import User

PER_GROUP = 8
PEOPLE_VIEW = {SYSTEM_ADMIN, FARM_OWNER, FARM_MANAGER}
TASK_VIEW = {SYSTEM_ADMIN, FARM_OWNER, FARM_MANAGER, "FARM_WORKER"}
ARABIC = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ة": "ه", "ى": "ي"})


def normalize(value: Any) -> str:
    text = unicodedata.normalize("NFD", str(value or ""))
    text = "".join(char for char in text if not unicodedata.combining(char))
    return text.translate(ARABIC).casefold().strip()


def matches(words: list[str], *fields: Any) -> bool:
    haystack = " ".join(normalize(field) for field in fields)
    return all(word in haystack for word in words)


class SearchService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def search(self, user: User, query: str) -> dict[str, list[dict[str, Any]]]:
        words = [word for word in re.split(r"\s+", normalize(query)) if word]
        empty: dict[str, list[dict[str, Any]]] = {
            "animals": [],
            "tasks": [],
            "documents": [],
            "people": [],
            "farms": [],
        }
        if not words or sum(len(word) for word in words) < 2:
            return empty
        roles = await self._roles(user)
        if not roles:
            return empty
        return {
            "animals": await self._animals(roles, words),
            "tasks": await self._tasks(user, roles, words),
            "documents": await self._documents(roles, words),
            "people": await self._people(roles, words),
            "farms": await self._farms(roles, words),
        }

    async def _roles(self, user: User) -> dict[UUID, str]:
        """The farms this account may open, with its role on each."""
        if is_system_administrator(user):
            ids = await self.session.scalars(select(Farm.id))
            return {farm_id: SYSTEM_ADMIN for farm_id in ids}
        rows = await self.session.execute(
            select(UserFarmPermission.farm_id, UserFarmPermission.role_name).where(
                UserFarmPermission.user_id == user.id,
                UserFarmPermission.active.is_(True),
                UserFarmPermission.can_view.is_(True),
            )
        )
        return dict(rows.all())

    async def _animals(self, roles: dict[UUID, str], words: list[str]) -> list[dict[str, Any]]:
        rows = await self.session.execute(
            select(Animal, Esp32Device.device_identifier)
            .outerjoin(Esp32Device, Esp32Device.animal_id == Animal.id)
            .where(
                Animal.farm_id.in_(roles),
                Animal.origin != AnimalOrigin.ANCESTOR.value,
            )
            .order_by(Animal.ear_tag)
        )
        found = []
        for animal, collar in rows.all():
            if matches(words, animal.ear_tag, animal.name, animal.breed, animal.species, collar):
                found.append(
                    {
                        "id": str(animal.id),
                        "title": animal.name or animal.ear_tag,
                        "subtitle": " · ".join(
                            str(part) for part in (animal.ear_tag, animal.breed, collar) if part
                        ),
                        "status": animal.status,
                        "link": f"/animals/{animal.id}",
                    }
                )
        return found[:PER_GROUP]

    async def _tasks(
        self, user: User, roles: dict[UUID, str], words: list[str]
    ) -> list[dict[str, Any]]:
        from app.services.task_service import TaskService

        service = TaskService(self.session)
        found = []
        for farm_id, role in roles.items():
            if role not in TASK_VIEW:
                continue
            condition = await service._visible(farm_id, user, role)
            for task in await self.session.scalars(
                select(FarmTask).where(condition).order_by(FarmTask.due_date.desc())
            ):
                if matches(words, task.title, task.description, task.completion_comment):
                    found.append(
                        {
                            "id": str(task.id),
                            "title": task.title,
                            "subtitle": task.due_date.isoformat(),
                            "status": task.status,
                            "link": f"/tasks?task={task.id}",
                        }
                    )
        return found[:PER_GROUP]

    async def _documents(self, roles: dict[UUID, str], words: list[str]) -> list[dict[str, Any]]:
        rows = await self.session.execute(
            select(Document, Animal.name, Animal.ear_tag)
            .outerjoin(Animal, Animal.id == Document.animal_id)
            .where(Document.farm_id.in_(roles), Document.deleted_at.is_(None))
            .order_by(Document.created_at.desc())
        )
        found = []
        for document, name, ear_tag in rows.all():
            if matches(words, document.title, document.number, *document.tags, name, ear_tag):
                found.append(
                    {
                        "id": str(document.id),
                        "title": document.title,
                        "subtitle": " · ".join(
                            str(part) for part in (document.number, name or ear_tag) if part
                        ),
                        "status": document.doc_type,
                        # A document of no single animal (visit report…) is on its act's day.
                        "link": f"/animals/{document.animal_id}"
                        if document.animal_id
                        else f"/calendar?day={document.document_date.isoformat()}",
                    }
                )
        return found[:PER_GROUP]

    async def _people(self, roles: dict[UUID, str], words: list[str]) -> list[dict[str, Any]]:
        farms = [farm_id for farm_id, role in roles.items() if role in PEOPLE_VIEW]
        if not farms:
            return []
        rows = await self.session.execute(
            select(User, UserFarmPermission.role_name)
            .join(UserFarmPermission, UserFarmPermission.user_id == User.id)
            .where(UserFarmPermission.farm_id.in_(farms))
            .order_by(User.full_name)
        )
        found: dict[UUID, dict[str, Any]] = {}
        for person, role in rows.all():
            if person.id not in found and matches(
                words, person.full_name, person.email, person.phone
            ):
                found[person.id] = {
                    "id": str(person.id),
                    "title": person.full_name,
                    "subtitle": person.email,
                    "status": role,
                    "link": "/users",
                }
        return list(found.values())[:PER_GROUP]

    async def _farms(self, roles: dict[UUID, str], words: list[str]) -> list[dict[str, Any]]:
        if all(role == VETERINARIAN for role in roles.values()):
            return []  # a veterinarian works in the animals' pages, not the farm's
        found = []
        for farm in await self.session.scalars(
            select(Farm).where(Farm.id.in_(roles)).order_by(Farm.name)
        ):
            if matches(words, farm.name, farm.code, farm.city, farm.owner_name, farm.address):
                found.append(
                    {
                        "id": str(farm.id),
                        "title": farm.name,
                        "subtitle": " · ".join(str(p) for p in (farm.code, farm.city) if p),
                        "status": farm.status,
                        "link": f"/farms/{farm.id}",
                    }
                )
        return found[:PER_GROUP]
