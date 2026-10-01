"""Map zones and the cameras' crossing lines: the camera service checks the zones here,
and a zone a line goes from or to is not deleted."""

from __future__ import annotations

from collections.abc import Iterator
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailable
from app.models.zone import FarmZone
from app.services import camera_client
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database
INTERNAL = "http://test/internal"


@pytest.fixture
def service_token() -> Iterator[dict[str, str]]:
    settings = get_settings()
    previous = settings.INTERNAL_SERVICE_TOKEN
    settings.INTERNAL_SERVICE_TOKEN = "test-service-token"
    yield {"Authorization": "Bearer test-service-token"}
    settings.INTERNAL_SERVICE_TOKEN = previous


def lines(monkeypatch: pytest.MonkeyPatch, answer: list[dict[str, str]] | Exception) -> list:
    asked: list = []

    async def using(zone_id) -> list[dict[str, str]]:
        asked.append(zone_id)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(camera_client, "lines_using_zone", using)
    return asked


async def second_zone(db: AsyncSession, setting: Setting) -> FarmZone:
    zone = FarmZone(
        farm_id=setting.zone.farm_id,
        name=f"Pâturage essai {uuid4().hex[:6]}",
        zone_type="PASTURE",
        boundary=setting.zone.boundary,
    )
    db.add(zone)
    await db.flush()
    return zone


async def test_the_camera_service_reads_the_farm_zones(
    api: AsyncClient, setting: Setting, service_token: dict[str, str]
) -> None:
    farm = setting.zone.farm_id
    listed = await api.get(f"{INTERNAL}/farms/{farm}/zones", headers=service_token)
    assert listed.status_code == 200
    assert str(setting.zone.id) in {zone["id"] for zone in listed.json()}
    assert set(listed.json()[0]) == {"id", "farm_id", "name", "zone_type", "sector_id"}

    one = await api.get(f"{INTERNAL}/farms/{farm}/zones/{setting.zone.id}", headers=service_token)
    assert one.status_code == 200 and one.json()["name"] == setting.zone.name
    other_farm = await api.get(
        f"{INTERNAL}/farms/{setting.other.id}/zones/{setting.zone.id}", headers=service_token
    )
    assert other_farm.status_code == 404
    unknown = await api.get(f"{INTERNAL}/farms/{farm}/zones/{uuid4()}", headers=service_token)
    assert unknown.status_code == 404
    without = await api.get(f"{INTERNAL}/farms/{farm}/zones")
    assert without.status_code == 401


async def test_a_zone_used_by_a_crossing_line_is_not_deleted(
    api: AsyncClient,
    db: AsyncSession,
    setting: Setting,
    make_user: MakeUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    zone = await second_zone(db, setting)
    lines(
        monkeypatch,
        [{"camera": "Entrée", "name": "Porte nord"}, {"camera": "Entrée", "name": "Auge nord"}],
    )
    refused = await api.delete(f"/zones/{zone.id}", headers=auth(owner))
    assert refused.status_code == 409
    assert refused.json()["detail"] == (
        "Zone used by camera drawing(s): Porte nord (Entrée), Auge nord (Entrée)"
    )
    assert await db.get(FarmZone, zone.id) is not None


async def test_no_answer_from_the_camera_service_means_no_deletion(
    api: AsyncClient,
    db: AsyncSession,
    setting: Setting,
    make_user: MakeUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    zone = await second_zone(db, setting)
    lines(monkeypatch, ServiceUnavailable("Camera service unreachable"))
    refused = await api.delete(f"/zones/{zone.id}", headers=auth(owner))
    assert refused.status_code == 503
    assert await db.get(FarmZone, zone.id) is not None


async def test_a_zone_no_line_uses_is_deleted(
    api: AsyncClient,
    db: AsyncSession,
    setting: Setting,
    make_user: MakeUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    zone = await second_zone(db, setting)
    asked = lines(monkeypatch, [])
    deleted = await api.delete(f"/zones/{zone.id}", headers=auth(owner))
    assert deleted.status_code == 204, deleted.text
    assert asked == [zone.id]


async def test_the_rights_are_checked_before_asking_the_camera_service(
    api: AsyncClient,
    db: AsyncSession,
    setting: Setting,
    make_user: MakeUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    worker = await make_user("FARM_WORKER", setting.home)
    zone = await second_zone(db, setting)
    asked = lines(monkeypatch, [])
    assert (await api.delete(f"/zones/{zone.id}", headers=auth(worker))).status_code == 403
    assert asked == []


async def test_the_camera_client_refuses_when_the_service_is_unreachable(
    service_token: dict[str, str],
) -> None:
    settings = get_settings()
    previous = settings.CAMERA_SERVICE_URL
    settings.CAMERA_SERVICE_URL = "http://127.0.0.1:9"  # nothing listens here
    try:
        with pytest.raises(ServiceUnavailable):
            await camera_client.lines_using_zone(uuid4())
    finally:
        settings.CAMERA_SERVICE_URL = previous


async def test_a_camera_watching_the_zone_counts_as_a_use(
    service_token: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    import httpx

    body = {
        "zone_id": str(uuid4()),
        "lines": [{"camera_name": "Entrée", "line_name": "Porte nord"}],
        "places": [],
        "cameras": [{"camera_id": str(uuid4()), "camera_name": "Étable nord"}],
    }
    transport = httpx.MockTransport(lambda request: httpx.Response(200, json=body))
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        camera_client.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=transport, **kwargs),
    )
    settings = get_settings()
    previous = settings.CAMERA_SERVICE_URL
    settings.CAMERA_SERVICE_URL = "http://cameras.test"
    try:
        used = await camera_client.lines_using_zone(uuid4())
    finally:
        settings.CAMERA_SERVICE_URL = previous
    assert used == [
        {"camera": "Entrée", "name": "Porte nord"},
        {"camera": "Étable nord", "name": "watched zone"},
    ]
