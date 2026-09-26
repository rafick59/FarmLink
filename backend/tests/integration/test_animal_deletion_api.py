"""Deleting an animal only corrects a data-entry mistake; real animals leave by a movement."""

from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time import farm_today
from app.models.animal import Esp32Device
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


def new_animal(setting: Setting, ear_tag: str) -> dict[str, object]:
    return {
        "farm_id": str(setting.home.id),
        "ear_tag": ear_tag,
        "species": "COW",
        "breed": "HOLSTEIN",
        "sex": "FEMALE",
        "birth_date": "2023-04-02",
        "weight": 410,
        "esp32": {
            "device_identifier": f"collar-{ear_tag}",
            "serial_number": f"SN-{ear_tag}",
            "device_model": "FarmLink collar",
            "firmware_version": "1.0.0",
        },
    }


async def test_owner_deletes_a_mistaken_animal_and_frees_its_collar(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    headers = auth(owner)
    created = await api.post("/animals", json=new_animal(setting, "TN-ERR-1"), headers=headers)
    assert created.status_code == 201, created.text
    animal_id = created.json()["id"]

    # Only the owner (or the administrator) deletes.
    assert (await api.delete(f"/animals/{animal_id}", headers=auth(manager))).status_code == 403
    assert (await api.delete(f"/animals/{animal_id}", headers=headers)).status_code == 204
    assert (await api.get(f"/animals/{animal_id}", headers=headers)).status_code == 404

    collar = await db.scalar(
        select(Esp32Device).where(Esp32Device.device_identifier == "COLLAR-TN-ERR-1")
    )
    assert collar is not None and collar.animal_id is None and collar.is_active is False


async def test_an_animal_with_a_record_is_kept(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    headers = auth(owner)
    today = farm_today().isoformat()

    for ear_tag, record in (
        ("TN-REC-1", ("vaccinations", {"administered_on": today, "vaccine": "Bovilis"})),
        ("TN-REC-2", ("movements", {"movement_type": "SALE", "occurred_on": today})),
    ):
        created = await api.post("/animals", json=new_animal(setting, ear_tag), headers=headers)
        animal_id = created.json()["id"]
        path, body = record
        assert (
            await api.post(f"/animals/{animal_id}/{path}", json=body, headers=headers)
        ).status_code == 201
        refused = await api.delete(f"/animals/{animal_id}", headers=headers)
        assert refused.status_code == 409, path
        assert "exit" in refused.json()["detail"]
        assert (await api.get(f"/animals/{animal_id}", headers=headers)).status_code == 200


async def test_another_farm_cannot_delete(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    outsider = await make_user("FARM_OWNER", setting.other)
    response = await api.delete(f"/animals/{setting.animal.id}", headers=auth(outsider))
    assert response.status_code == 403
