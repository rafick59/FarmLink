"""Health registers: vaccinations, dewormings, screenings, clinical exams, mastitis, lameness."""

from __future__ import annotations

from datetime import timedelta

import pytest
from httpx import AsyncClient

from app.core.time import farm_today
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database

TODAY = farm_today()
VALID = {
    "vaccinations": {
        "administered_on": TODAY.isoformat(),
        "vaccine": "Bovilis BVD",
        "disease": "BVD",
        "booster_due_on": (TODAY + timedelta(days=180)).isoformat(),
    },
    "dewormings": {"administered_on": TODAY.isoformat(), "product": "Ivomec", "dose": "10 ml"},
    "screenings": {"tested_on": TODAY.isoformat(), "disease": "Tuberculose", "result": "NEGATIVE"},
    "clinical-exams": {"temperature_c": 39.6, "heart_rate_bpm": 72, "body_condition_score": 3.25},
    "mastitis": {"detected_on": TODAY.isoformat(), "quarter": "FL", "cmt_score": "2"},
    "lameness": {"observed_on": TODAY.isoformat(), "limb": "HR", "score": 3, "trimmed": True},
}
INVALID = {
    "vaccinations": {**VALID["vaccinations"], "booster_due_on": TODAY.isoformat()},
    "dewormings": {
        **VALID["dewormings"],
        "administered_on": (TODAY + timedelta(days=1)).isoformat(),
    },
    "screenings": {**VALID["screenings"], "result": "MAYBE"},
    "clinical-exams": {"notes": "no measure"},
    "mastitis": {**VALID["mastitis"], "quarter": "XX"},
    "lameness": {**VALID["lameness"], "score": 7},
}


@pytest.mark.parametrize("register", list(VALID))
async def test_register_records_its_author_and_rejects_bad_input(
    api: AsyncClient, setting: Setting, make_user: MakeUser, register: str
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    url = f"/animals/{setting.animal.id}/{register}"

    by_vet = await api.post(url, json=VALID[register], headers=auth(vet))
    assert by_vet.status_code == 201, by_vet.text
    assert by_vet.json()["recorded_role"] == "VETERINARIAN"
    by_worker = await api.post(url, json=VALID[register], headers=auth(worker))
    assert by_worker.status_code == 201, by_worker.text
    assert by_worker.json()["recorded_role"] == "FARM_WORKER"

    listed = await api.get(url, headers=auth(worker))
    assert listed.status_code == 200 and len(listed.json()) == 2

    assert (await api.post(url, json=INVALID[register], headers=auth(vet))).status_code == 422


@pytest.mark.parametrize("register", list(VALID))
async def test_register_entries_can_be_corrected(
    api: AsyncClient, setting: Setting, make_user: MakeUser, register: str
) -> None:
    """Everyone but a read-only member corrects an entry; a vet's entry stays the vet's."""
    vet = await make_user("VETERINARIAN", setting.home)
    owner = await make_user("FARM_OWNER", setting.home)
    reader = await make_user("READ_ONLY", setting.home)
    url = f"/animals/{setting.animal.id}/{register}"

    own = (await api.post(url, json=VALID[register], headers=auth(owner))).json()
    corrected = await api.put(
        f"{url}/{own['id']}", json={**VALID[register], "notes": "Corrigé"}, headers=auth(owner)
    )
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["notes"] == "Corrigé"
    assert corrected.json()["id"] == own["id"]

    # The register's own rules are checked again on a correction.
    assert (
        await api.put(f"{url}/{own['id']}", json=INVALID[register], headers=auth(owner))
    ).status_code == 422
    assert (
        await api.put(f"{url}/{own['id']}", json=VALID[register], headers=auth(reader))
    ).status_code == 403

    signed = (await api.post(url, json=VALID[register], headers=auth(vet))).json()
    assert (
        await api.put(f"{url}/{signed['id']}", json=VALID[register], headers=auth(owner))
    ).status_code == 403
    assert (
        await api.put(f"{url}/{signed['id']}", json=VALID[register], headers=auth(vet))
    ).status_code == 200


@pytest.mark.parametrize("register", list(VALID))
async def test_register_is_private_and_read_only_members_cannot_write(
    api: AsyncClient, setting: Setting, make_user: MakeUser, register: str
) -> None:
    reader = await make_user("READ_ONLY", setting.home)
    outsider = await make_user("VETERINARIAN", setting.other)
    url = f"/animals/{setting.animal.id}/{register}"

    assert (await api.post(url, json=VALID[register], headers=auth(reader))).status_code == 403
    assert (await api.get(url, headers=auth(reader))).status_code == 200
    assert (await api.get(url, headers=auth(outsider))).status_code == 403
    assert (await api.post(url, json=VALID[register], headers=auth(outsider))).status_code == 403
