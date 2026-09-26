"""Health thresholds (animal > farm > default) and reinforced veterinary watch."""

from __future__ import annotations

from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time import farm_today
from app.services.threshold_service import effective_thresholds
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database

RUMINATION = "RUMINATION_WATCH_PCT"


def by_rule(rows: list[dict]) -> dict[str, dict]:
    return {row["rule"]: row for row in rows}


async def test_thresholds_resolve_animal_then_farm_then_default(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    owner = await make_user("FARM_OWNER", setting.home)
    farm_url = f"/farms/{setting.home.id}/thresholds"
    animal_url = f"/animals/{setting.animal.id}/thresholds"

    defaults = by_rule((await api.get(farm_url, headers=auth(owner))).json())
    assert defaults[RUMINATION]["value"] == 80 and defaults[RUMINATION]["farm_value"] is None
    assert defaults["OFFLINE_MINUTES"]["per_animal"] is False

    farm = await api.put(farm_url, json={"values": {RUMINATION: 85}}, headers=auth(vet))
    assert farm.status_code == 200, farm.text
    assert by_rule(farm.json())[RUMINATION]["value"] == 85

    animal = await api.put(animal_url, json={"values": {RUMINATION: 90}}, headers=auth(owner))
    assert animal.status_code == 200, animal.text
    row = by_rule(animal.json())[RUMINATION]
    assert (row["animal_value"], row["farm_value"], row["value"]) == (90, 85, 90)
    assert (await effective_thresholds(db, setting.home.id, setting.animal.id))[RUMINATION] == 90
    assert (await effective_thresholds(db, setting.home.id))[RUMINATION] == 85

    # « Revenir aux valeurs par défaut »: null removes the level.
    reset_animal = await api.put(animal_url, json={"values": {RUMINATION: None}}, headers=auth(vet))
    assert by_rule(reset_animal.json())[RUMINATION]["value"] == 85
    reset_farm = await api.put(farm_url, json={"values": {RUMINATION: None}}, headers=auth(vet))
    assert by_rule(reset_farm.json())[RUMINATION]["value"] == 80


async def test_invalid_thresholds_are_refused(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    farm_url = f"/farms/{setting.home.id}/thresholds"
    animal_url = f"/animals/{setting.animal.id}/thresholds"

    for values in (
        {RUMINATION: 20},  # below the allowed range
        {"UNKNOWN_RULE": 1},
        {"RUMINATION_ALERT_PCT": 85},  # alert must stay below watch (80)
    ):
        response = await api.put(farm_url, json={"values": values}, headers=auth(vet))
        assert response.status_code == 422, values
    farm_only = await api.put(
        animal_url, json={"values": {"OFFLINE_MINUTES": 60}}, headers=auth(vet)
    )
    assert farm_only.status_code == 422


async def test_who_may_set_thresholds(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    manager = await make_user("FARM_MANAGER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    body = {"values": {RUMINATION: 85}}

    assert (
        await api.put(f"/animals/{setting.animal.id}/thresholds", json=body, headers=auth(manager))
    ).status_code == 403
    assert (
        await api.get(f"/farms/{setting.home.id}/thresholds", headers=auth(worker))
    ).status_code == 200


async def test_reinforced_watch_lifecycle(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    breeder = await make_user("FARM_MANAGER", setting.home)
    admin = await make_user(superuser=True)
    url = f"/animals/{setting.animal.id}/watch"
    body = {"days": 10, "reason": "Suivi après mammite", "sensitivity_pct": 130}

    started = await api.post(url, json=body, headers=auth(vet))
    assert started.status_code == 201, started.text
    assert started.json()["days_left"] == 10
    assert started.json()["until"] == (farm_today() + timedelta(days=10)).isoformat()

    current = (await api.get(url, headers=auth(breeder))).json()
    assert current["sensitivity_pct"] == 130 and current["ear_tag"] == setting.animal.ear_tag

    # A new decision replaces the running watch.
    await api.post(url, json={**body, "days": 3}, headers=auth(vet))
    listed = (await api.get(f"/farms/{setting.home.id}/watches", headers=auth(breeder))).json()
    assert [(item["animal_id"], item["days_left"]) for item in listed] == [
        (str(setting.animal.id), 3)
    ]

    # Only a veterinarian decides it — administrators included.
    assert (await api.post(url, json=body, headers=auth(breeder))).status_code == 403
    assert (await api.post(url, json=body, headers=auth(admin))).status_code == 403
    assert (await api.post(url, json={**body, "days": 0}, headers=auth(vet))).status_code == 422

    assert (await api.delete(url, headers=auth(vet))).status_code == 204
    assert (await api.get(url, headers=auth(breeder))).json() is None
    assert (await api.delete(url, headers=auth(vet))).status_code == 404
