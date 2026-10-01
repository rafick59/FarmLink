"""A map zone may belong to one sector of its farm (optional); a sector holding zones is not
deleted, and the camera service learns the zone's sector."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from httpx import AsyncClient

from app.core.config import get_settings
from app.services import camera_client
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database
INTERNAL = "http://test/internal"


@pytest.fixture(autouse=True)
def no_cameras(monkeypatch: pytest.MonkeyPatch) -> None:
    async def none(_sector_id) -> int:
        return 0

    monkeypatch.setattr(camera_client, "cameras_in_sector", none)


@pytest.fixture
def service_token() -> Iterator[str]:
    settings = get_settings()
    previous = settings.INTERNAL_SERVICE_TOKEN
    settings.INTERNAL_SERVICE_TOKEN = "test-service-token"
    yield "test-service-token"
    settings.INTERNAL_SERVICE_TOKEN = previous


async def new_sector(api: AsyncClient, farm_id, headers, name: str) -> dict:
    response = await api.post(f"/farms/{farm_id}/sectors", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def test_a_zone_joins_and_leaves_one_sector(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    barn = await new_sector(api, setting.home.id, owner, "Bâtiment A")
    url = f"/zones/{setting.zone.id}"
    assert (await api.get(url, headers=owner)).json()["sector_id"] is None

    joined = await api.patch(url, json={"sector_id": barn["id"]}, headers=owner)
    assert joined.status_code == 200, joined.text
    assert joined.json()["sector_id"] == barn["id"]
    listed = (await api.get(f"/farms/{setting.home.id}/zones", headers=owner)).json()
    assert {zone["id"]: zone["sector_id"] for zone in listed}[str(setting.zone.id)] == barn["id"]

    renamed = await api.patch(url, json={"name": "Étable nord"}, headers=owner)
    assert renamed.json()["sector_id"] == barn["id"]  # unchanged when not sent
    left = await api.patch(url, json={"sector_id": None}, headers=owner)
    assert left.json()["sector_id"] is None


async def test_the_sector_must_be_on_the_same_farm(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    neighbour = auth(await make_user("FARM_OWNER", setting.other))
    elsewhere = await new_sector(api, setting.other.id, neighbour, "Bâtiment voisin")
    refused = await api.patch(
        f"/zones/{setting.zone.id}", json={"sector_id": elsewhere["id"]}, headers=owner
    )
    assert refused.status_code == 422 and "sector of this farm" in refused.text


async def test_a_sector_holding_zones_is_not_deleted(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    barn = await new_sector(api, setting.home.id, owner, "Bâtiment B")
    await api.patch(f"/zones/{setting.zone.id}", json={"sector_id": barn["id"]}, headers=owner)
    refused = await api.delete(f"/sectors/{barn['id']}", headers=owner)
    assert refused.status_code == 409 and "zone(s) still in this sector" in refused.text
    await api.patch(f"/zones/{setting.zone.id}", json={"sector_id": None}, headers=owner)
    assert (await api.delete(f"/sectors/{barn['id']}", headers=owner)).status_code == 204


async def test_the_camera_service_learns_the_zone_sector(
    api: AsyncClient, setting: Setting, make_user: MakeUser, service_token: str
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    barn = await new_sector(api, setting.home.id, owner, "Bâtiment C")
    await api.patch(f"/zones/{setting.zone.id}", json={"sector_id": barn["id"]}, headers=owner)
    service = {"Authorization": f"Bearer {service_token}"}
    zone = await api.get(
        f"{INTERNAL}/farms/{setting.home.id}/zones/{setting.zone.id}", headers=service
    )
    assert zone.status_code == 200 and zone.json()["sector_id"] == barn["id"]


async def test_a_zone_outline_and_sector_are_changed_together(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    barn = await new_sector(api, setting.home.id, owner, "Bâtiment D")
    zone = (await api.get(f"/zones/{setting.zone.id}", headers=owner)).json()
    changed = await api.patch(
        f"/zones/{setting.zone.id}",
        json={"boundary": zone["boundary"], "sector_id": barn["id"], "name": "Étable sud"},
        headers=owner,
    )
    assert changed.status_code == 200, changed.text
    assert (changed.json()["name"], changed.json()["sector_id"]) == ("Étable sud", barn["id"])
