"""Every account edits its own name, phone and password."""

from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_password_hash, verify_password
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def test_any_role_edits_its_own_profile(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    for role in ("VETERINARIAN", "FARM_WORKER", "READ_ONLY"):
        user = await make_user(role, setting.home)
        headers = auth(user)
        updated = await api.patch(
            "/me", json={"full_name": "  Dr Amel  ", "phone": "+216 20 123 456"}, headers=headers
        )
        assert updated.status_code == 200, (role, updated.text)
        assert (updated.json()["full_name"], updated.json()["phone"]) == (
            "Dr Amel",
            "+216 20 123 456",
        )
        cleared = await api.patch("/me", json={"phone": ""}, headers=headers)
        assert cleared.json()["phone"] is None
        assert (await api.get("/me", headers=headers)).json()["full_name"] == "Dr Amel"


async def test_password_change_needs_the_current_password(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    user = await make_user("FARM_WORKER", setting.home)
    user.hashed_password = get_password_hash("Ancien-2026!")
    await db.commit()
    headers = auth(user)

    wrong = await api.post(
        "/me/password",
        json={"current_password": "pas-le-bon", "new_password": "Nouveau-2026!"},
        headers=headers,
    )
    assert wrong.status_code == 403
    same = await api.post(
        "/me/password",
        json={"current_password": "Ancien-2026!", "new_password": "Ancien-2026!"},
        headers=headers,
    )
    assert same.status_code == 422
    too_short = await api.post(
        "/me/password",
        json={"current_password": "Ancien-2026!", "new_password": "court"},
        headers=headers,
    )
    assert too_short.status_code == 422

    done = await api.post(
        "/me/password",
        json={"current_password": "Ancien-2026!", "new_password": "Nouveau-2026!"},
        headers=headers,
    )
    assert done.status_code == 204
    await db.refresh(user)
    assert verify_password("Nouveau-2026!", user.hashed_password)

    assert (await api.patch("/me", json={"full_name": "X"})).status_code == 401
