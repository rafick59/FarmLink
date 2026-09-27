"""Veterinary diagnoses, their effect on alerts, and the breeder's feedback."""

from __future__ import annotations

from datetime import datetime, timezone

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.business import Alert
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database

MASTITIS = {"diagnosis": "MASTITIS", "severity": "MODERATE", "notes": "Quartier AG chaud"}


async def test_confirmed_diagnosis_confirms_the_alert(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)

    response = await api.post(
        f"/alerts/{setting.alert.id}/diagnosis", json=MASTITIS, headers=auth(vet)
    )

    assert response.status_code == 201, response.text
    diagnosis = response.json()
    assert diagnosis["alert_id"] == str(setting.alert.id)
    assert diagnosis["animal_id"] == str(setting.animal.id)
    assert diagnosis["vet_id"] == str(vet.id)
    await db.refresh(setting.alert)
    assert (setting.alert.vet_verdict, setting.alert.status) == ("CONFIRMED", "IN_PROGRESS")

    # One verdict per alert.
    again = await api.post(
        f"/alerts/{setting.alert.id}/diagnosis", json=MASTITIS, headers=auth(vet)
    )
    assert again.status_code == 409

    history = await api.get(f"/animals/{setting.animal.id}/diagnoses", headers=auth(vet))
    assert [item["diagnosis"] for item in history.json()] == ["MASTITIS"]

    alerts = await api.get("/alerts", headers=auth(vet))
    listed = next(item for item in alerts.json() if item["id"] == str(setting.alert.id))
    assert listed["vet_verdict"] == "CONFIRMED"


async def test_false_alarm_dismisses_the_alert(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)

    response = await api.post(
        f"/alerts/{setting.alert.id}/diagnosis",
        json={"diagnosis": "FALSE_ALARM", "severity": "MILD"},
        headers=auth(vet),
    )

    assert response.status_code == 201, response.text
    await db.refresh(setting.alert)
    assert (setting.alert.vet_verdict, setting.alert.status) == ("REJECTED", "DISMISSED")
    assert setting.alert.resolved_by == vet.id and setting.alert.resolved_at is not None


async def test_invalid_diagnoses_are_refused(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    url = f"/animals/{setting.animal.id}/diagnoses"

    # « Other » needs its name.
    other = await api.post(url, json={"diagnosis": "OTHER", "severity": "MILD"}, headers=auth(vet))
    assert other.status_code == 422
    named = await api.post(
        url,
        json={"diagnosis": "OTHER", "other_label": "Panaris", "severity": "MILD"},
        headers=auth(vet),
    )
    assert named.status_code == 201 and named.json()["other_label"] == "Panaris"

    # Unknown diagnosis code.
    unknown = await api.post(url, json={"diagnosis": "FLU", "severity": "MILD"}, headers=auth(vet))
    assert unknown.status_code == 422

    # An alert that is not about an animal cannot be diagnosed.
    farm_alert = Alert(
        farm_id=setting.home.id,
        alert_type="LOW_BATTERY",
        severity="WARNING",
        title="Batterie",
        occurred_at=datetime.now(timezone.utc),
    )
    db.add(farm_alert)
    await db.commit()
    response = await api.post(
        f"/alerts/{farm_alert.id}/diagnosis", json=MASTITIS, headers=auth(vet)
    )
    assert response.status_code == 422

    # Linking a diagnosis to another animal's alert.
    other_animal_alert = Alert(
        farm_id=setting.home.id,
        animal_id=setting.animal.id,
        alert_type="TEST",
        severity="WARNING",
        title="Autre",
        occurred_at=datetime.now(timezone.utc),
    )
    db.add(other_animal_alert)
    await db.commit()
    sibling = await api.get("/animals", headers=auth(vet))
    another = next(
        item["id"]
        for item in sibling.json()
        if item["farm_id"] == str(setting.home.id) and item["id"] != str(setting.animal.id)
    )
    mismatch = await api.post(
        f"/animals/{another}/diagnoses",
        json={**MASTITIS, "alert_id": str(other_animal_alert.id)},
        headers=auth(vet),
    )
    assert mismatch.status_code == 422


async def test_owner_and_administrator_record_unverified_diagnoses(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    """The owner and the administrator may diagnose, but only a vet's entry is verified."""
    owner = await make_user("FARM_OWNER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    url = f"/animals/{setting.animal.id}/diagnoses"

    noted = await api.post(url, json=MASTITIS, headers=auth(owner))
    assert noted.status_code == 201, noted.text
    assert noted.json()["verified_by_vet"] is False
    assert noted.json()["vet_id"] is None
    assert noted.json()["recorded_by"] == str(owner.id)

    signed = await api.post(url, json=MASTITIS, headers=auth(vet))
    assert signed.status_code == 201
    assert signed.json()["verified_by_vet"] is True
    assert signed.json()["vet_id"] == str(vet.id)

    # A worker still has no business writing a medical conclusion.
    worker = await make_user("FARM_WORKER", setting.home)
    assert (await api.post(url, json=MASTITIS, headers=auth(worker))).status_code == 403


async def test_a_verified_diagnosis_only_changes_under_a_veterinarian(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    url = f"/animals/{setting.animal.id}/diagnoses"

    own = (await api.post(url, json=MASTITIS, headers=auth(owner))).json()
    corrected = await api.put(
        f"{url}/{own['id']}",
        json={"diagnosis": "LAMENESS", "severity": "SEVERE", "notes": "Après réexamen"},
        headers=auth(owner),
    )
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["diagnosis"] == "LAMENESS"
    assert corrected.json()["severity"] == "SEVERE"

    signed = (await api.post(url, json=MASTITIS, headers=auth(vet))).json()
    refused = await api.put(f"{url}/{signed['id']}", json=MASTITIS, headers=auth(owner))
    assert refused.status_code == 403
    assert (
        await api.put(f"{url}/{signed['id']}", json=MASTITIS, headers=auth(vet))
    ).status_code == 200

    # « Other » keeps needing its name, on a correction too.
    unnamed = await api.put(
        f"{url}/{own['id']}", json={"diagnosis": "OTHER", "severity": "MILD"}, headers=auth(owner)
    )
    assert unnamed.status_code == 422


async def test_breeder_feedback_is_recorded_and_can_change(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    breeder = await make_user("FARM_MANAGER", setting.home)
    url = f"/alerts/{setting.alert.id}/feedback"

    first = await api.post(url, json={"feedback": "FALSE_ALARM"}, headers=auth(breeder))
    assert first.status_code == 200 and first.json()["farmer_feedback"] == "FALSE_ALARM"
    second = await api.post(url, json={"feedback": "TRUE_ALERT"}, headers=auth(breeder))
    assert second.json()["farmer_feedback"] == "TRUE_ALERT"

    await db.refresh(setting.alert)
    assert setting.alert.feedback_by == breeder.id and setting.alert.feedback_at is not None
    # Feedback never closes the alert: only the veterinarian's verdict does.
    assert setting.alert.status == "ACTIVE" and setting.alert.vet_verdict is None

    wrong = await api.post(url, json={"feedback": "MAYBE"}, headers=auth(breeder))
    assert wrong.status_code == 422
