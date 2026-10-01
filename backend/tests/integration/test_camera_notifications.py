"""A camera passage (camera service's notifier, NATS) → the notifications of the farm's
owners and managers, with the zones named; never twice; the phone's text."""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification
from app.models.zone import FarmZone
from app.services.camera_notification_worker import KIND, deliver
from app.services.push_service import push_message
from tests.integration.conftest import MakeUser, Setting, requires_database

pytestmark = requires_database


def message(setting: Setting, zone_to, **changes) -> dict:
    return {
        "notification_id": str(uuid4()),
        "kind": "camera_passage",
        "farm_id": str(setting.home.id),
        "camera_id": str(uuid4()),
        "camera_name": "fakhry",
        "line_id": str(uuid4()),
        "line_name": "Porte nord",
        "direction": "entree",
        "subject": "humain",
        "zone_from_id": str(uuid4()),
        "zone_to_id": str(zone_to),
        "occurred_at": datetime.now(UTC).isoformat(),
        "confidence": 0.9,
        "image_url": "/api/cameras/farms/x/passages/y/image",
        "recipients": ["FARM_OWNER", "FARM_MANAGER"],
        "link": f"/cameras?ferme={setting.home.id}",
        **changes,
    }


async def test_owners_and_managers_get_it_with_the_zone_named(
    db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    neighbour = await make_user("FARM_OWNER", setting.other)
    zone = await db.get(FarmZone, setting.zone.id)
    assert zone is not None

    body = message(setting, zone.id)
    created = await deliver(db, body)
    await db.flush()
    assert {item.user_id for item in created} == {owner.id, manager.id}
    assert worker.id not in {item.user_id for item in created}
    assert neighbour.id not in {item.user_id for item in created}
    first = created[0]
    assert first.kind == KIND
    assert first.data["zone_to"] == zone.name
    assert first.data["image_url"] == body["image_url"]
    assert first.data["passage_id"] == body["notification_id"]
    assert first.link == body["link"]

    # Read again (restart before the acknowledgement): nothing new.
    assert await deliver(db, body) == []
    count = len(
        list(
            await db.scalars(
                select(Notification).where(
                    Notification.data["passage_id"].astext == body["notification_id"]
                )
            )
        )
    )
    assert count == 2


async def test_a_manager_who_turned_notifications_off_gets_nothing(
    db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    quiet = await make_user("FARM_MANAGER", setting.home)
    from app.models.farm import UserFarmPermission

    permission = await db.scalar(
        select(UserFarmPermission).where(
            UserFarmPermission.user_id == quiet.id, UserFarmPermission.farm_id == setting.home.id
        )
    )
    assert permission is not None
    permission.notifications_enabled = False
    await db.flush()
    created = await deliver(db, message(setting, setting.zone.id))
    assert [item.user_id for item in created] == [owner.id]


def test_the_phone_text_names_the_direction_and_the_zone() -> None:
    note = SimpleNamespace(
        id=uuid4(),
        kind=KIND,
        link="/cameras",
        data={
            "direction": "entree",
            "subject": "humain",
            "zone_to": "Étable",
            "zone_from": "Extérieur",
            "line_name": "Porte nord",
            "camera_name": "fakhry",
        },
    )
    french = push_message(note, "fr")  # type: ignore[arg-type]
    assert french["title"] == "Entrée — Étable"
    assert french["body"] == "Personne · Porte nord · fakhry"
    note.data["direction"] = "sortie"
    arabic = push_message(note, "ar")  # type: ignore[arg-type]
    assert arabic["title"] == "خروج — Extérieur"
