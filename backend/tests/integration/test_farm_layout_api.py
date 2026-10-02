"""The full edit of a farm (platform administrator): details, outline, zones and LoRa gateways
saved together or not at all."""

from __future__ import annotations

from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services import camera_client
from app.services import farm_layout_service as layout_service
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


@pytest.fixture(autouse=True)
def no_camera_drawings(monkeypatch: pytest.MonkeyPatch) -> None:
    async def none(_zone_id) -> list:
        return []

    monkeypatch.setattr(camera_client, "lines_using_zone", none)


async def current(api: AsyncClient, farm_id, headers) -> dict[str, Any]:
    """The layout as the edit page builds it from the farm and its zones."""
    farm = (await api.get(f"/farms/{farm_id}", headers=headers)).json()
    zones = (await api.get(f"/farms/{farm_id}/zones", headers=headers)).json()
    return {
        "name": farm["name"],
        "owner_name": farm.get("owner_name"),
        "address": farm.get("address"),
        "city": farm.get("city"),
        "region": farm.get("region"),
        "country": farm.get("country"),
        "postal_code": farm.get("postal_code"),
        "boundary": farm["boundary"],
        "zones": [
            {
                "id": zone["id"],
                "name": zone["name"],
                "zone_type": zone["zone_type"],
                "is_restricted": zone["is_restricted"],
                "entry_alert_enabled": zone["entry_alert_enabled"],
                "exit_alert_enabled": zone["exit_alert_enabled"],
                "description": zone.get("description"),
                "boundary": zone["boundary"],
            }
            for zone in zones
        ],
        "lora_gateways": [
            {
                "id": gateway["id"],
                "name": gateway["name"],
                "hardware_id": gateway["hardware_id"],
                "network_address": gateway["network_address"] or "mqtt-client",
                "frequency_band": gateway["frequency_band"],
                "firmware_version": gateway["firmware_version"] or "1.0.0",
                "ip_address": gateway["ip_address"],
                "latitude": gateway["latitude"],
                "longitude": gateway["longitude"],
                "is_active": gateway["is_active"],
            }
            for gateway in farm["lora_gateways"]
        ],
    }


def new_gateway(like: dict, point: list[float], hardware_id: str = "aa11bb22cc33dd44") -> dict:
    """A new gateway, placed at a point of the farm's outline."""
    return {
        **like,
        "id": None,
        "name": "Passerelle nord",
        "hardware_id": hardware_id,
        "network_address": "farm-gw-nord",
        "longitude": point[0],
        "latitude": point[1],
    }


def inside(body: dict) -> list[float]:
    """A point of the farm: the middle of its outline's first two corners and the third."""
    ring = body["boundary"]["coordinates"][0]
    return [(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2]


async def put(api: AsyncClient, farm_id, body, headers):
    return await api.put(f"/farms/{farm_id}/layout", json=body, headers=headers)


async def test_everything_is_saved_together(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    farm_id = setting.home.id
    body = await current(api, farm_id, admin)
    first_zone, first_gateway = body["zones"][0], body["lora_gateways"][0]
    body["name"] = "Ferme modifiée"
    body["city"] = "Béja"
    body["zones"].append({**first_zone, "id": None, "name": "Nouvelle zone", "zone_type": "BARN"})
    body["lora_gateways"][0] = {
        **first_gateway,
        "name": "Passerelle renommée",
        "firmware_version": "2.1.0",
        "is_active": False,
    }
    body["lora_gateways"].append(new_gateway(first_gateway, inside(body)))

    response = await put(api, farm_id, body, admin)
    assert response.status_code == 200, response.text
    farm = response.json()
    assert (farm["name"], farm["city"]) == ("Ferme modifiée", "Béja")
    renamed = next(gw for gw in farm["lora_gateways"] if gw["id"] == first_gateway["id"])
    assert (renamed["name"], renamed["firmware_version"], renamed["is_active"]) == (
        "Passerelle renommée",
        "2.1.0",
        False,
    )
    assert "aa11bb22cc33dd44" in {gw["hardware_id"] for gw in farm["lora_gateways"]}
    zones = (await api.get(f"/farms/{farm_id}/zones", headers=admin)).json()
    assert {"Nouvelle zone", first_zone["name"]} <= {zone["name"] for zone in zones}

    # Removing the new zone and the new gateway (no history): saved.
    body = await current(api, farm_id, admin)
    body["zones"] = [zone for zone in body["zones"] if zone["name"] != "Nouvelle zone"]
    body["lora_gateways"] = [
        gw for gw in body["lora_gateways"] if gw["hardware_id"] != "aa11bb22cc33dd44"
    ]
    removed = await put(api, farm_id, body, admin)
    assert removed.status_code == 200, removed.text
    assert len(removed.json()["lora_gateways"]) == len(body["lora_gateways"])


async def test_two_zones_can_swap_their_names(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    farm_id = setting.home.id
    body = await current(api, farm_id, admin)
    body["zones"].append({**body["zones"][0], "id": None, "name": "Zone B"})
    assert (await put(api, farm_id, body, admin)).status_code == 200
    body = await current(api, farm_id, admin)
    first, second = body["zones"][0]["name"], body["zones"][1]["name"]
    body["zones"][0]["name"], body["zones"][1]["name"] = second, first
    swapped = await put(api, farm_id, body, admin)
    assert swapped.status_code == 200, swapped.text


async def test_refusals_leave_the_farm_untouched(
    api: AsyncClient,
    db: AsyncSession,
    setting: Setting,
    make_user: MakeUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin = auth(await make_user(superuser=True))
    farm_id = setting.home.id
    body = await current(api, farm_id, admin)
    body["zones"].append({**body["zones"][0], "id": None, "name": "Zone à supprimer"})
    body["lora_gateways"].append(new_gateway(body["lora_gateways"][0], inside(body)))
    assert (await put(api, farm_id, body, admin)).status_code == 200
    saved = await current(api, farm_id, admin)

    async def used(_zone_id) -> list:
        return [{"camera": "Entrée", "name": "Porte nord"}]

    # A zone used by a camera drawing.
    monkeypatch.setattr(camera_client, "lines_using_zone", used)
    without_zone = {**saved, "name": "Ne doit pas changer", "zones": saved["zones"][:1]}
    refused = await put(api, farm_id, without_zone, admin)
    assert refused.status_code == 409 and "Porte nord (Entrée)" in refused.json()["detail"]
    monkeypatch.undo()

    # A gateway that already received data.
    async def history(_self, _tables, _item_id) -> bool:
        return True

    monkeypatch.setattr(layout_service.FarmLayoutService, "_has_history", history)
    without_gateway = {**saved, "lora_gateways": saved["lora_gateways"][:1]}
    refused = await put(api, farm_id, without_gateway, admin)
    assert refused.status_code == 409 and "deactivate it" in refused.json()["detail"]
    monkeypatch.undo()

    # A printed identifier already used by another farm.
    other = (await api.get(f"/farms/{setting.other.id}", headers=admin)).json()
    taken = {
        **saved,
        "lora_gateways": [
            {**saved["lora_gateways"][0], "hardware_id": other["lora_gateways"][0]["hardware_id"]},
            *saved["lora_gateways"][1:],
        ],
    }
    refused = await put(api, farm_id, taken, admin)
    assert refused.status_code == 409 and "another farm" in refused.json()["detail"]

    # An outline leaving the zones outside (the database's rule, run at once in the tests).
    await db.execute(text("SET CONSTRAINTS ALL IMMEDIATE"))
    far = {
        "type": "Polygon",
        "coordinates": [[[0.0, 0.0], [0.001, 0.0], [0.001, 0.001], [0.0, 0.001], [0.0, 0.0]]],
    }
    refused = await put(
        api, farm_id, {**saved, "name": "Ne doit pas changer", "boundary": far}, admin
    )
    assert refused.status_code == 422 and "inside the farm outline" in refused.json()["detail"]

    after = await current(api, farm_id, admin)
    assert after["name"] == saved["name"]
    assert len(after["zones"]) == len(saved["zones"])
    assert len(after["lora_gateways"]) == len(saved["lora_gateways"])


async def test_bad_bodies_and_rights(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    owner = auth(await make_user("FARM_OWNER", setting.home))
    farm_id = setting.home.id
    body = await current(api, farm_id, admin)
    assert (await put(api, farm_id, body, owner)).status_code == 403
    assert (await put(api, farm_id, {**body, "zones": []}, admin)).status_code == 422
    twice = {**body, "zones": [body["zones"][0], {**body["zones"][0], "id": None}]}
    assert (await put(api, farm_id, twice, admin)).status_code == 422  # same name twice
    stranger = {**body, "zones": [{**body["zones"][0], "id": str(setting.zone.id)}]}
    other_zone = (await api.get(f"/farms/{setting.other.id}/zones", headers=admin)).json()[0]
    stranger["zones"][0]["id"] = other_zone["id"]
    refused = await put(api, farm_id, stranger, admin)
    assert refused.status_code == 422 and "not on this farm" in refused.json()["detail"]


async def test_a_new_gateway_needs_a_position(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    body = await current(api, setting.home.id, admin)
    unplaced = {**new_gateway(body["lora_gateways"][0], inside(body)), "latitude": None}
    body["lora_gateways"].append(unplaced)
    refused = await put(api, setting.home.id, body, admin)
    assert refused.status_code == 422 and "position on the map" in refused.text


async def test_zones_keep_a_sector_of_this_farm(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    home = (
        await api.post(f"/farms/{setting.home.id}/sectors", json={"name": "Nord"}, headers=admin)
    ).json()
    other = (
        await api.post(f"/farms/{setting.other.id}/sectors", json={"name": "Sud"}, headers=admin)
    ).json()
    body = await current(api, setting.home.id, admin)
    body["zones"][0]["sector_id"] = home["id"]
    saved = await put(api, setting.home.id, body, admin)
    assert saved.status_code == 200, saved.text
    zones = (await api.get(f"/farms/{setting.home.id}/zones", headers=admin)).json()
    assert home["id"] in {zone["sector_id"] for zone in zones}
    body["zones"][0]["sector_id"] = other["id"]
    refused = await put(api, setting.home.id, body, admin)
    assert refused.status_code == 422 and "sector of this farm" in refused.text


async def test_a_farm_works_without_any_lora_gateway(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    """Prototype: the collars reach the PC over WiFi, the gateways are optional."""
    admin = auth(await make_user(superuser=True))
    body = {**await current(api, setting.home.id, admin), "lora_gateways": []}
    saved = await put(api, setting.home.id, body, admin)
    assert saved.status_code == 200, saved.text
    farm = (await api.get(f"/farms/{setting.home.id}", headers=admin)).json()
    assert farm["lora_gateways"] == []
