"""Animal record fields (work number, off-farm sire, entry date) and herd movements."""

from __future__ import annotations

from datetime import date, timedelta

from httpx import AsyncClient

from app.core.time import farm_today
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


BIRTH = date(2022, 3, 1)


async def born_on(api: AsyncClient, setting: Setting, user) -> date:
    """Give the demo animal a known birth date (demo data may have none)."""
    response = await api.patch(
        f"/animals/{setting.animal.id}", json={"birth_date": BIRTH.isoformat()}, headers=auth(user)
    )
    assert response.status_code == 200, response.text
    return BIRTH


async def test_record_fields_are_saved_and_checked(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    # Failed changes roll the shared test session back: build the header once.
    owner_headers = auth(owner)
    farm_id, animal_id = str(setting.home.id), str(setting.animal.id)
    url = f"/animals/{setting.animal.id}"
    birth = await born_on(api, setting, owner)

    saved = await api.patch(
        url,
        json={
            "work_number": " 1042 ",
            "father_ref": "IA HOL Taureau 777",
            "entry_date": (birth + timedelta(days=30)).isoformat(),
        },
        headers=owner_headers,
    )
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert (body["work_number"], body["father_ref"]) == ("1042", "IA HOL Taureau 777")
    assert body["entry_date"] == (birth + timedelta(days=30)).isoformat()

    before_birth = (birth - timedelta(days=1)).isoformat()
    refused = await api.patch(url, json={"entry_date": before_birth}, headers=owner_headers)
    assert refused.status_code == 422
    future = (farm_today() + timedelta(days=1)).isoformat()
    assert (
        await api.patch(url, json={"entry_date": future}, headers=owner_headers)
    ).status_code == 422

    # The work number is unique within the farm.
    animals = (await api.get("/animals", headers=owner_headers)).json()
    other = next(
        item["id"] for item in animals if item["farm_id"] == farm_id and item["id"] != animal_id
    )
    duplicate = await api.patch(
        f"/animals/{other}", json={"work_number": "1042"}, headers=owner_headers
    )
    assert duplicate.status_code == 422


async def test_new_animal_enters_today_unless_told_otherwise(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    payload = {
        "farm_id": str(setting.home.id),
        "ear_tag": "TN-2026-0001",
        "work_number": "88",
        "species": "COW",
        "breed": "HOLSTEIN",
        "sex": "FEMALE",
        "birth_date": "2023-04-02",
        "weight": 410,
        "esp32": {
            "device_identifier": "collar-record-88",
            "serial_number": "SN-88",
            "device_model": "FarmLink collar",
            "firmware_version": "1.0.0",
        },
    }

    created = await api.post("/animals", json=payload, headers=auth(owner))

    assert created.status_code == 201, created.text
    assert created.json()["entry_date"] == farm_today().isoformat()
    assert created.json()["work_number"] == "88"


async def test_movements_update_the_herd_status(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    manager = await make_user("FARM_MANAGER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    url = f"/animals/{setting.animal.id}/movements"
    today = farm_today().isoformat()

    sold = await api.post(
        url,
        json={"movement_type": "SALE", "occurred_on": today, "counterparty": "Marché de Mateur"},
        headers=auth(manager),
    )
    assert sold.status_code == 201, sold.text
    animal = (await api.get(f"/animals/{setting.animal.id}", headers=auth(manager))).json()
    assert animal["status"] == "SOLD"

    # An animal that left cannot leave again, but may come back.
    again = await api.post(
        url, json={"movement_type": "CULL", "occurred_on": today}, headers=auth(manager)
    )
    assert again.status_code == 422
    back = await api.post(
        url, json={"movement_type": "ENTRY", "occurred_on": today}, headers=auth(manager)
    )
    assert back.status_code == 201
    animal = (await api.get(f"/animals/{setting.animal.id}", headers=auth(manager))).json()
    assert (animal["status"], animal["entry_date"]) == ("ACTIVE", today)
    already_in = await api.post(
        url, json={"movement_type": "ENTRY", "occurred_on": today}, headers=auth(manager)
    )
    assert already_in.status_code == 422

    # A death needs its cause.
    no_cause = await api.post(
        url, json={"movement_type": "DEATH", "occurred_on": today}, headers=auth(manager)
    )
    assert no_cause.status_code == 422
    died = await api.post(
        url,
        json={"movement_type": "DEATH", "occurred_on": today, "cause": "Météorisation"},
        headers=auth(manager),
    )
    assert died.status_code == 201
    animal = (await api.get(f"/animals/{setting.animal.id}", headers=auth(manager))).json()
    assert animal["status"] == "DECEASED"

    # Veterinarians read the history but do not record movements.
    history = await api.get(url, headers=auth(vet))
    assert history.status_code == 200
    assert {item["movement_type"] for item in history.json()} == {"SALE", "ENTRY", "DEATH"}
    refused = await api.post(
        url, json={"movement_type": "ENTRY", "occurred_on": today}, headers=auth(vet)
    )
    assert refused.status_code == 403


async def test_movement_dates_are_checked(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    url = f"/animals/{setting.animal.id}/movements"
    birth = await born_on(api, setting, owner)

    before_birth = (birth - timedelta(days=1)).isoformat()
    response = await api.post(
        url, json={"movement_type": "SALE", "occurred_on": before_birth}, headers=auth(owner)
    )
    assert response.status_code == 422
    future = (farm_today() + timedelta(days=2)).isoformat()
    response = await api.post(
        url, json={"movement_type": "SALE", "occurred_on": future}, headers=auth(owner)
    )
    assert response.status_code == 422
