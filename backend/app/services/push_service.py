"""Push notifications to phones (Web Push), even when the app is closed.

Off while VAPID keys are not set: the bell and the open screens still get everything.
Sending needs Internet on the server side (the phone's push service is on Internet);
without it the push fails quietly and the notification waits in the bell.
Generate a key pair: ``python -m app.services.push_service``.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select

from app.core.config import get_settings
from app.database.session import async_session
from app.models.notification import Notification, PushSubscription

logger = logging.getLogger(__name__)

# The push is read outside the app: its text is written here, in the device's language.
TITLES: dict[str, dict[str, str]] = {
    "fr": {
        "TASK_ASSIGNED": "Nouvelle tâche pour vous",
        "TASK_DUE_TODAY": "Tâche à faire aujourd'hui",
        "TASK_DONE": "Tâche faite",
        "TASK_REOPENED": "Tâche rouverte",
        "VET_DIAGNOSIS": "Diagnostic du vétérinaire",
        "VET_TREATMENT": "Traitement prescrit",
        "VET_SCREENING": "Résultat de dépistage",
        "VET_VACCINATION": "Vaccin fait par le vétérinaire",
        "VET_DEWORMING": "Vermifuge donné par le vétérinaire",
        "VET_LAB_RESULT": "Résultat d'analyse",
        "VET_VISIT_DONE": "Visite du vétérinaire faite",
        "CAMERA_PASSAGE": "Passage devant une caméra",
    },
    "ar": {
        "TASK_ASSIGNED": "مهمة جديدة لك",
        "TASK_DUE_TODAY": "مهمة لليوم",
        "TASK_DONE": "مهمة منجزة",
        "TASK_REOPENED": "مهمة أُعيد فتحها",
        "VET_DIAGNOSIS": "تشخيص البيطري",
        "VET_TREATMENT": "علاج موصوف",
        "VET_SCREENING": "نتيجة كشف",
        "VET_VACCINATION": "تلقيح من البيطري",
        "VET_DEWORMING": "دواء ديدان من البيطري",
        "VET_LAB_RESULT": "نتيجة تحليل",
        "VET_VISIT_DONE": "تمّت زيارة البيطري",
        "CAMERA_PASSAGE": "مرور أمام كاميرا",
    },
}
GONE = {404, 410}  # the phone unsubscribed or the app was removed
_pending: set[asyncio.Task[None]] = set()


def is_configured() -> bool:
    settings = get_settings()
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


# A camera passage: « Entrée — Étable » / « Personne · Porte nord · fakhry ».
PASSAGE_WORDS: dict[str, dict[str, str]] = {
    "fr": {
        "entree": "Entrée",
        "sortie": "Sortie",
        "humain": "Personne",
        "vache": "Vache",
        "mouton": "Mouton",
        "chevre": "Chèvre",
        "chien": "Chien",
        "vehicule": "Véhicule",
    },
    "ar": {
        "entree": "دخول",
        "sortie": "خروج",
        "humain": "شخص",
        "vache": "بقرة",
        "mouton": "خروف",
        "chevre": "ماعز",
        "chien": "كلب",
        "vehicule": "عربة",
    },
}


def passage_message(notification: Notification, language: str) -> dict[str, Any]:
    words = PASSAGE_WORDS.get(language, PASSAGE_WORDS["fr"])
    data = notification.data or {}
    direction = str(data.get("direction") or "")
    zone = data.get("zone_to") if direction == "entree" else data.get("zone_from")
    title = words.get(direction, direction)
    subject = words.get(str(data.get("subject") or ""), data.get("subject"))
    parts = [subject, data.get("line_name"), data.get("camera_name")]
    return {
        "title": f"{title} — {zone}" if zone else title,
        "body": " · ".join(str(part) for part in parts if part),
        "link": notification.link or "/cameras",
        "tag": str(notification.id),
    }


def push_message(notification: Notification, language: str) -> dict[str, Any]:
    """Title, short text and link shown by the phone."""
    if notification.kind == "CAMERA_PASSAGE":
        return passage_message(notification, language)
    titles = TITLES.get(language, TITLES["fr"])
    data = notification.data or {}
    parts = [
        data.get("animal"),
        data.get("title") or data.get("vaccine") or data.get("product") or data.get("reason"),
    ]
    return {
        "title": titles.get(notification.kind, "FarmPulse"),
        "body": " · ".join(str(part) for part in parts if part),
        "link": notification.link or "/",
        "tag": str(notification.id),
    }


async def send_push(notification: Notification) -> None:
    """Send in the background: the request that created the notification does not wait."""
    if not is_configured():
        return
    task = asyncio.create_task(_send(notification))
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def _send(notification: Notification) -> None:
    async with async_session() as session:
        subscriptions = list(
            await session.scalars(
                select(PushSubscription).where(PushSubscription.user_id == notification.user_id)
            )
        )
        gone: list[UUID] = []
        for subscription in subscriptions:
            message = push_message(notification, subscription.language)
            status = await asyncio.to_thread(_deliver, subscription, message)
            if status in GONE:
                gone.append(subscription.id)
        if gone:
            await session.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
            await session.commit()


def _deliver(subscription: PushSubscription, message: dict[str, Any]) -> int | None:
    """One push; returns the HTTP status of a refusal (None when sent or unreachable)."""
    from pywebpush import WebPushException, webpush

    settings = get_settings()
    try:
        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(message),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=24 * 3600,
            timeout=10,
        )
    except WebPushException as error:
        status = error.response.status_code if error.response is not None else None
        logger.warning("Push refused (%s) for a subscription", status)
        return status
    except Exception:  # no Internet on the farm: the bell keeps the notification
        logger.warning("Push unreachable", exc_info=True)
    return None


def generate_keys() -> tuple[str, str]:
    """A new VAPID pair, as the browser (public) and pywebpush (private) expect them."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    def encode(raw: bytes) -> str:
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    return encode(public), encode(private.private_numbers().private_value.to_bytes(32, "big"))


if __name__ == "__main__":
    public_key, private_key = generate_keys()
    print("# À copier dans .env (ne jamais committer la clé privée)")
    print(f"VAPID_PUBLIC_KEY={public_key}")
    print(f"VAPID_PRIVATE_KEY={private_key}")
