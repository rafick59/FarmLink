"""Treatments, withdrawal dates and the « milk / meat to keep out » list."""

from __future__ import annotations

from datetime import date, timedelta

from httpx import AsyncClient

from app.core.time import farm_today
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


def treatment(start: date, end: date, milk: int = 3, meat: int = 10) -> dict[str, object]:
    return {
        "product": "Mastijet Forte",
        "route": "INTRAMAMMARY",
        "dose": "1 injecteur / quartier",
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "milk_withdrawal_days": milk,
        "meat_withdrawal_days": meat,
    }


async def test_prescription_computes_release_dates_and_withdrawals(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    breeder = await make_user("FARM_MANAGER", setting.home)
    today = farm_today()

    response = await api.post(
        f"/animals/{setting.animal.id}/treatments",
        json=treatment(today - timedelta(days=1), today + timedelta(days=1)),
        headers=auth(vet),
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["verified_by_vet"] is True and body["vet_id"] == str(vet.id)
    assert body["milk_free_on"] == (today + timedelta(days=4)).isoformat()
    assert body["meat_free_on"] == (today + timedelta(days=11)).isoformat()

    url = f"/farms/{setting.home.id}/withdrawals"
    today_list = (await api.get(url, headers=auth(breeder))).json()
    assert [(item["ear_tag"], item["milk_withheld"]) for item in today_list] == [
        (setting.animal.ear_tag, True)
    ]
    # Milk released, meat still withheld.
    later = (today + timedelta(days=5)).isoformat()
    later_list = (await api.get(url, params={"day": later}, headers=auth(breeder))).json()
    assert [(item["milk_withheld"], item["meat_withheld"]) for item in later_list] == [
        (False, True)
    ]
    # Everything released.
    done = (today + timedelta(days=11)).isoformat()
    assert (await api.get(url, params={"day": done}, headers=auth(breeder))).json() == []
    # Before the treatment started, nothing to keep out.
    before = (today - timedelta(days=2)).isoformat()
    assert (await api.get(url, params={"day": before}, headers=auth(breeder))).json() == []


async def test_breeder_note_stays_unverified_until_a_vet_checks_it(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    breeder = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    today = farm_today()
    base = f"/animals/{setting.animal.id}/treatments"

    noted = await api.post(
        base, json=treatment(today, today, milk=0, meat=0), headers=auth(breeder)
    )
    assert noted.status_code == 201, noted.text
    assert noted.json()["verified_by_vet"] is False and noted.json()["vet_id"] is None
    assert noted.json()["milk_free_on"] == today.isoformat()
    url = f"{base}/{noted.json()['id']}"

    # The breeder may still correct an unverified note.
    fixed = await api.patch(url, json={"dose": "2 injecteurs"}, headers=auth(breeder))
    assert fixed.status_code == 200 and fixed.json()["dose"] == "2 injecteurs"

    # The veterinarian's edit verifies it and recomputes the dates.
    checked = await api.patch(url, json={"milk_withdrawal_days": 5}, headers=auth(vet))
    assert checked.status_code == 200
    assert checked.json()["verified_by_vet"] is True and checked.json()["vet_id"] == str(vet.id)
    assert checked.json()["milk_free_on"] == (today + timedelta(days=5)).isoformat()

    # Once verified, only a veterinarian may change it.
    refused = await api.patch(url, json={"dose": "1 injecteur"}, headers=auth(breeder))
    assert refused.status_code == 403

    history = (await api.get(base, headers=auth(breeder))).json()
    assert [item["verified_by_vet"] for item in history] == [True]


async def test_invalid_treatments_are_refused(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    today = farm_today()
    base = f"/animals/{setting.animal.id}/treatments"

    backwards = treatment(today, today - timedelta(days=1))
    assert (await api.post(base, json=backwards, headers=auth(vet))).status_code == 422
    negative = treatment(today, today, milk=-1)
    assert (await api.post(base, json=negative, headers=auth(vet))).status_code == 422
    unknown_route = {**treatment(today, today), "route": "NASAL"}
    assert (await api.post(base, json=unknown_route, headers=auth(vet))).status_code == 422

    created = await api.post(base, json=treatment(today, today), headers=auth(vet))
    url = f"{base}/{created.json()['id']}"
    moved = await api.patch(
        url, json={"start_date": (today + timedelta(days=3)).isoformat()}, headers=auth(vet)
    )
    assert moved.status_code == 422

    # A treatment belongs to its animal: another animal's URL does not find it.
    other_animal = "00000000-0000-0000-0000-000000000000"
    lost = await api.patch(
        f"/animals/{other_animal}/treatments/{created.json()['id']}",
        json={"dose": "x"},
        headers=auth(vet),
    )
    assert lost.status_code == 404


async def test_withdrawals_are_private_to_the_farm(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    outsider = await make_user("VETERINARIAN", setting.other)
    response = await api.get(f"/farms/{setting.home.id}/withdrawals", headers=auth(outsider))
    assert response.status_code == 403
