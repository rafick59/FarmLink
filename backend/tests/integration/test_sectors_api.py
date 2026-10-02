"""Sectors: the owner names them, every member sees them, the camera service checks them."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from httpx import AsyncClient

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailable
from app.services import camera_client
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database
INTERNAL = "http://test/internal"


@pytest.fixture
def service_token() -> Iterator[str]:
    settings = get_settings()
    previous = settings.INTERNAL_SERVICE_TOKEN
    settings.INTERNAL_SERVICE_TOKEN = "test-service-token"
    yield "test-service-token"
    settings.INTERNAL_SERVICE_TOKEN = previous


def cameras(monkeypatch: pytest.MonkeyPatch, answer: int | Exception) -> None:
    async def count(_sector_id) -> int:
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(camera_client, "cameras_in_sector", count)


async def test_owner_manages_sectors_and_members_only_read(
    api: AsyncClient, setting: Setting, make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    farm = f"/farms/{setting.home.id}/sectors"
    created = await api.post(
        farm,
        json={"name": "  Bâtiment   A ", "description": "Vaches laitières"},
        headers=auth(owner),
    )
    assert created.status_code == 201, created.text
    sector = created.json()
    assert sector["name"] == "Bâtiment A"

    for role in ("FARM_MANAGER", "FARM_WORKER", "VETERINARIAN", "READ_ONLY"):
        member = await make_user(role, setting.home)
        listed = await api.get(farm, headers=auth(member))
        assert listed.status_code == 200 and [item["name"] for item in listed.json()] == [
            "Bâtiment A"
        ]
        refused = await api.post(farm, json={"name": "Parcours nord"}, headers=auth(member))
        assert refused.status_code == 403, role
        assert (
            await api.patch(f"/sectors/{sector['id']}", json={"name": "X1"}, headers=auth(member))
        ).status_code == 403

    stranger = await make_user("FARM_OWNER", setting.other)
    assert (await api.get(farm, headers=auth(stranger))).status_code == 403

    duplicate = await api.post(farm, json={"name": "bâtiment a"}, headers=auth(owner))
    assert duplicate.status_code == 409
    renamed = await api.patch(
        f"/sectors/{sector['id']}",
        json={"name": "Bâtiment B", "description": None},
        headers=auth(owner),
    )
    assert renamed.status_code == 200 and renamed.json()["description"] is None

    cameras(monkeypatch, 2)
    full = await api.delete(f"/sectors/{sector['id']}", headers=auth(owner))
    assert full.status_code == 409 and "2 camera" in full.json()["detail"]
    cameras(monkeypatch, ServiceUnavailable("down"))
    assert (await api.delete(f"/sectors/{sector['id']}", headers=auth(owner))).status_code == 503
    cameras(monkeypatch, 0)
    assert (await api.delete(f"/sectors/{sector['id']}", headers=auth(owner))).status_code == 204
    assert (await api.get(farm, headers=auth(owner))).json() == []


async def test_internal_api_needs_the_service_token_and_the_right_farm(
    api: AsyncClient, setting: Setting, make_user: MakeUser, service_token: str
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    sector = (
        await api.post(
            f"/farms/{setting.home.id}/sectors", json={"name": "Étable"}, headers=auth(owner)
        )
    ).json()
    url = f"{INTERNAL}/farms/{setting.home.id}/sectors/{sector['id']}"
    assert (await api.get(url)).status_code == 401
    assert (await api.get(url, headers={"Authorization": "Bearer wrong"})).status_code == 401
    # A user's session is not a service token.
    assert (await api.get(url, headers=auth(owner))).status_code == 401

    service = {"Authorization": f"Bearer {service_token}"}
    found = await api.get(url, headers=service)
    assert found.status_code == 200
    assert found.json() == {
        "id": sector["id"],
        "farm_id": str(setting.home.id),
        "name": "Étable",
        "zone_id": None,
    }
    other_farm = await api.get(
        f"{INTERNAL}/farms/{setting.other.id}/sectors/{sector['id']}", headers=service
    )
    assert other_farm.status_code == 404
    listed = await api.get(f"{INTERNAL}/farms/{setting.home.id}/sectors", headers=service)
    assert [item["name"] for item in listed.json()] == ["Étable"]


async def test_internal_api_is_closed_when_not_configured(
    api: AsyncClient, setting: Setting
) -> None:
    settings = get_settings()
    previous = settings.INTERNAL_SERVICE_TOKEN
    settings.INTERNAL_SERVICE_TOKEN = None
    try:
        response = await api.get(
            f"{INTERNAL}/farms/{setting.home.id}/sectors", headers={"Authorization": "Bearer "}
        )
        assert response.status_code == 503
    finally:
        settings.INTERNAL_SERVICE_TOKEN = previous


async def test_camera_client_refuses_when_the_service_is_unreachable(service_token: str) -> None:
    from uuid import uuid4

    settings = get_settings()
    previous = settings.CAMERA_SERVICE_URL
    settings.CAMERA_SERVICE_URL = "http://127.0.0.1:9"  # nothing listens here
    try:
        with pytest.raises(ServiceUnavailable):
            await camera_client.cameras_in_sector(uuid4())
    finally:
        settings.CAMERA_SERVICE_URL = previous
