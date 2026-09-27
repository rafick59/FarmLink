"""Collars and gateways are for the people who install them, never for a farm's workers."""

from __future__ import annotations

from httpx import AsyncClient

from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def test_workers_do_not_see_the_infrastructure(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)

    owned = await api.get("/operations/infrastructure", headers=auth(owner))
    assert owned.status_code == 200, owned.text
    assert owned.json()["devices"], "the farm needs devices for this test to mean anything"

    hidden = await api.get("/operations/infrastructure", headers=auth(worker))
    assert hidden.status_code == 200
    assert hidden.json()["devices"] == []
    assert (await api.get("/lora-nodes", headers=auth(worker))).json() == []

