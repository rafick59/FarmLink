"""Modification journal: every change is signed (author, role) and keeps no secret."""

from __future__ import annotations

import json

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AuditLog
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def journal(db: AsyncSession, farm_id) -> list[AuditLog]:
    rows = await db.scalars(
        select(AuditLog).where(AuditLog.farm_id == farm_id).order_by(AuditLog.created_at)
    )
    return list(rows)


async def test_changes_are_signed_with_before_and_after(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    headers = auth(owner)
    farm_id, animal_id = setting.home.id, str(setting.animal.id)
    old_name = setting.animal.name

    assert (
        await api.patch(f"/animals/{animal_id}", json={"name": "Zina"}, headers=headers)
    ).status_code == 200
    assert (
        await api.patch(f"/farms/{farm_id}", json={"city": "Utique"}, headers=headers)
    ).status_code == 200
    assert (
        await api.patch(
            f"/farms/{farm_id}/members/{worker.id}/status", json={"active": False}, headers=headers
        )
    ).status_code == 200
    created = await api.post(
        f"/farms/{farm_id}/invitations", json={"role_name": "READ_ONLY"}, headers=headers
    )
    watch = await api.post(
        f"/animals/{animal_id}/watch", json={"days": 3, "reason": "Suivi"}, headers=auth(vet)
    )
    assert watch.status_code == 201
    assert (await api.delete(f"/animals/{animal_id}/watch", headers=auth(vet))).status_code == 204

    entries = await journal(db, farm_id)
    by_action = {entry.action: entry for entry in entries}
    assert {
        "animal.updated",
        "farm.updated",
        "member.deactivated",
        "invitation.created",
        "watch.stopped",
    } <= set(by_action)

    renamed = by_action["animal.updated"]
    assert renamed.actor_user_id == owner.id and renamed.event_metadata["role"] == "FARM_OWNER"
    assert renamed.event_metadata["changes"]["name"] == {"from": old_name, "to": "Zina"}
    assert by_action["farm.updated"].event_metadata["changes"]["city"]["to"] == "Utique"
    assert by_action["member.deactivated"].event_metadata["member_role"] == "FARM_WORKER"
    assert by_action["watch.stopped"].event_metadata["role"] == "VETERINARIAN"
    assert all(entry.created_at is not None for entry in entries)

    # The invitation code never enters the journal.
    code = created.json()["code"]
    assert code not in json.dumps([entry.event_metadata for entry in entries])


async def test_an_edit_that_changes_nothing_is_not_journaled(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    current = (await api.get(f"/animals/{setting.animal.id}", headers=auth(owner))).json()
    await api.patch(
        f"/animals/{setting.animal.id}", json={"name": current["name"]}, headers=auth(owner)
    )
    assert [entry.action for entry in await journal(db, setting.home.id)] == []
