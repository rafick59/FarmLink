"""Reproduction events and indicators; milk records with somatic cell count."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient

from app.core.time import farm_today
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


def at(day_offset: int) -> str:
    """Noon, Tunis time, `day_offset` days from today."""
    day = farm_today() + timedelta(days=day_offset)
    return datetime(day.year, day.month, day.day, 11, tzinfo=timezone.utc).isoformat()


async def make_female(api: AsyncClient, setting: Setting, owner) -> str:
    animal_id = str(setting.animal.id)
    response = await api.patch(
        f"/animals/{animal_id}",
        json={"sex": "FEMALE", "birth_date": "2021-02-01"},
        headers=auth(owner),
    )
    assert response.status_code == 200, response.text
    return animal_id


async def test_reproduction_events_feed_the_indicators(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    animal_id = await make_female(api, setting, owner)
    url = f"/animals/{animal_id}/reproduction"

    for body in (
        {"event_type": "CALVING", "occurred_at": at(-200)},
        {"event_type": "HEAT", "occurred_at": at(-140)},
        {"event_type": "INSEMINATION", "occurred_at": at(-139), "sire_ref": "HOL-777"},
        {"event_type": "INSEMINATION", "occurred_at": at(-118), "sire_ref": "HOL-777"},
        {"event_type": "PREGNANCY_CHECK", "occurred_at": at(-80), "outcome": "POSITIVE"},
    ):
        response = await api.post(url, json=body, headers=auth(worker))
        assert response.status_code == 201, response.text

    history = (await api.get(url, headers=auth(worker))).json()
    assert [item["event_type"] for item in history][:2] == ["PREGNANCY_CHECK", "INSEMINATION"]

    indicators = (await api.get(f"{url}/indicators", headers=auth(worker))).json()
    assert indicators["pregnant"] is True
    assert indicators["days_open"] == 82  # calving → second insemination
    assert indicators["inseminations_per_conception"] == 2
    assert indicators["expected_calving"] is not None
    assert indicators["last_heat"] == (farm_today() - timedelta(days=140)).isoformat()


async def test_reproduction_input_is_checked(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    reader = await make_user("READ_ONLY", setting.home)
    outsider = await make_user("VETERINARIAN", setting.other)
    owner_headers = auth(owner)
    animal_id = await make_female(api, setting, owner)
    url = f"/animals/{animal_id}/reproduction"

    no_result = {"event_type": "PREGNANCY_CHECK", "occurred_at": at(0)}
    assert (await api.post(url, json=no_result, headers=owner_headers)).status_code == 422
    sire_on_heat = {"event_type": "HEAT", "occurred_at": at(0), "sire_ref": "X"}
    assert (await api.post(url, json=sire_on_heat, headers=owner_headers)).status_code == 422
    heat = {"event_type": "HEAT", "occurred_at": at(0)}
    assert (await api.post(url, json=heat, headers=auth(reader))).status_code == 403
    assert (await api.get(url, headers=auth(outsider))).status_code == 403

    male = await api.patch(f"/animals/{animal_id}", json={"sex": "MALE"}, headers=owner_headers)
    assert male.status_code == 200, male.text
    assert (await api.post(url, json=heat, headers=owner_headers)).status_code == 422


async def test_milk_records_keep_the_somatic_cell_count(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    animal_id = await make_female(api, setting, owner)
    url = f"/animals/{animal_id}/milk"
    body = {
        "produced_at": at(0),
        "quantity_litres": 14.5,
        "milking_session": "MORNING",
        "somatic_cell_count": 180,
    }

    created = await api.post(url, json=body, headers=auth(owner))

    assert created.status_code == 201, created.text
    assert created.json()["somatic_cell_count"] == 180
    listed = (await api.get(url, headers=auth(owner))).json()
    assert [(item["quantity_litres"], item["somatic_cell_count"]) for item in listed] == [
        (14.5, 180)
    ]
    bad = {**body, "somatic_cell_count": -1}
    assert (await api.post(url, json=bad, headers=auth(owner))).status_code == 422
