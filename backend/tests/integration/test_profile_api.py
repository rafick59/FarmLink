"""Every account edits its own name, phone, password and photo."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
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


def jpeg(size: tuple[int, int] = (300, 200), color: str = "orange") -> bytes:
    output = io.BytesIO()
    Image.new("RGB", size, color).save(output, "JPEG")
    return output.getvalue()


async def test_profile_photo_is_sent_shown_replaced_and_removed(
    api: AsyncClient,
    setting: Setting,
    make_user: MakeUser,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(get_settings(), "MEDIA_ROOT", str(tmp_path))
    user = await make_user("FARM_WORKER", setting.home)
    other = await make_user("VETERINARIAN", setting.home)
    headers = auth(user)
    assert (await api.get("/me", headers=headers)).json()["avatar_url"] is None

    sent = await api.post(
        "/me/avatar", files={"file": ("moi.jpg", jpeg(), "image/jpeg")}, headers=headers
    )
    assert sent.status_code == 200, sent.text
    url = sent.json()["avatar_url"]
    assert url.startswith(f"/users/{user.id}/avatar?v=")
    first = list((tmp_path / "avatars").iterdir())
    assert len(first) == 1

    # Any signed-in person sees it (team lists, assignments); never without signing in.
    shown = await api.get(url, headers=auth(other))
    assert shown.status_code == 200
    assert shown.headers["content-type"] == "image/webp"
    assert shown.content.startswith(b"RIFF")
    assert (await api.get(url)).status_code == 401

    replaced = await api.post(
        "/me/avatar",
        files={"file": ("b.png", jpeg((90, 90), "navy"), "image/png")},
        headers=headers,
    )
    assert replaced.json()["avatar_url"] != url
    kept = list((tmp_path / "avatars").iterdir())
    assert len(kept) == 1 and kept[0].name != first[0].name  # the old one is deleted

    removed = await api.delete("/me/avatar", headers=headers)
    assert removed.json()["avatar_url"] is None
    assert list((tmp_path / "avatars").iterdir()) == []
    assert (await api.get(url, headers=headers)).status_code == 404


async def test_profile_photo_refuses_other_files_and_big_ones(
    api: AsyncClient, setting: Setting, make_user: MakeUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = auth(await make_user("READ_ONLY", setting.home))
    pdf = await api.post(
        "/me/avatar", files={"file": ("x.jpg", b"%PDF-1.7", "image/jpeg")}, headers=headers
    )
    assert pdf.status_code == 415
    empty = await api.post(
        "/me/avatar", files={"file": ("x.jpg", b"", "image/jpeg")}, headers=headers
    )
    assert empty.status_code == 415
    monkeypatch.setattr(get_settings(), "AVATAR_MAX_MB", 0)
    big = await api.post(
        "/me/avatar", files={"file": ("x.jpg", jpeg(), "image/jpeg")}, headers=headers
    )
    assert big.status_code == 413
