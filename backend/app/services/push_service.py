"""Push notifications to phones (Web Push). Off until configured (installable app, T4)."""

from __future__ import annotations

from app.models.notification import Notification


async def send_push(notification: Notification) -> None:
    """Nothing to do while Web Push is not configured on this server."""
    return None
