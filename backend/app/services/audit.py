"""Who changed what, and when: the farm's modification journal (audit_logs).

Creations are already signed by their own tables (recorded_by, created_at…); this
journal keeps the changes those tables cannot remember: edits, deactivations,
deletions, archiving. Secrets never enter it.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime
from enum import Enum
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import SYSTEM_ADMIN, is_system_administrator
from app.models.audit_log import AuditLog
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository

SECRET_FIELDS = {"password", "hashed_password", "code", "code_hash", "token", "refresh_token"}


def _plain(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    return value


def changes_between(before: dict[str, Any], after: dict[str, Any]) -> dict[str, Any]:
    """{field: {"from": old, "to": new}} for the fields that really changed."""
    return {
        field: {"from": _plain(before.get(field)), "to": _plain(value)}
        for field, value in after.items()
        if field not in SECRET_FIELDS and _plain(before.get(field)) != _plain(value)
    }


def snapshot(record: Any, fields: Iterable[str]) -> dict[str, Any]:
    return {field: getattr(record, field, None) for field in fields}


async def record_action(
    session: AsyncSession,
    *,
    actor: User | None,
    farm_id: UUID | None,
    action: str,
    resource_type: str,
    resource_id: UUID | str | None,
    changes: dict[str, Any] | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Add a journal entry to the current transaction (saved with the change itself)."""
    role = None
    if actor is not None:
        if is_system_administrator(actor):
            role = SYSTEM_ADMIN
        elif farm_id is not None:
            member = await FarmPermissionRepository(session).get_assignment(actor.id, farm_id)
            role = member.role_name if member is not None else None
    metadata: dict[str, Any] = {"role": role}
    if changes:
        metadata["changes"] = {k: v for k, v in changes.items() if k not in SECRET_FIELDS}
    if details:
        metadata.update({k: _plain(v) for k, v in details.items() if k not in SECRET_FIELDS})
    session.add(
        AuditLog(
            actor_user_id=actor.id if actor is not None else None,
            farm_id=farm_id,
            action=action,
            resource_type=resource_type,
            resource_id=str(resource_id) if resource_id is not None else None,
            event_metadata=metadata,
        )
    )
