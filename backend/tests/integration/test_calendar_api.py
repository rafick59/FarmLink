"""Farm calendar: who did what each day, what is planned, and who may see it."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient

from app.core.time import farm_today
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def fill_the_farm(api: AsyncClient, setting: Setting, owner, worker, vet) -> None:
    """A few days of real activity on the demo animal, by three people."""
    today = farm_today()
    animal = f"/animals/{setting.animal.id}"
    vet_h, worker_h, owner_h = auth(vet), auth(worker), auth(owner)
    calls = [
        (vet_h, f"{animal}/diagnoses", {"diagnosis": "MASTITIS", "severity": "MILD"}),
        (
            vet_h,
            f"{animal}/treatments",
            {
                "product": "Mastijet",
                "route": "INTRAMAMMARY",
                "dose": "1 injecteur",
                "start_date": today.isoformat(),
                "end_date": today.isoformat(),
                "milk_withdrawal_days": 3,
                "meat_withdrawal_days": 0,
            },
        ),
        (
            worker_h,
            f"{animal}/vaccinations",
            {
                "administered_on": today.isoformat(),
                "vaccine": "Bovilis BVD",
                "booster_due_on": (today + timedelta(days=20)).isoformat(),
            },
        ),
        (
            vet_h,
            f"/farms/{setting.home.id}/vet-visits",
            {
                "planned_for": (datetime.now(timezone.utc) + timedelta(days=5)).isoformat(),
                "reason": "Contrôle",
                "animal_ids": [str(setting.animal.id)],
            },
        ),
    ]
    for headers, url, body in calls:
        response = await api.post(url, json=body, headers=headers)
        assert response.status_code == 201, (url, response.text)
    renamed = await api.patch(animal, json={"name": "Zina"}, headers=owner_h)
    assert renamed.status_code == 200


def window() -> dict[str, str]:
    today = farm_today()
    return {
        "start": (today - timedelta(days=3)).isoformat(),
        "end": (today + timedelta(days=30)).isoformat(),
    }


async def test_owner_sees_everyone_done_and_todo(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    await fill_the_farm(api, setting, owner, worker, vet)
    url = f"/farms/{setting.home.id}/calendar"

    calendar = (await api.get(url, params=window(), headers=auth(owner))).json()

    assert calendar["scope"] == "all"
    done = {
        (item["type"], item["actor_role"]) for item in calendar["items"] if item["kind"] == "done"
    }
    assert {
        ("DIAGNOSIS", "VETERINARIAN"),
        ("TREATMENT", "VETERINARIAN"),
        ("VACCINATION", "FARM_WORKER"),
        ("AUDIT", "FARM_OWNER"),
    } <= done
    todo = {item["type"] for item in calendar["items"] if item["kind"] == "todo"}
    assert {"VISIT_PLANNED", "MILK_RELEASE", "VACCINE_BOOSTER"} <= todo
    assert "MEAT_RELEASE" not in todo  # no meat withdrawal for this treatment
    audit = next(item for item in calendar["items"] if item["type"] == "AUDIT")
    assert audit["data"]["action"] == "animal.updated" and audit["animal_label"] == "Zina"
    days = [item["day"] for item in calendar["items"]]
    assert days == sorted(days)
    assert {person["role"] for person in calendar["people"]} >= {
        "FARM_OWNER",
        "FARM_WORKER",
        "VETERINARIAN",
    }

    # Filters: one person, one role, one kind, some types.
    only_worker = (
        await api.get(url, params={**window(), "actor_id": str(worker.id)}, headers=auth(owner))
    ).json()
    assert {item["type"] for item in only_worker["items"]} == {"VACCINATION"}
    only_vet = (
        await api.get(
            url, params={**window(), "role": "VETERINARIAN", "kind": "done"}, headers=auth(owner)
        )
    ).json()
    assert {item["type"] for item in only_vet["items"]} >= {"DIAGNOSIS", "TREATMENT"}
    only_types = (
        await api.get(url, params={**window(), "types": ["VISIT_PLANNED"]}, headers=auth(owner))
    ).json()
    assert [item["type"] for item in only_types["items"]] == ["VISIT_PLANNED"]


async def test_veterinarian_sees_health_and_worker_sees_own(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    await fill_the_farm(api, setting, owner, worker, vet)
    url = f"/farms/{setting.home.id}/calendar"

    vet_view = (await api.get(url, params=window(), headers=auth(vet))).json()
    assert vet_view["scope"] == "health"
    vet_done = {item["type"] for item in vet_view["items"] if item["kind"] == "done"}
    assert {"DIAGNOSIS", "TREATMENT", "VACCINATION"} <= vet_done
    assert "AUDIT" not in vet_done  # renaming an animal is not a health act

    worker_view = (await api.get(url, params=window(), headers=auth(worker))).json()
    assert worker_view["scope"] == "own"
    assert {item["actor_id"] for item in worker_view["items"] if item["kind"] == "done"} == {
        str(worker.id)
    }
    assert any(item["kind"] == "todo" for item in worker_view["items"])
    assert [person["id"] for person in worker_view["people"]] == [str(worker.id)]


async def test_calendar_is_private_and_bounded(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    outsider = await make_user("FARM_OWNER", setting.other)
    owner = await make_user("FARM_OWNER", setting.home)
    url = f"/farms/{setting.home.id}/calendar"
    assert (await api.get(url, params=window(), headers=auth(outsider))).status_code == 403
    today = farm_today()
    too_long = {"start": today.isoformat(), "end": (today + timedelta(days=200)).isoformat()}
    assert (await api.get(url, params=too_long, headers=auth(owner))).status_code == 422
    backwards = {"start": today.isoformat(), "end": (today - timedelta(days=1)).isoformat()}
    assert (await api.get(url, params=backwards, headers=auth(owner))).status_code == 422


async def test_tasks_appear_to_those_who_may_see_them(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    other_worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    created = await api.post(
        f"/farms/{setting.home.id}/tasks",
        json={
            "title": "Nettoyer l'abreuvoir",
            "due_date": farm_today().isoformat(),
            "assigned_to": str(worker.id),
            "priority": "URGENT",
        },
        headers=auth(owner),
    )
    assert created.status_code == 201
    url = f"/farms/{setting.home.id}/calendar"

    def tasks(response, item_type):
        return [item for item in response.json()["items"] if item["type"] == item_type]

    due = tasks(await api.get(url, params=window(), headers=auth(worker)), "TASK_DUE")
    assert [(item["data"]["title"], item["actor_id"]) for item in due] == [
        ("Nettoyer l'abreuvoir", str(worker.id))
    ]
    assert due[0]["data"]["priority"] == "URGENT"
    assert tasks(await api.get(url, params=window(), headers=auth(other_worker)), "TASK_DUE") == []
    assert tasks(await api.get(url, params=window(), headers=auth(vet)), "TASK_DUE") == []

    await api.post(f"/tasks/{created.json()['id']}/done", json={}, headers=auth(worker))
    owner_view = await api.get(url, params=window(), headers=auth(owner))
    assert tasks(owner_view, "TASK_DUE") == []
    done = tasks(owner_view, "TASK_DONE")
    assert [item["actor_role"] for item in done] == ["FARM_WORKER"]
    # The task's own lines replace its journal entries.
    assert not [
        i
        for i in owner_view.json()["items"]
        if str(i["data"].get("action", "")).startswith("task.")
    ]
