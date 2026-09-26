"""Tasks: who gives work to whom, who sees it, and how it goes from « to do » to « done »."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from httpx import AsyncClient

from app.core.time import farm_today
from app.services.task_service import next_due_date
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


def task(assignee, **extra) -> dict[str, object]:
    return {
        "title": "Nettoyer l'abreuvoir",
        "due_date": farm_today().isoformat(),
        "assigned_to": str(assignee.id),
        **extra,
    }


@pytest.fixture
async def team(setting: Setting, make_user: MakeUser) -> dict:
    return {
        "owner": await make_user("FARM_OWNER", setting.home),
        "manager": await make_user("FARM_MANAGER", setting.home),
        "manager2": await make_user("FARM_MANAGER", setting.home),
        "worker": await make_user("FARM_WORKER", setting.home),
        "worker2": await make_user("FARM_WORKER", setting.home),
        "vet": await make_user("VETERINARIAN", setting.home),
        "admin": await make_user(superuser=True),
    }


@pytest.mark.parametrize(
    ("giver", "receiver", "allowed"),
    [
        ("owner", "manager", True),
        ("owner", "worker", True),
        ("owner", "vet", False),
        ("manager", "worker", True),
        ("manager", "owner", False),
        ("manager", "manager2", False),
        ("worker", "worker2", False),
        ("vet", "worker", False),
        ("admin", "vet", True),
    ],
)
async def test_who_gives_work_to_whom(
    api: AsyncClient, setting: Setting, team: dict, giver: str, receiver: str, allowed: bool
) -> None:
    response = await api.post(
        f"/farms/{setting.home.id}/tasks", json=task(team[receiver]), headers=auth(team[giver])
    )
    assert (response.status_code == 201) is allowed, response.text
    if not allowed:
        assert response.status_code == 403


async def test_each_role_sees_its_part(api: AsyncClient, setting: Setting, team: dict) -> None:
    url = f"/farms/{setting.home.id}/tasks"
    await api.post(
        url, json=task(team["manager"], title="Pour le gérant"), headers=auth(team["owner"])
    )
    await api.post(
        url, json=task(team["worker"], title="Pour l'employé 1"), headers=auth(team["manager"])
    )
    await api.post(
        url, json=task(team["worker2"], title="Pour l'employé 2"), headers=auth(team["owner"])
    )

    def titles(response) -> set[str]:
        return {item["title"] for item in response.json()}

    assert titles(await api.get(url, headers=auth(team["owner"]))) == {
        "Pour le gérant",
        "Pour l'employé 1",
        "Pour l'employé 2",
    }
    # The manager sees his own tasks, the ones he gave and the workers'.
    assert titles(await api.get(url, headers=auth(team["manager"]))) == {
        "Pour le gérant",
        "Pour l'employé 1",
        "Pour l'employé 2",
    }
    assert titles(await api.get(url, params={"scope": "given"}, headers=auth(team["manager"]))) == {
        "Pour l'employé 1"
    }
    assert titles(await api.get(url, headers=auth(team["worker"]))) == {"Pour l'employé 1"}
    assert (await api.get(url, headers=auth(team["vet"]))).status_code == 403

    people = await api.get(f"{url}/assignable", headers=auth(team["manager"]))
    assert {person["role"] for person in people.json()} == {"FARM_WORKER"}


async def test_lifecycle_start_done_reopen(api: AsyncClient, setting: Setting, team: dict) -> None:
    created = await api.post(
        f"/farms/{setting.home.id}/tasks", json=task(team["worker"]), headers=auth(team["manager"])
    )
    url = f"/tasks/{created.json()['id']}"
    worker, manager = auth(team["worker"]), auth(team["manager"])

    assert (await api.post(f"{url}/start", headers=auth(team["worker2"]))).status_code == 403
    started = await api.post(f"{url}/start", headers=worker)
    assert started.json()["status"] == "IN_PROGRESS" and started.json()["started_at"]
    done = await api.post(f"{url}/done", json={"comment": "Fait, eau propre"}, headers=worker)
    assert done.status_code == 200
    assert (done.json()["status"], done.json()["completion_comment"]) == (
        "DONE",
        "Fait, eau propre",
    )
    assert (await api.post(f"{url}/done", json={}, headers=worker)).status_code == 422

    assert (await api.post(f"{url}/reopen", json={}, headers=worker)).status_code == 403
    reopened = await api.post(f"{url}/reopen", json={"comment": "Refaire"}, headers=manager)
    assert reopened.json()["status"] == "TODO" and reopened.json()["completed_at"] is None

    moved = (farm_today() + timedelta(days=2)).isoformat()
    assert (await api.patch(url, json={"due_date": moved}, headers=worker)).status_code == 403
    edited = await api.patch(url, json={"due_date": moved, "priority": "URGENT"}, headers=manager)
    assert (edited.json()["due_date"], edited.json()["priority"]) == (moved, "URGENT")
    assert (await api.delete(url, headers=manager)).status_code == 204
    assert (await api.get(url, headers=manager)).status_code == 404


async def test_repeated_task_comes_back_and_links_are_checked(
    api: AsyncClient, setting: Setting, team: dict
) -> None:
    url = f"/farms/{setting.home.id}/tasks"
    owner = auth(team["owner"])
    weekly = await api.post(
        url,
        json=task(team["worker"], recurrence="WEEKLY", animal_ids=[str(setting.animal.id)]),
        headers=owner,
    )
    assert weekly.status_code == 201 and [a["id"] for a in weekly.json()["animals"]] == [
        str(setting.animal.id)
    ]
    await api.post(f"/tasks/{weekly.json()['id']}/done", json={}, headers=auth(team["worker"]))
    open_tasks = (await api.get(url, params={"status": "TODO"}, headers=owner)).json()
    next_week = (farm_today() + timedelta(days=7)).isoformat()
    assert [(item["due_date"], item["recurrence"]) for item in open_tasks] == [
        (next_week, "WEEKLY")
    ]

    foreign = await api.post(
        url,
        json=task(team["worker"], animal_ids=["00000000-0000-0000-0000-000000000000"]),
        headers=owner,
    )
    assert foreign.status_code == 422
    await api.patch(
        f"/farms/{setting.home.id}/members/{team['worker2'].id}/status",
        json={"active": False},
        headers=owner,
    )
    inactive = await api.post(url, json=task(team["worker2"]), headers=owner)
    assert inactive.status_code == 422


def test_next_occurrence_dates() -> None:
    assert next_due_date(date(2026, 1, 31), "MONTHLY") == date(2026, 2, 28)
    assert next_due_date(date(2026, 12, 15), "MONTHLY") == date(2027, 1, 15)
    assert next_due_date(date(2026, 9, 27), "DAILY") == date(2026, 9, 28)
    assert next_due_date(date(2026, 9, 27), "NONE") is None
