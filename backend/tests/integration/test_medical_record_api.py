"""The medical record: one filterable timeline of every event of an animal."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient

from app.core.time import farm_today
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def test_timeline_gathers_sorts_and_filters_events(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    owner = await make_user("FARM_OWNER", setting.home)
    outsider = await make_user("VETERINARIAN", setting.other)
    vet_headers, owner_headers = auth(vet), auth(owner)
    animal_id, farm_id = str(setting.animal.id), str(setting.home.id)
    today = farm_today()
    base = f"/animals/{animal_id}"

    await api.patch(base, json={"sex": "FEMALE", "birth_date": "2021-02-01"}, headers=owner_headers)
    steps = [
        (
            f"{base}/vaccinations",
            {
                "administered_on": (today - timedelta(days=30)).isoformat(),
                "vaccine": "Bovilis BVD",
            },
        ),
        (
            f"{base}/reproduction",
            {
                "event_type": "HEAT",
                "occurred_at": datetime.now(timezone.utc).isoformat(),
            },
        ),
        (f"{base}/diagnoses", {"diagnosis": "MASTITIS", "severity": "MILD"}),
        (
            f"{base}/treatments",
            {
                "product": "Mastijet",
                "route": "INTRAMAMMARY",
                "dose": "1 injecteur",
                "start_date": (today - timedelta(days=2)).isoformat(),
                "end_date": today.isoformat(),
                "milk_withdrawal_days": 3,
                "meat_withdrawal_days": 7,
            },
        ),
        (
            f"/farms/{farm_id}/vet-visits",
            {
                "planned_for": datetime.now(timezone.utc).isoformat(),
                "reason": "Contrôle",
                "animal_ids": [animal_id],
            },
        ),
    ]
    for url, body in steps:
        response = await api.post(url, json=body, headers=vet_headers)
        assert response.status_code == 201, (url, response.text)

    timeline = await api.get(f"{base}/medical-record", headers=owner_headers)

    assert timeline.status_code == 200, timeline.text
    items = timeline.json()
    types = {item["type"] for item in items}
    assert {"VACCINATION", "REPRODUCTION", "DIAGNOSIS", "TREATMENT", "VET_VISIT", "ALERT"} <= types
    days = [item["occurred_on"] for item in items]
    assert days == sorted(days, reverse=True)
    assert items[-1]["type"] == "VACCINATION"  # the oldest event comes last
    treatment = next(item for item in items if item["type"] == "TREATMENT")
    assert treatment["data"]["milk_free_on"] == (today + timedelta(days=3)).isoformat()

    only = await api.get(
        f"{base}/medical-record",
        params={"types": ["VACCINATION", "TREATMENT"]},
        headers=owner_headers,
    )
    assert {item["type"] for item in only.json()} == {"VACCINATION", "TREATMENT"}

    recent = await api.get(
        f"{base}/medical-record",
        params={"since": (today - timedelta(days=7)).isoformat()},
        headers=owner_headers,
    )
    assert "VACCINATION" not in {item["type"] for item in recent.json()}

    assert (await api.get(f"{base}/medical-record", headers=auth(outsider))).status_code == 403
