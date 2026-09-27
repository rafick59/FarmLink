"""The search at the top: each person finds only what their role lets them open."""

from __future__ import annotations

from httpx import AsyncClient

from app.core.time import farm_today
from app.services.search_service import matches, normalize
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


def test_matching_forgives_accents_capitals_and_arabic_vowels() -> None:
    assert normalize("Génisse ÉTÉ") == "genisse ete"
    assert matches(["merinos"], "Mérinos")
    assert matches([normalize("بقرة")], "بَقَرَة")
    assert matches(["luna", "001"], "LP-001", "Luna")
    assert not matches(["luna", "milo"], "LP-001", "Luna")


async def test_search_by_role(api: AsyncClient, setting: Setting, make_user: MakeUser) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    stranger = await make_user("FARM_OWNER", setting.other)
    animal = setting.animal
    task = await api.post(
        f"/farms/{setting.home.id}/tasks",
        json={
            "title": "Réparer la clôture du pâturage",
            "due_date": farm_today().isoformat(),
            "assigned_to": str(worker.id),
        },
        headers=auth(owner),
    )
    assert task.status_code == 201, task.text

    async def find(user, query: str) -> dict:
        response = await api.get("/search", params={"q": query}, headers=auth(user))
        assert response.status_code == 200, response.text
        return response.json()

    found = await find(owner, animal.ear_tag.lower())
    assert any(item["id"] == str(animal.id) for item in found["animals"])
    assert found["animals"][0]["link"].startswith("/animals/")

    assert [item["title"] for item in (await find(worker, "CLOTURE"))["tasks"]] == [
        "Réparer la clôture du pâturage"
    ]
    assert (await find(vet, "cloture"))["tasks"] == []  # no tasks for the veterinarian
    assert (await find(vet, worker.full_name))["people"] == []  # nor the team list
    assert any(
        item["id"] == str(worker.id) for item in (await find(owner, worker.full_name))["people"]
    )
    assert (await find(vet, setting.home.name))["farms"] == []

    other = await find(stranger, animal.ear_tag)
    assert all(item["id"] != str(animal.id) for item in other["animals"])
    assert (await find(stranger, "cloture"))["tasks"] == []
    assert await find(owner, "x") == {
        "animals": [],
        "tasks": [],
        "documents": [],
        "people": [],
        "farms": [],
    }
