"""Farms: the owner edits the details, the administrator archives (nothing is deleted)."""

from __future__ import annotations

from httpx import AsyncClient

from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def test_owner_edits_the_farm_details_but_not_its_status(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    outsider = await make_user("FARM_OWNER", setting.other)
    url = f"/farms/{setting.home.id}"
    details = {"name": "Ferme Utique", "address": "Route de Bizerte", "city": "Utique"}

    owner_view = (await api.get(url, headers=auth(owner))).json()["capabilities"]
    manager_view = (await api.get(url, headers=auth(manager))).json()["capabilities"]
    assert (owner_view["can_edit_details"], owner_view["can_archive"]) == (True, False)
    assert manager_view["can_edit_details"] is False
    # The map zones: owner and manager draw them, a worker only looks.
    worker = await make_user("FARM_WORKER", setting.home)
    worker_view = (await api.get(url, headers=auth(worker))).json()["capabilities"]
    assert (owner_view["can_manage_zones"], manager_view["can_manage_zones"]) == (True, True)
    assert worker_view["can_manage_zones"] is False

    edited = await api.patch(url, json=details, headers=auth(owner))
    assert edited.status_code == 200, edited.text
    assert (edited.json()["name"], edited.json()["city"]) == ("Ferme Utique", "Utique")

    assert (
        await api.patch(url, json={"status": "archived"}, headers=auth(owner))
    ).status_code == 403
    assert (await api.patch(url, json=details, headers=auth(manager))).status_code == 403
    assert (await api.patch(url, json=details, headers=auth(outsider))).status_code == 403


async def test_archived_farm_leaves_the_lists_and_can_be_restored(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    owner = await make_user("FARM_OWNER", setting.home)
    farm_id = str(setting.home.id)
    admin_headers, owner_headers = auth(admin), auth(owner)

    assert (await api.post(f"/farms/{farm_id}/archive", headers=owner_headers)).status_code == 403
    archived = await api.post(f"/farms/{farm_id}/archive", headers=admin_headers)
    assert archived.status_code == 200

    listed = [farm["id"] for farm in (await api.get("/farms", headers=admin_headers)).json()]
    assert farm_id not in listed
    with_archives = await api.get(
        "/farms", params={"include_archived": True}, headers=admin_headers
    )
    assert farm_id in [farm["id"] for farm in with_archives.json()]
    # Members no longer see it, even when asking for archives.
    owner_view = await api.get("/farms", params={"include_archived": True}, headers=owner_headers)
    assert farm_id not in [farm["id"] for farm in owner_view.json()]
    assert farm_id not in [
        farm["farm_id"] for farm in (await api.get("/me/farms", headers=owner_headers)).json()
    ]
    # Its animals and records are kept.
    assert (
        await api.get(f"/animals/{setting.animal.id}", headers=admin_headers)
    ).status_code == 200

    restored = await api.post(f"/farms/{farm_id}/restore", headers=admin_headers)
    assert restored.status_code == 200
    assert farm_id in [
        farm["farm_id"] for farm in (await api.get("/me/farms", headers=owner_headers)).json()
    ]
