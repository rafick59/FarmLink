"""The ESP32 collars over WiFi: reports and alerts in, the dashboard's herd curves out."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.business import Alert
from app.models.collar import CollarEvent, CollarReport
from app.models.farm import Farm
from tests.integration.conftest import MakeUser, auth, requires_database

pytestmark = requires_database
KEY = {"X-Collar-Token": "test-collar-key"}
BELLA_COLLAR = "ESP32-COW-001"  # Bella (CR-001) on Cedar Ridge Farm, from the demo data


@pytest.fixture(autouse=True)
def collar_key() -> Iterator[None]:
    settings = get_settings()
    before = settings.COLLAR_INGEST_TOKEN, settings.APP_ENV
    settings.COLLAR_INGEST_TOKEN = "test-collar-key"
    yield
    settings.COLLAR_INGEST_TOKEN, settings.APP_ENV = before


def report(seq: int = 1, **changes) -> dict:
    return {
        "collar": BELLA_COLLAR,
        "type": "report",
        "seq": seq,
        "lying": 54,
        "ruminating": 30,
        "eating": 0,
        "walking": 2,
        "standing": 4,
        "lie_bouts": 1,
        "steps": 120,
        "max_still": 40,
        "activity_peak": 22,
        "battery_mv": 3900,
        "rssi": -61,
        **changes,
    }


def alert(seq: int, code: int = 2, value: int = 34) -> dict:
    return {
        "collar": BELLA_COLLAR,
        "type": "alert",
        "seq": seq,
        "code": code,
        "value": value,
        "battery_mv": 3880,
    }


async def cedar_ridge(db: AsyncSession) -> Farm:
    farm = await db.scalar(select(Farm).where(Farm.code == "CRF-003"))
    assert farm is not None
    return farm


async def test_a_report_is_kept_once_with_the_server_s_time(
    api: AsyncClient, db: AsyncSession
) -> None:
    before = datetime.now(UTC)
    first = await api.post("/ingestion/collar", json=report(seq=7), headers=KEY)
    assert first.status_code == 200, first.text
    assert first.json() == {"accepted": True, "duplicate": False, "alert_id": None}
    again = await api.post("/ingestion/collar", json=report(seq=7), headers=KEY)
    assert again.json()["duplicate"] is True

    rows = list(await db.scalars(select(CollarReport).where(CollarReport.seq == 7)))
    assert len(rows) == 1 and rows[0].received_at >= before
    assert (rows[0].lying, rows[0].ruminating, rows[0].steps) == (54, 30, 120)


async def test_the_collar_key_and_the_collar_are_checked(api: AsyncClient) -> None:
    assert (await api.post("/ingestion/collar", json=report())).status_code == 401
    wrong = {"X-Collar-Token": "not-the-key"}
    assert (await api.post("/ingestion/collar", json=report(), headers=wrong)).status_code == 401
    unknown = await api.post("/ingestion/collar", json=report(collar="ESP32-NOPE"), headers=KEY)
    assert unknown.status_code == 404
    # More behaviour than 15 minutes hold (90 windows of 10 s).
    too_long = await api.post("/ingestion/collar", json=report(lying=80), headers=KEY)
    assert too_long.status_code == 422

    get_settings().COLLAR_INGEST_TOKEN = None
    assert (await api.post("/ingestion/collar", json=report(), headers=KEY)).status_code == 503


async def test_an_alert_opens_one_farm_alert_not_two(api: AsyncClient, db: AsyncSession) -> None:
    first = await api.post("/ingestion/collar", json=alert(seq=20), headers=KEY)
    assert first.status_code == 200, first.text
    alert_id = first.json()["alert_id"]
    assert alert_id is not None
    opened = await db.get(Alert, alert_id)
    assert opened is not None
    assert (opened.alert_type, opened.severity) == ("COLLAR_FALL", "CRITICAL")
    assert opened.message == "Bella: shock of 3.4 g."

    second = await api.post("/ingestion/collar", json=alert(seq=21), headers=KEY)
    assert second.json()["alert_id"] is None  # still open: not opened again
    events = await db.scalar(select(func.count()).select_from(CollarEvent))
    falls = await db.scalar(
        select(func.count()).select_from(Alert).where(Alert.alert_type == "COLLAR_FALL")
    )
    assert (events, falls) == (2, 1)


async def test_the_dashboard_shows_each_cow_s_curves_and_the_open_alerts(
    api: AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    farm = await cedar_ridge(db)
    await api.post("/ingestion/collar", json=report(seq=1), headers=KEY)
    await api.post("/ingestion/collar", json=alert(seq=2, code=1, value=95), headers=KEY)
    owner = await make_user("FARM_OWNER", farm)

    response = await api.get(f"/farms/{farm.id}/herd/collar-curves", headers=auth(owner))
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["period"], body["bucket_minutes"]) == ("24h", 15)
    cows = {cow["label"]: cow for cow in body["animals"]}
    assert set(cows) >= {"Bella", "Atlas"}
    assert cows["Bella"]["collar"] == BELLA_COLLAR and cows["Bella"]["battery_mv"] == 3900
    assert [(p["activity"], p["rest"], p["rumination"]) for p in cows["Bella"]["points"]] == [
        (120, 9.0, 5.0)  # 54 and 30 windows of 10 s
    ]
    assert cows["Atlas"]["points"] == []  # no report yet: an empty curve, not an error
    assert [(a["label"], a["alert_type"]) for a in body["alerts"]] == [
        ("Bella", "COLLAR_STILLNESS")
    ]

    week = await api.get(
        f"/farms/{farm.id}/herd/collar-curves", params={"period": "7d"}, headers=auth(owner)
    )
    assert week.json()["bucket_minutes"] == 60


async def test_another_farm_s_member_does_not_see_the_curves(
    api: AsyncClient, db: AsyncSession, make_user: MakeUser, farms: tuple[Farm, Farm]
) -> None:
    farm = await cedar_ridge(db)
    stranger = await make_user("FARM_OWNER", farms[0])
    response = await api.get(f"/farms/{farm.id}/herd/collar-curves", headers=auth(stranger))
    assert response.status_code == 403


async def test_only_the_development_simulator_may_date_its_reports(
    api: AsyncClient, db: AsyncSession
) -> None:
    yesterday = datetime.now(UTC) - timedelta(days=1)
    await api.post("/ingestion/collar", json=report(seq=30, at=yesterday.isoformat()), headers=KEY)
    get_settings().APP_ENV = "development"
    await api.post("/ingestion/collar", json=report(seq=31, at=yesterday.isoformat()), headers=KEY)

    kept = {r.seq: r.received_at for r in await db.scalars(select(CollarReport))}
    assert kept[30] > yesterday + timedelta(hours=23)  # test server: the collar's time ignored
    assert abs((kept[31] - yesterday).total_seconds()) < 1


async def test_the_infrastructure_page_lists_the_farm_s_collars(
    api: AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    farm = await cedar_ridge(db)
    assert (
        await api.post("/ingestion/collar", json=report(seq=40), headers=KEY)
    ).status_code == 200
    owner = auth(await make_user("FARM_OWNER", farm))
    collars = (await api.get(f"/farms/{farm.id}/collars", headers=owner)).json()
    bella = next(collar for collar in collars if collar["identifier"] == BELLA_COLLAR)
    assert bella["online"] and bella["is_active"] and bella["animal_label"] == "Bella"
    worker = auth(await make_user("FARM_WORKER", farm))
    assert (await api.get(f"/farms/{farm.id}/collars", headers=worker)).status_code == 403


async def test_only_the_administrator_switches_a_collar_off_and_it_is_then_refused(
    api: AsyncClient, db: AsyncSession, make_user: MakeUser
) -> None:
    farm = await cedar_ridge(db)
    admin = auth(await make_user(superuser=True))
    owner = auth(await make_user("FARM_OWNER", farm))
    collars = (await api.get(f"/farms/{farm.id}/collars", headers=admin)).json()
    bella = next(collar for collar in collars if collar["identifier"] == BELLA_COLLAR)
    path = f"/farms/{farm.id}/collars/{bella['id']}"
    assert (await api.patch(path, json={"is_active": False}, headers=owner)).status_code == 403
    switched = await api.patch(path, json={"is_active": False}, headers=admin)
    assert switched.status_code == 200 and switched.json() == {
        **switched.json(),
        "is_active": False,
        "online": False,
    }
    assert (
        await api.post("/ingestion/collar", json=report(seq=41), headers=KEY)
    ).status_code == 403
    assert (await api.patch(path, json={"is_active": True}, headers=admin)).json()["is_active"]
    assert (
        await api.post("/ingestion/collar", json=report(seq=42), headers=KEY)
    ).status_code == 200
