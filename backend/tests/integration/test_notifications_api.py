"""Notifications: tasks and veterinary acts, the admin's switches, the morning reminder."""

from __future__ import annotations

import io
from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.time import farm_today
from app.services.reminder_worker import send_due_reminders
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


@pytest.fixture(autouse=True)
def media_folder(tmp_path: Path) -> Iterator[Path]:
    settings = get_settings()
    previous = settings.MEDIA_ROOT
    settings.MEDIA_ROOT = str(tmp_path)
    yield tmp_path
    settings.MEDIA_ROOT = previous


@pytest.fixture
async def team(setting: Setting, make_user: MakeUser) -> dict:
    return {
        "owner": await make_user("FARM_OWNER", setting.home),
        "manager": await make_user("FARM_MANAGER", setting.home),
        "worker": await make_user("FARM_WORKER", setting.home),
        "vet": await make_user("VETERINARIAN", setting.home),
    }


async def inbox(api: AsyncClient, user) -> dict:
    response = await api.get("/me/notifications", headers=auth(user))
    assert response.status_code == 200
    return response.json()


def kinds(box: dict) -> list[str]:
    return [item["kind"] for item in box["items"]]


async def give(api, setting, giver, receiver, title="Nettoyer l'abreuvoir") -> str:
    response = await api.post(
        f"/farms/{setting.home.id}/tasks",
        json={
            "title": title,
            "due_date": farm_today().isoformat(),
            "assigned_to": str(receiver.id),
        },
        headers=auth(giver),
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def test_task_notifications_follow_the_task(
    api: AsyncClient, setting: Setting, team: dict
) -> None:
    await give(api, setting, team["owner"], team["manager"], "Commander les aliments")
    box = await inbox(api, team["manager"])
    assert kinds(box) == ["TASK_ASSIGNED"] and box["unread_count"] == 1
    item = box["items"][0]
    assert item["data"]["title"] == "Commander les aliments" and item["link"].startswith("/tasks")
    assert kinds(await inbox(api, team["owner"])) == []  # never notified of one's own act

    read = await api.post(f"/me/notifications/{item['id']}/read", headers=auth(team["manager"]))
    assert read.status_code == 204
    assert (await inbox(api, team["manager"]))["unread_count"] == 0

    task_id = await give(api, setting, team["manager"], team["worker"])
    await api.post(
        f"/tasks/{task_id}/done", json={"comment": "Eau propre"}, headers=auth(team["worker"])
    )
    done = (await inbox(api, team["manager"]))["items"][0]
    assert (done["kind"], done["data"]["comment"]) == ("TASK_DONE", "Eau propre")
    await api.post(
        f"/tasks/{task_id}/reopen", json={"comment": "Refaire"}, headers=auth(team["manager"])
    )
    assert kinds(await inbox(api, team["worker"]))[0] == "TASK_REOPENED"

    await api.post("/me/notifications/read-all", headers=auth(team["worker"]))
    assert (await inbox(api, team["worker"]))["unread_count"] == 0


async def test_vet_acts_reach_owner_and_manager(
    api: AsyncClient, setting: Setting, team: dict
) -> None:
    vet = auth(team["vet"])
    animal = f"/animals/{setting.animal.id}"
    today = farm_today().isoformat()
    calls = [
        ("post", f"{animal}/diagnoses", {"json": {"diagnosis": "MASTITIS", "severity": "MILD"}}),
        (
            "post",
            f"{animal}/treatments",
            {
                "json": {
                    "product": "Mastijet",
                    "route": "INTRAMAMMARY",
                    "dose": "1",
                    "start_date": today,
                    "end_date": today,
                    "milk_withdrawal_days": 3,
                    "meat_withdrawal_days": 7,
                }
            },
        ),
        (
            "post",
            f"{animal}/screenings",
            {"json": {"tested_on": today, "disease": "Tuberculose", "result": "NEGATIVE"}},
        ),
    ]
    for method, url, kwargs in calls:
        response = await getattr(api, method)(url, headers=vet, **kwargs)
        assert response.status_code == 201, (url, response.text)
    image = io.BytesIO()
    Image.new("RGB", (40, 40), "white").save(image, "PNG")
    lab = await api.post(
        f"{animal}/documents",
        data={"doc_type": "LAB_RESULT", "title": "Analyse de lait"},
        files={"file": ("analyse.png", image.getvalue(), "image/png")},
        headers=vet,
    )
    assert lab.status_code == 201, lab.text
    visit = await api.post(
        f"/farms/{setting.home.id}/vet-visits",
        json={"planned_for": datetime.now(timezone.utc).isoformat(), "reason": "Contrôle"},
        headers=vet,
    )
    closed = await api.patch(
        f"/farms/{setting.home.id}/vet-visits/{visit.json()['id']}",
        json={"done_at": datetime.now(timezone.utc).isoformat()},
        headers=vet,
    )
    assert closed.status_code == 200

    expected = {
        "VET_DIAGNOSIS",
        "VET_TREATMENT",
        "VET_SCREENING",
        "VET_LAB_RESULT",
        "VET_VISIT_DONE",
    }
    for person in ("owner", "manager"):
        box = await inbox(api, team[person])
        assert set(kinds(box)) == expected, person
    diagnosis = next(
        i for i in (await inbox(api, team["owner"]))["items"] if i["kind"] == "VET_DIAGNOSIS"
    )
    assert diagnosis["data"]["by"] == team["vet"].full_name
    assert diagnosis["link"] == f"/animals/{setting.animal.id}"
    assert kinds(await inbox(api, team["worker"])) == []
    assert kinds(await inbox(api, team["vet"])) == []


async def test_only_the_admin_switches_notifications(
    api: AsyncClient, setting: Setting, team: dict, make_user: MakeUser
) -> None:
    farm = f"/farms/{setting.home.id}"
    owner = auth(team["owner"])
    for person in ("manager", "worker", "vet"):
        response = await api.put(
            f"{farm}/notification-settings", json={"enabled": False}, headers=auth(team[person])
        )
        assert response.status_code == 403, person

    # Whole farm off: nothing is created, until switched back on.
    assert (
        await api.put(f"{farm}/notification-settings", json={"enabled": False}, headers=owner)
    ).status_code == 204
    await give(api, setting, team["owner"], team["worker"])
    assert kinds(await inbox(api, team["worker"])) == []
    await api.put(f"{farm}/notification-settings", json={"enabled": True}, headers=owner)
    await give(api, setting, team["owner"], team["worker"])
    assert kinds(await inbox(api, team["worker"])) == ["TASK_ASSIGNED"]

    # One member off.
    member = f"{farm}/members/{team['worker'].id}/notifications"
    assert (await api.put(member, json={"enabled": False}, headers=owner)).status_code == 204
    settings = (await api.get(f"{farm}/notification-settings", headers=owner)).json()
    assert settings["enabled"] is True
    assert (
        next(m for m in settings["members"] if m["user_id"] == str(team["worker"].id))["enabled"]
        is False
    )
    await give(api, setting, team["manager"], team["worker"])
    assert len(kinds(await inbox(api, team["worker"]))) == 1
    admin = await make_user(superuser=True)
    assert (await api.put(member, json={"enabled": True}, headers=auth(admin))).status_code == 204


async def test_morning_reminder_is_sent_once(
    api: AsyncClient, db: AsyncSession, setting: Setting, team: dict
) -> None:
    await give(api, setting, team["owner"], team["worker"], "Tâche du jour")
    await api.post("/me/notifications/read-all", headers=auth(team["worker"]))

    assert await send_due_reminders(db, farm_today()) == 1
    assert await send_due_reminders(db, farm_today()) == 0
    reminder = (await inbox(api, team["worker"]))["items"][0]
    assert (reminder["kind"], reminder["data"]["title"]) == ("TASK_DUE_TODAY", "Tâche du jour")
