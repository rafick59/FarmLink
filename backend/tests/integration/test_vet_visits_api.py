"""Veterinary visits: planning, animals concerned, closing a visit."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient

from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


def planned(days: int = 2, **extra: object) -> dict[str, object]:
    when = datetime.now(timezone.utc) + timedelta(days=days)
    return {"planned_for": when.isoformat(), "reason": "Contrôle mammites", **extra}


async def test_vet_plans_then_closes_a_visit(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    url = f"/farms/{setting.home.id}/vet-visits"

    created = await api.post(
        url, json=planned(animal_ids=[str(setting.animal.id)]), headers=auth(vet)
    )

    assert created.status_code == 201, created.text
    visit = created.json()
    assert visit["vet_id"] == str(vet.id) and visit["vet_name"] == vet.full_name
    assert [animal["ear_tag"] for animal in visit["animals"]] == [setting.animal.ear_tag]

    upcoming = (await api.get(url, params={"scope": "upcoming"}, headers=auth(vet))).json()
    assert [item["id"] for item in upcoming] == [visit["id"]]

    done = datetime.now(timezone.utc).isoformat()
    closed = await api.patch(
        f"{url}/{visit['id']}",
        json={"done_at": done, "notes": "RAS", "animal_ids": []},
        headers=auth(vet),
    )
    assert closed.status_code == 200, closed.text
    assert closed.json()["done_at"] is not None and closed.json()["animals"] == []
    assert (await api.get(url, params={"scope": "upcoming"}, headers=auth(vet))).json() == []
    past = (await api.get(url, params={"scope": "past"}, headers=auth(vet))).json()
    assert [item["notes"] for item in past] == ["RAS"]


async def test_owner_plans_a_visit_for_a_farm_veterinarian_only(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    outsider_vet = await make_user("VETERINARIAN", setting.other)
    url = f"/farms/{setting.home.id}/vet-visits"

    # Without a named veterinarian, the visit is simply requested.
    unassigned = await api.post(url, json=planned(), headers=auth(owner))
    assert unassigned.status_code == 201 and unassigned.json()["vet_id"] is None

    assigned = await api.post(url, json=planned(vet_id=str(vet.id)), headers=auth(owner))
    assert assigned.status_code == 201 and assigned.json()["vet_id"] == str(vet.id)

    wrong_vet = await api.post(url, json=planned(vet_id=str(outsider_vet.id)), headers=auth(owner))
    assert wrong_vet.status_code == 422
    other_farm_animal = await api.post(
        url, json=planned(animal_ids=["00000000-0000-0000-0000-000000000000"]), headers=auth(owner)
    )
    assert other_farm_animal.status_code == 422

    missing = await api.patch(
        f"{url}/00000000-0000-0000-0000-000000000000", json={"notes": "x"}, headers=auth(owner)
    )
    assert missing.status_code == 404
