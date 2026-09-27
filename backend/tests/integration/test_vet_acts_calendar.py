"""A veterinarian's acts: their documents, the calendar of the owner and manager, the notices."""

from __future__ import annotations

import io
from collections.abc import Iterator
from pathlib import Path

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.time import farm_today
from app.models.animal import Animal
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


@pytest.fixture(autouse=True)
def media_folder(tmp_path: Path) -> Iterator[Path]:
    settings = get_settings()
    previous = settings.MEDIA_ROOT
    settings.MEDIA_ROOT = str(tmp_path)
    yield tmp_path
    settings.MEDIA_ROOT = previous


def photo() -> bytes:
    image = io.BytesIO()
    Image.new("RGB", (60, 40), "white").save(image, "JPEG")
    return image.getvalue()


async def attach(api: AsyncClient, animal_id, headers, **link: str):
    return await api.post(
        f"/animals/{animal_id}/documents",
        data={"doc_type": "PHOTO", "title": "Étiquette du vaccin", **link},
        files={"file": ("etiquette.jpg", photo(), "image/jpeg")},
        headers=headers,
    )


async def test_owner_and_manager_see_the_vet_acts_with_their_documents(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    today = farm_today().isoformat()
    animal = f"/animals/{setting.animal.id}"

    vaccine = await api.post(
        f"{animal}/vaccinations",
        json={
            "administered_on": today,
            "vaccine": "Bovilis BVD",
            "disease": "BVD",
            "dose": "2 ml",
            "batch_number": "L-2291",
            "notes": "Bonne tolérance",
        },
        headers=auth(vet),
    )
    assert vaccine.status_code == 201, vaccine.text
    deworming = await api.post(
        f"{animal}/dewormings",
        json={"administered_on": today, "product": "Ivomec", "dose": "10 ml"},
        headers=auth(vet),
    )
    assert deworming.status_code == 201, deworming.text
    label = await attach(api, setting.animal.id, auth(vet), vaccination_id=vaccine.json()["id"])
    assert label.status_code == 201, label.text
    assert label.json()["vaccination_id"] == vaccine.json()["id"]
    second = await attach(api, setting.animal.id, auth(vet), deworming_id=deworming.json()["id"])
    assert second.status_code == 201, second.text

    for person in (owner, manager):
        response = await api.get(
            f"/farms/{setting.home.id}/calendar",
            params={"start": today, "end": today},
            headers=auth(person),
        )
        assert response.status_code == 200, response.text
        items = response.json()["items"]
        shot = next(item for item in items if item["type"] == "VACCINATION")
        assert shot["actor_role"] == "VETERINARIAN"
        assert (
            shot["data"]["batch_number"] == "L-2291" and shot["data"]["notes"] == "Bonne tolérance"
        )
        assert [document["id"] for document in shot["documents"]] == [label.json()["id"]]
        assert shot["documents"][0]["has_thumbnail"] is True
        worm = next(item for item in items if item["type"] == "DEWORMING")
        assert worm["data"]["dose"] == "10 ml" and len(worm["documents"]) == 1
        # An attached document is shown on its act, not a second time on its own.
        attached = {label.json()["id"], second.json()["id"]}
        assert not any(
            item["type"] == "DOCUMENT" and item["id"].split(":")[1] in attached for item in items
        )

        box = (await api.get("/me/notifications", headers=auth(person))).json()
        found = {item["kind"]: item for item in box["items"]}
        assert {"VET_VACCINATION", "VET_DEWORMING"} <= set(found)
        assert found["VET_VACCINATION"]["data"]["vaccine"] == "Bovilis BVD"
        assert found["VET_VACCINATION"]["link"] == f"/calendar?day={today}"


async def test_a_document_is_attached_only_to_an_act_of_the_same_animal(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    vaccine = await api.post(
        f"/animals/{setting.animal.id}/vaccinations",
        json={"administered_on": farm_today().isoformat(), "vaccine": "Bovilis BVD"},
        headers=auth(vet),
    )
    assert vaccine.status_code == 201
    other = Animal(
        farm_id=setting.home.id, ear_tag="TN-ACT-2", species="COW", sex="FEMALE", status="ACTIVE"
    )
    db.add(other)
    await db.flush()
    wrong = await attach(api, other.id, auth(vet), vaccination_id=vaccine.json()["id"])
    assert wrong.status_code in (409, 422), wrong.text


async def test_a_breeder_vaccination_notifies_nobody(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    response = await api.post(
        f"/animals/{setting.animal.id}/vaccinations",
        json={"administered_on": farm_today().isoformat(), "vaccine": "Bovilis BVD"},
        headers=auth(worker),
    )
    assert response.status_code == 201
    box = (await api.get("/me/notifications", headers=auth(owner))).json()
    assert box["items"] == []


async def test_the_animal_record_has_weights_authors_and_act_documents(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    animal = f"/animals/{setting.animal.id}"
    vaccine = await api.post(
        f"{animal}/vaccinations",
        json={"administered_on": farm_today().isoformat(), "vaccine": "Bovilis BVD"},
        headers=auth(vet),
    )
    label = await attach(api, setting.animal.id, auth(vet), vaccination_id=vaccine.json()["id"])
    assert label.status_code == 201
    weighed = await api.post(
        "/weights",
        json={
            "animal_id": str(setting.animal.id),
            "weight_kg": 512.5,
            "measured_at": "2026-01-10T08:00:00Z",
        },
        headers=auth(owner),
    )
    assert weighed.status_code == 201, weighed.text

    record = await api.get(f"{animal}/medical-record", headers=auth(owner))
    assert record.status_code == 200
    items = record.json()
    shot = next(item for item in items if item["id"] == vaccine.json()["id"])
    assert shot["author_name"] == vet.full_name
    assert [document["id"] for document in shot["documents"]] == [label.json()["id"]]
    weight = next(item for item in items if item["type"] == "WEIGHT")
    assert weight["data"]["weight_kg"] == 512.5 and weight["author_name"] == owner.full_name
