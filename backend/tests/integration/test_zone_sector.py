"""A zone of the farm map holds sectors (zone « Étable » → « Bâtiment A », « Bâtiment B »):
a sector lies in a zone of its own farm, a zone holding sectors is not deleted, and the
camera service learns the sector's zone."""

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


async def new_sector(api: AsyncClient, farm_id, headers, name: str, zone_id=None) -> dict:
    body = {"name": name, "zone_id": None if zone_id is None else str(zone_id)}
    response = await api.post(f"/farms/{farm_id}/sectors", json=body, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def test_a_zone_holds_several_sectors(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    first = await new_sector(api, setting.home.id, owner, "Bâtiment A", setting.zone.id)
    second = await new_sector(api, setting.home.id, owner, "Bâtiment B", setting.zone.id)
    assert first["zone_id"] == second["zone_id"] == str(setting.zone.id)
    listed = (await api.get(f"/farms/{setting.home.id}/sectors", headers=owner)).json()
    in_zone = {sector["name"] for sector in listed if sector["zone_id"] == str(setting.zone.id)}
    assert {"Bâtiment A", "Bâtiment B"} <= in_zone
    moved = await api.patch(f"/sectors/{first['id']}", json={"zone_id": None}, headers=owner)
    assert moved.status_code == 200 and moved.json()["zone_id"] is None
    renamed = await api.patch(f"/sectors/{second['id']}", json={"name": "Bât. B"}, headers=owner)
    assert renamed.json()["zone_id"] == str(setting.zone.id)  # unchanged when not sent


async def test_the_zone_must_be_on_the_same_farm(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    admin = auth(await make_user(superuser=True))
    elsewhere = (await api.get(f"/farms/{setting.other.id}/zones", headers=admin)).json()[0]
    refused = await api.post(
        f"/farms/{setting.home.id}/sectors",
        json={"name": "Hors ferme", "zone_id": elsewhere["id"]},
        headers=owner,
    )
    assert refused.status_code == 404


async def test_a_zone_holding_sectors_is_not_deleted(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    admin = auth(await make_user(superuser=True))
    zone = await api.post(
        f"/farms/{setting.home.id}/zones",
        json={
            **{
                key: value
                for key, value in (await api.get(f"/zones/{setting.zone.id}", headers=admin))
                .json()
                .items()
                if key in {"zone_type", "boundary"}
            },
            "name": "Zone à vider",
        },
        headers=admin,
    )
    if zone.status_code != 201:  # the seeded zone fills the farm: use it instead
        zone_id = setting.zone.id
    else:
        zone_id = zone.json()["id"]
    sector = await new_sector(api, setting.home.id, owner, "Bâtiment D", zone_id)
    refused = await api.delete(f"/zones/{zone_id}", headers=admin)
    assert refused.status_code == 409 and "Bâtiment D" in refused.text
    await api.patch(f"/sectors/{sector['id']}", json={"zone_id": None}, headers=owner)
    assert (await api.delete(f"/sectors/{sector['id']}", headers=owner)).status_code == 204


async def test_the_camera_service_learns_the_sector_zone(
    api: AsyncClient, setting: Setting, make_user: MakeUser, service_token: str
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    barn = await new_sector(api, setting.home.id, owner, "Bâtiment C", setting.zone.id)
    service = {"Authorization": f"Bearer {service_token}"}
    sector = await api.get(
        f"{INTERNAL}/farms/{setting.home.id}/sectors/{barn['id']}", headers=service
    )
    assert sector.status_code == 200 and sector.json()["zone_id"] == str(setting.zone.id)
