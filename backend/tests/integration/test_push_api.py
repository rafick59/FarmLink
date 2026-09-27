"""Web Push: off without keys, subscriptions per phone, expired phones forgotten."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.notification import Notification, PushSubscription
from app.services import push_service
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database

PHONE = {
    "endpoint": "https://push.example.test/send/abc123",
    "keys": {"p256dh": "BOr-public-key-of-the-phone", "auth": "secret-auth"},
    "language": "ar",
}


@pytest.fixture
def push_keys() -> Iterator[None]:
    settings = get_settings()
    previous = settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY
    settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY = push_service.generate_keys()
    yield
    settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY = previous


@pytest.fixture
def push_off() -> Iterator[None]:
    settings = get_settings()
    previous = settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY
    settings.VAPID_PUBLIC_KEY = settings.VAPID_PRIVATE_KEY = None
    yield
    settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY = previous


async def test_push_is_off_without_keys(
    api: AsyncClient, setting: Setting, make_user: MakeUser, push_off: None
) -> None:
    worker = await make_user("FARM_WORKER", setting.home)
    key = await api.get("/push/public-key", headers=auth(worker))
    assert key.json() == {"key": None}
    refused = await api.post("/me/push-subscriptions", json=PHONE, headers=auth(worker))
    assert refused.status_code == 503


async def test_a_phone_subscribes_moves_to_its_new_user_and_unsubscribes(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser, push_keys: None
) -> None:
    worker = await make_user("FARM_WORKER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    key = await api.get("/push/public-key", headers=auth(worker))
    assert key.json()["key"] == get_settings().VAPID_PUBLIC_KEY

    assert (
        await api.post("/me/push-subscriptions", json=PHONE, headers=auth(worker))
    ).status_code == 204
    # The same phone, now used by the manager: it follows the person signed in.
    assert (
        await api.post("/me/push-subscriptions", json=PHONE, headers=auth(manager))
    ).status_code == 204
    rows = list(
        await db.scalars(
            select(PushSubscription).where(PushSubscription.endpoint == PHONE["endpoint"])
        )
    )
    assert len(rows) == 1 and rows[0].user_id == manager.id and rows[0].language == "ar"

    # Someone else cannot remove it; its user can.
    await api.post(
        "/me/push-subscriptions/remove", json={"endpoint": PHONE["endpoint"]}, headers=auth(worker)
    )
    assert await db.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == PHONE["endpoint"])
    )
    await api.post(
        "/me/push-subscriptions/remove", json={"endpoint": PHONE["endpoint"]}, headers=auth(manager)
    )
    assert (
        await db.scalar(
            select(PushSubscription).where(PushSubscription.endpoint == PHONE["endpoint"])
        )
        is None
    )

    insecure = {**PHONE, "endpoint": "http://push.example.test/x"}
    assert (
        await api.post("/me/push-subscriptions", json=insecure, headers=auth(worker))
    ).status_code == 422


async def test_sending_writes_in_the_phone_language_and_forgets_gone_phones(
    db: AsyncSession,
    setting: Setting,
    make_user: MakeUser,
    push_keys: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    worker = await make_user("FARM_WORKER", setting.home)
    db.add_all(
        [
            PushSubscription(
                user_id=worker.id,
                endpoint="https://push.test/alive",
                p256dh="k" * 20,
                auth="a" * 8,
                language="ar",
            ),
            PushSubscription(
                user_id=worker.id,
                endpoint="https://push.test/gone",
                p256dh="k" * 20,
                auth="a" * 8,
                language="fr",
            ),
        ]
    )
    notification = Notification(
        user_id=worker.id,
        farm_id=setting.home.id,
        kind="TASK_ASSIGNED",
        data={"title": "Traire"},
        link="/tasks",
    )
    db.add(notification)
    await db.flush()

    sent: list[tuple[str, dict[str, Any]]] = []

    def deliver(subscription: PushSubscription, message: dict[str, Any]) -> int | None:
        sent.append((subscription.endpoint, message))
        return 410 if subscription.endpoint.endswith("gone") else None

    @asynccontextmanager
    async def same_session():
        yield db

    monkeypatch.setattr(push_service, "_deliver", deliver)
    monkeypatch.setattr(push_service, "async_session", same_session)
    await push_service._send(notification)

    messages = dict(sent)
    assert messages["https://push.test/alive"]["title"] == "مهمة جديدة لك"
    assert messages["https://push.test/gone"]["title"] == "Nouvelle tâche pour vous"
    assert messages["https://push.test/alive"]["body"] == "Traire"
    assert messages["https://push.test/alive"]["link"] == "/tasks"
    endpoints = set(
        await db.scalars(
            select(PushSubscription.endpoint).where(PushSubscription.user_id == worker.id)
        )
    )
    assert endpoints == {"https://push.test/alive"}


def test_generated_keys_have_the_browser_format() -> None:
    public_key, private_key = push_service.generate_keys()
    assert public_key.startswith("B") and len(public_key) == 87  # 65 bytes, uncompressed point
    assert len(private_key) == 43
